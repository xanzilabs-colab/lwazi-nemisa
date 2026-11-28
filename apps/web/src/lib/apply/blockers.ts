import type { Page } from 'playwright';
import { upd, cancelled } from './jobs';

const WAIT = 10 * 60_000;

export const BLOCKERS = [
  { name: 'CAPTCHA', say: 'CAPTCHA needs you. Solve it in the open browser window.',
    sel: 'iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="challenges.cloudflare.com"], .g-recaptcha, .h-captcha, .fake-captcha:not(.solved)' },
  { name: 'OTP', say: 'OTP needed. Enter the code from your phone or email, then click Verify.',
    sel: 'input[autocomplete="one-time-code"], input[name*="otp" i], input[id*="otp" i], input[placeholder*="OTP" i], input[placeholder*="verification code" i]' },
  { name: 'LOGIN', say: 'Log in to the site in the open window. Lwazi never sees your password.',
    sel: 'input[type="password"]' },
];

async function waitForCaptchaCompletion(page: Page) {
  await page.waitForFunction(() => {
    const responses = document.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>(
      'textarea[name="g-recaptcha-response"], textarea[name="h-captcha-response"], input[name="cf-turnstile-response"]',
    );
    if (Array.from(responses).some((response) => response.value.trim().length > 0)) return true;

    const demo = document.querySelector<HTMLElement>('.fake-captcha');
    if (demo) return demo.classList.contains('solved');

    const challenge = document.querySelector<HTMLElement>(
      '.g-recaptcha, .h-captcha, iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="challenges.cloudflare.com"]',
    );
    if (!challenge) return true;
    const bounds = challenge.getBoundingClientRect();
    return bounds.width === 0 || bounds.height === 0 || getComputedStyle(challenge).visibility === 'hidden';
  }, { timeout: WAIT });
}

export async function checkpoint(page: Page, id: string) {
  for (let pass = 0; pass < 8; pass++) {
    let hit = false;
    for (const b of BLOCKERS) {
      if (cancelled(id)) throw new Error('Cancelled');
      const el = page.locator(b.sel).first();
      if (!(await el.isVisible().catch(() => false))) continue;
      hit = true;
      upd(id, { status: 'needs_you', msg: b.say, step: b.name });
      await page.bringToFront();
      const url0 = page.url();
      const waits: Promise<unknown>[] = b.name === 'CAPTCHA'
        ? [waitForCaptchaCompletion(page), page.waitForURL((u) => u.toString() !== url0, { timeout: WAIT })]
        : [el.waitFor({ state: 'hidden', timeout: WAIT }), page.waitForURL((u) => u.toString() !== url0, { timeout: WAIT })];
      if (b.name === 'OTP') waits.push(page.getByText(/verified|success|code accepted/i).first().waitFor({ state: 'visible', timeout: WAIT }));
      await Promise.race(waits);
      upd(id, { status: 'running', msg: 'Thanks. Continuing.' });
      await page.waitForLoadState('domcontentloaded').catch(() => {});
    }
    if (!hit) return;
  }
}
