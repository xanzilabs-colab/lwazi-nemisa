import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !path.extname(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        return nextResolve(specifier, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

process.env.NODE_ENV = "test";
process.env.LWAZI_APPLY_HEADLESS = "true";

const { runApply } = await import("./engine.ts");
const { contexts, jobs } = await import("./jobs.ts");

async function waitFor(predicate, message, timeout = 45_000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if (predicate()) return;
    await delay(100);
  }
  throw new Error(message);
}

test("mock application pauses for CAPTCHA and OTP and never submits", async () => {
  const appUrl = process.env.LWAZI_APP_URL || "http://localhost:3000";
  const origin = new URL(appUrl).origin;
  const id = randomUUID();
  const userId = `apply-e2e-${randomUUID()}`;
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "lwazi-apply-e2e-"));
  const documentPaths = {};
  for (const name of ["id", "results", "income"]) {
    const file = path.join(tempDir, `${name}.pdf`);
    await writeFile(file, Buffer.from("%PDF-1.4\n% Lwazi local test document\n"));
    documentPaths[name === "results" ? "results" : name] = file;
  }

  let context;
  try {
    const run = runApply(id, {
      url: `${origin}/mock-funder/`,
      recipeId: "mock",
      profile: {
        fullName: "Test Applicant",
        idNumber: "8001015009087",
        email: "applicant@example.test",
        phone: "0821234567",
        parent1Name: "Test Guardian",
        parent1Phone: "0821234568",
        kinName: "Test Next of Kin",
      },
      docs: documentPaths,
      userId,
      localDemoOrigin: origin,
    });

    await waitFor(() => contexts.has(id), "The application browser did not open.");
    context = contexts.get(id);
    try {
      await waitFor(() => context.pages().some((candidate) => candidate.url() !== "about:blank"), "The application page did not navigate.");
    } catch (error) {
      const state = jobs.get(id);
      const pages = await Promise.all(context.pages().map(async (page) => ({
        url: page.url(),
        title: await page.title().catch(() => ""),
      })));
      throw new Error(`The application page did not navigate; job=${JSON.stringify(state)}; pages=${JSON.stringify(pages)}`, { cause: error });
    }
    const page = context.pages().find((candidate) => candidate.url() !== "about:blank");
    assert.ok(page, "The application browser did not create an active page.");
    try {
      await page.waitForSelector(".fake-captcha", { timeout: 20_000 });
    } catch (error) {
      const state = jobs.get(id);
      const pageState = `url=${page.url()}, title=${await page.title()}, text=${(await page.locator("body").innerText().catch(() => "")).slice(0, 500)}`;
      throw new Error(`CAPTCHA page did not appear; job=${JSON.stringify(state)}; ${pageState}`, { cause: error });
    }
    await waitFor(() => jobs.get(id)?.status === "needs_you", "The CAPTCHA checkpoint was not raised.");

    const uploadLog = jobs.get(id)?.log.join("\n") || "";
    for (const documentName of ["id", "results", "income"]) {
      assert.match(uploadLog, new RegExp(`Selected ${documentName} for the application form`));
    }
    await page.locator(".fake-captcha input").check();
    await page.waitForSelector('input[placeholder="Enter OTP"]', { timeout: 30_000 });
    await waitFor(() => jobs.get(id)?.step === "OTP", "The OTP checkpoint was not raised.");
    await page.locator('input[placeholder="Enter OTP"]').fill("1234");
    await page.getByRole("button", { name: "Verify" }).click();
    await waitFor(() => jobs.get(id)?.status === "ready", "The application did not reach review-ready state.");
    await run;

    assert.equal(await page.getByRole("button", { name: "Submit application" }).count(), 1);
    assert.equal(await page.getByText(/Application submitted/).count(), 0);
    assert.equal(jobs.get(id)?.status, "ready");
  } finally {
    await context?.close();
    contexts.delete(id);
    jobs.delete(id);
    await rm(path.join(process.cwd(), ".lwazi-browser", userId), { recursive: true, force: true });
    await rm(tempDir, { recursive: true, force: true });
  }
});
