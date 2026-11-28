import assert from "node:assert/strict";
import path from "node:path";
import { registerHooks } from "node:module";
import test from "node:test";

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

const { extractWithStatus } = await import("./compare.ts");
const { findOfficialPageWithStatus } = await import("./source.ts");
const { checkSafeBrowsingWithStatus } = await import("./safeBrowsing.ts");
const { getGeminiModel } = await import("./gemini.ts");

async function withEnv(name, value, callback) {
  const previous = process.env[name];
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
  try {
    return await callback();
  } finally {
    if (previous === undefined) delete process.env[name];
    else process.env[name] = previous;
  }
}

test("Gemini defaults to the current model and respects an explicit model override", async () => {
  await withEnv("GEMINI_MODEL", undefined, async () => {
    assert.equal(getGeminiModel(), "gemini-3.1-flash-lite");
  });
  await withEnv("GEMINI_MODEL", "gemini-2.5-flash", async () => {
    assert.equal(getGeminiModel(), "gemini-3.1-flash-lite");
  });
  await withEnv("GEMINI_MODEL", " custom-model ", async () => {
    assert.equal(getGeminiModel(), "custom-model");
  });
});

test("Gemini extraction accepts valid provider output and reports provider HTTP failures", async () => {
  const previousFetch = globalThis.fetch;
  try {
    await withEnv("GEMINI_MODEL", undefined, async () => {
      await withEnv("GEMINI_API_KEY", "test-key", async () => {
        globalThis.fetch = async (url, options) => {
          assert.match(String(url), /generativelanguage\.googleapis\.com/);
          assert.match(String(url), /models\/gemini-3\.1-flash-lite:generateContent$/);
          assert.equal(options.headers["x-goog-api-key"], "test-key");
          return new Response(JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify({
              org: "Investec",
              title: "Investec High School Bursary",
              urls: [],
              emails: [],
              phones: [],
              feeMentioned: false,
              feeAmount: "",
              closing: "30 September 2026",
              venue: "",
              kind: "Bursary",
              requirements: [],
              summary: "High school bursary.",
              location: "",
              studyCountries: [],
            }) }] } }],
          }), { status: 200 });
        };
        const result = await extractWithStatus("Investec High School Bursary");
        assert.equal(result.usedFallback, false);
        assert.equal(result.extracted.org, "Investec");
      });
    });

    await withEnv("GEMINI_API_KEY", "test-key", async () => {
      globalThis.fetch = async () => new Response("{}", { status: 403 });
      const result = await extractWithStatus("Investec bursary");
      assert.equal(result.usedFallback, true);
      assert.equal(result.failureReason, "Gemini 403");
    });
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("Gemini tries the next model after transient provider failures", async () => {
  const previousFetch = globalThis.fetch;
  try {
    await withEnv("GEMINI_MODEL", "gemini-3.8-flash", async () => {
      await withEnv("GEMINI_API_KEY", "test-key", async () => {
        let calls = 0;
        globalThis.fetch = async (url) => {
          calls += 1;
          if (calls === 1) {
            assert.match(String(url), /models\/gemini-3\.8-flash:generateContent$/);
            return new Response("{}", { status: 503 });
          }
          if (calls === 2) {
            assert.match(String(url), /models\/gemini-3\.1-flash-lite:generateContent$/);
            return new Response("{}", { status: 503 });
          }
          assert.match(String(url), /models\/gemini-3\.5-flash:generateContent$/);
          return new Response(JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify({
              org: "Investec",
              title: "Investec High School Bursary",
              urls: [],
              emails: [],
              phones: [],
              feeMentioned: false,
              feeAmount: "",
              closing: "30 September 2026",
              venue: "",
              kind: "Bursary",
              requirements: [],
              summary: "High school bursary.",
              location: "",
              studyCountries: [],
            }) }] } }],
          }), { status: 200 });
        };
        const result = await extractWithStatus("Investec High School Bursary");
        assert.equal(result.usedFallback, false);
        assert.equal(result.extracted.org, "Investec");
        assert.equal(calls, 3);
      });
    });
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("Safe Browsing reports working responses and HTTP errors without assuming safety", async () => {
  const previousFetch = globalThis.fetch;
  try {
    await withEnv("GOOGLE_SAFE_BROWSING_KEY", "test-key", async () => {
      globalThis.fetch = async (url) => {
        assert.match(String(url), /safebrowsing\.googleapis\.com/);
        return new Response(JSON.stringify({ matches: [] }), { status: 200 });
      };
      assert.deepEqual(await checkSafeBrowsingWithStatus(["https://example.org/"]), { result: false });

      globalThis.fetch = async () => new Response("{}", { status: 403 });
      assert.deepEqual(await checkSafeBrowsingWithStatus(["https://example.org/"]), {
        result: null,
        error: "Google Safe Browsing HTTP 403",
      });
    });
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("Serper search reports provider errors instead of disguising them as no results", async () => {
  const previousFetch = globalThis.fetch;
  try {
    await withEnv("SERPER_API_KEY", "test-key", async () => {
      globalThis.fetch = async (url, options) => {
        assert.match(String(url), /google\.serper\.dev\/search/);
        assert.equal(options.headers["X-API-KEY"], "test-key");
        return new Response("{}", { status: 401 });
      };
      const result = await findOfficialPageWithStatus(
        { id: "test", name: "Example", aliases: ["example"], domains: ["example.org"], emailDomains: [], careers: [] },
        { title: "Example Bursary", kind: "Bursary" },
      );
      assert.equal(result.searchAvailable, false);
      assert.deepEqual(result.searchErrors, ["Serper HTTP 401"]);
    });
  } finally {
    globalThis.fetch = previousFetch;
  }
});
