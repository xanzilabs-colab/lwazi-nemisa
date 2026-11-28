# Prompt for GitHub Copilot (agent mode): build the VULA web app

Paste everything below the line into Copilot Chat (agent mode) with the `vula/` folder open as the workspace.

---

You are building **VULA**, a mobile-first and desktop-responsive Next.js web app, later wrapped as an Android APK with Capacitor. VULA is an AI-powered opportunity navigator for young South Africans: they check bursary, learnership and job posters for safety, understand what the poster asks, and prepare to apply. It is for the NEMISA Digital Innovation Discothon 2026 (challenge: Digital Inclusion and Access).

## 0. Ground rules
- The workspace is a monorepo that **already exists**. Create any missing folders, but **do not touch `services/ai`, `shared/`, `docs/`**. You build **only `apps/web`**. Read these first: `docs/ARCHITECTURE.md`, `docs/API_CONTRACT.md`, `shared/types.ts`, `docs/CAPACITOR.md`, and open `docs/reference/vula-demo.html` in a browser: it is the earlier single-file demo (tabs Verify, Study, Journey, Business, Radar; Offline and "Grade 10 to 11" toggles; sample posters). **Port its features and content faithfully, but the new app calls the real API instead of mocks, and has a much better visual design.**
- The backend is finished and tested. Never reimplement its logic (verdicts, APS maths, stamps). The app calls it. Do not invent endpoints; use `docs/API_CONTRACT.md` only. If something is missing, write a `TODO(api)` comment and stub it.
- Missing folders to create if absent: `apps/web`, `apps/mobile`, `services/ai/{app,data,models,notebooks,tests}`, `models/{kaggle,huggingface}`, `data/{kaggle,sa-posters}`, `shared`, `docs`.

## 1. Stack (decided: do not substitute)
- Next.js (latest stable, App Router) + TypeScript (strict) + Tailwind CSS. Scaffold in `apps/web` with `npx create-next-app@latest . --ts --tailwind --app --src-dir --eslint --use-npm`.
- **Static export is mandatory** (Capacitor bundles it): `next.config.ts` has `output: 'export'`, `images: { unoptimized: true }`, `trailingSlash: true`. So: **no API routes, no server components that fetch, no `getServerSideProps`, no dynamic routes** (use query strings, e.g. `/verify?code=...`). Every page is a client component or fully static.
- Libraries: `zustand` (state), `idb-keyval` (offline storage), `lucide-react` (icons), `qrcode` (generate QR), `html5-qrcode` (scan QR), `html-to-image` (Warning Card to PNG), `clsx`. Fonts via `next/font/google`: **Bricolage Grotesque** (headings) and **Public Sans** (text). Add `@capacitor/*` only when doing section 9.
- All API access in one typed client `src/lib/api.ts`. Base URL = user setting `apiBase` (Settings, stored in localStorage) falling back to `process.env.NEXT_PUBLIC_API_BASE`, falling back to `http://localhost:8000`. Copy `shared/types.ts` to `src/lib/types.ts`. Add 20 s timeouts, and friendly errors ("Cannot reach VULA. Using offline check.").
- No API keys in the client. Ever.

## 2. Design system
Tokens (Tailwind theme extension + CSS variables, light and dark):
`ink #0E1B3D`, `ink2 #16285A`, `paper #F5F6FA`, `paper2 #E8ECF6`, `blue #2347D6`, `amber #F2A93B`, `soft #3F4A66`, `line #CBD3E6`, verdict colours: verified `#12805C`, needs `#B7791F`, suspicious `#C2410C`, confirmed `#B91C1C` (always paired with an icon and a word, never colour alone).
Feel: warm, confident, youthful, South African. Deep blue and amber, generous rounded corners (16 to 24 px), large tap targets (min 48 px), bold display headings, calm body text. Subtle geometric pattern inspired by Ndebele/Basotho shapes as a decorative accent only (SVG, original, not copied from any real artwork or brand). Logo: a "V" mark, placeholder SVG component `<Logo/>` I will replace.
Accessibility: WCAG AA contrast, visible focus rings, `aria-live` for the verdict, reduced-motion respected, all icons have labels, text scales to 200 percent. Low-data friendly: no heavy images, no autoplay.

## 3. Layout and responsiveness (decided)
- **Citizen app** (`/`, `/check`, `/study`, `/prepare`, `/journey`, `/business`, `/settings`, `/about`, `/verify`): **mobile-first**. On phones it is full-width with a bottom tab bar (Check, Study, Prepare, Journey, More). On screens at 768 px and above it renders as a centred app column (max 480 px) on a branded backdrop, with a left brand panel (logo, tagline "Find it. Understand it. Do it.", status chip for the API). So the desktop view intentionally looks like the mobile app. 
- **Console screens** (`/radar`, `/org`): **desktop-first**, full-width, responsive down to tablet. `/radar` is a big-screen live view for judges.
- Persistent top-right chips: online/offline status, "Grade 10 to 11 mode" toggle (stored; see section 5), API health (`GET /api/health`: shows if Gemini, translation, our model are active).

## 4. Screens and behaviour
**`/` Home.** Hero "Check it before you reply." Primary button "Check a poster". Three quick cards: Check, Study, Prepare. A "How VULA works" strip (Read, Check, Explain). Small footer link to `/about`.

**`/check` Verify (the core).** 
- Input area with tabs: **Paste text or link**, **Upload screenshot** (file input, `accept="image/*"`, camera capture on mobile), **Scan stamp** (QR scanner via `html5-qrcode`, and a text field for a `VULA-...` code which calls `GET /api/verify/{code}`).
- Images are resized client-side (max 1600 px, JPEG 0.8) and sent as `image_base64` + `mime`.
- Buttons "Try a sample": Overseas hostess job, Retail learnership, Bursary from an unknown employer, NSFAS fee request (texts in section 10). They fill the text box.
- "Check" calls `POST /api/check` with `{text|image_base64, profile (from Study if saved), under18 (from the mode toggle)}`. Show a staged progress ("Reading", "Checking sources", "Writing your result"), never a fake percentage bar.
- **Result screen** (component `VerdictView`): giant verdict badge (icon + word + colour) with the four outcome names exactly: **Verified**, **Needs verification**, **Suspicious**, **Confirmed scam**. Then, in order: plain-language `reasons`; an **Evidence receipts** list (each `check`, `result`, `source`, `date` as a small receipt card); "What to do next" from `next_steps`; contacts (tap to call: `tel:`) when `contacts` is not empty; if `translated`, a "Translated from isiZulu (approximate)" panel with `english_view` and the original; if `radar.repeat`, a "Seen N times by VULA users" chip; `claims` summary (employer, type, deadline, domains). Show `signal_band` only as a small low/medium/high "wording" chip. **Never display a percentage or a score.**
- Verified or needs_verification: show the **checklist** (editable, saved) with a button "Save to Prepare", and the eligibility result (`eligibility.status`, met, gaps, missing documents) if present. The "Apply" button always says "Open the official page" and only appears when the poster has an official domain.
- Suspicious or confirmed: show the **Warning Card** (component `WarningCardView` from `warning_card`; render to PNG with `html-to-image`; buttons "Share to your group" (Web Share API with the PNG file, fallback download) and "Copy text"), and the **Ready message for a parent or trusted adult** (`trusted_adult_message`, with a copy and share button). When Grade 10 to 11 mode is on (or `trusted_adult_prompt` is true) show the trusted-adult prompt prominently BEFORE the details.
- Offline: see section 6.

**`/study` Discover.** Form: subjects and marks (percent; searchable subject list; Life Orientation allowed but marked "not counted"), province, household income band (optional). "Show my options" calls `POST /api/eligibility`. Show APS with the six counted subjects, then three groups: **Realistic**, **Stretch**, **Not yet** (with the exact gaps, e.g. "Mathematics 60%, you have 55%"). Funding text is shown exactly as returned ("Potentially NSFAS-funded: check NSFAS rules"). A permanent note: "Illustrative data. Funding is never promised." Save the profile to IndexedDB so Verify can use it.

**`/prepare` Prepare.** Saved checklists per opportunity with progress rings, deadline per item, a "Remind me" per deadline (Capacitor local notifications on device; browser Notification API on web; fallback shows an in-app banner), documents "ready" toggles (feeds `profile.documents_ready`), everything stored offline.

**`/journey` Journey.** Progress tracker across Verify, Discover, Prepare, Apply: a timeline of the user's checked opportunities (title, verdict, status steps, next action). Port the scenarios and tasks from `docs/reference/vula-demo.html` (include the "Thandi" story as a clearly labelled **fictional** example). Local data only.

**`/business` Business roadmaps.** Port the content from the reference demo: step-by-step roadmaps for young entrepreneurs (registering, finding funding, avoiding fake funders), each step linking to official sources only where the demo has them. Label anything illustrative.

**`/radar` Live Radar (desktop-first, big screen).** Port `radar` from the earlier demo to the real API: poll `GET /api/radar/feed` and `GET /api/radar/stats` every 2 seconds. Header stats (posters checked, campaigns, repeat campaigns, languages). Grid of campaign cards (count, scrubbed sample, plain-language flags, languages, "N linked by the same contact", last seen, red outline when repeated and mostly flagged, a "Confirmed scam" ribbon when `confirmed`). A QR code on screen that opens `/check` on the audience's phones. Admin-only buttons (hidden unless admin token entered in Settings): "Confirm as scam" (`POST /api/radar/confirm`), "Reset demo" (`POST /api/radar/reset`).

**`/org` Issuer console (desktop-first).** Demo login is just choosing an issuer. Register an issuer (`POST /api/issuers`). Create a poster (`POST /api/issuers/{id}/posters`) and show the **VULA Verified stamp**: the `stamp_code` as text plus a QR for `verify_url`, with "Download PNG" and a printable A5 poster-footer layout. List posters with Revoke. **Impersonation alerts** tab (`GET /api/issuers/{id}/alerts`): posters that used the issuer's name without a valid stamp, with a "How to respond" panel. A mock pricing panel (Small R1,500 to R3,000 a month, Medium R5,000 to R12,000, Employer campaign about R3,000, Sponsored cohort e.g. R15,000 a month) labelled "Target prices to validate".
A button "Create demo issuer + stamp" that registers "Sunrise Youth Fund", creates a poster, and saves the code locally so the Verify sample "Stamped poster" can use it.

**`/verify?code=...`** landing page for a stamp link: calls `GET /api/verify/{code}` and shows the result (issuer, title, deadline, closed/revoked/invalid with plain wording) and an "Open the official page" button.

**`/settings`.** API address (for the Android build, e.g. `http://192.168.1.20:8000`), admin token (stored locally, only to reveal admin buttons), language (UI strings are in `src/lib/strings.ts` with only English filled; structure ready for isiZulu, isiXhosa, Sepedi, Sesotho, Setswana, Afrikaans), "Grade 10 to 11 mode", clear local data.

**`/about` Responsible AI.** Plain page: pre-trained models only, no user data is used for training, VULA never accuses a person, never promises funding, payment never changes a verdict, submitting always happens on the official page, what Radar stores (scrubbed snippets, fingerprints, salted hashes, never numbers).

## 5. Grade 10 to 11 mode
When on: warmer, simpler wording; the trusted-adult prompt appears first on any not-verified result; the Warning Card and parent message are emphasised; Study shows "talk to your teacher or parent about subject choices"; hotline details (National human trafficking helpline 0800 222 777, SAPS 10111) are one tap away. Sends `under18: true` to the API.

## 6. Offline mode (important for judges)
- A service worker (hand-written `public/sw.js`, registered in a client component; **do not use a PWA plugin**) caches the app shell and `/models/vula_scam_model.json`. `public/manifest.webmanifest` with name VULA, theme `#0E1B3D`, icons 192/512 (placeholder PNGs).
- IndexedDB (`idb-keyval`) stores profile, checklists, deadlines, check history (verdict + scrubbed snippet only).
- Offline check: when `navigator.onLine` is false or the API call fails, run the in-browser scorer. Put `shared/vula_scorer.js` in `src/lib/offline/vulaScorer.js` unchanged (add a `.d.ts`), fetch `/models/vula_scam_model.json` (the user copies it into `public/models/`; if missing show "Offline check not installed yet"). Run it in a Web Worker. Offline rules (mirror of the server, keep in `src/lib/offline/rules.ts`): hard flags `flagfee, flagsendid, flagpayacct, flagtoogood` => "Suspicious"; otherwise "Needs verification". The offline result must be labelled **"Offline check (limited): not as thorough"**, never "Verified", and show the matching plain-language reasons (copy the `PLAIN` text from `services/ai/app/rules.py`).
- Disabled-offline features (stamp scan needs the API; Radar; images) show a clear "Needs a connection" state.

## 7. State and structure
```
apps/web/src
  app/ (routes above, each a client component)
  components/ (VerdictBadge, VerdictView, EvidenceReceipt, WarningCardView, ChecklistView, StampCard, RadarCard, TabBar, BrandPanel, StatusChips, Logo, PatternSvg)
  lib/ api.ts types.ts store.ts (zustand) storage.ts (idb) strings.ts samples.ts offline/ platform.ts (Capacitor-or-web helpers)
public/ sw.js manifest.webmanifest models/ icons/
```
Keep components small, typed and documented. Add a short `apps/web/README.md` (run, build, export).

## 8. Quality bar
- `npm run lint`, `npx tsc --noEmit` and `npm run build` (static export to `out/`) must all pass.
- Test the verdict flow against the running API with the four samples. Expected: hostess sample => Suspicious (with trafficking helpline), retail sample (with an official `.gov.za` link) => Verified, shop-assistant sample => Needs verification, NSFAS fee sample => Suspicious (after an admin confirms its Radar campaign, the same poster => Confirmed scam).
- Add a simple Playwright smoke test (home loads, a sample check shows a verdict) if time allows. No dead buttons, no lorem ipsum, no fake statistics.
- Do not add a chatbot or chat UI anywhere. VULA is not a chatbot.

## 9. Android (do last, only when I ask)
Follow `docs/CAPACITOR.md`: add Capacitor in `apps/web`, `webDir: 'out'`, app id `za.co.xtalent.vula`, plugins camera, share, local-notifications, preferences, network. Use `src/lib/platform.ts` so every native feature has a web fallback.

## 10. Sample posters (exact text for `src/lib/samples.ts`; all fictional)
1. Hostess job: "HOSTESS JOBS DUBAI. Free flight + accommodation. Salary $2000/month. No experience needed. Pay R350 registration fee and WhatsApp your ID copy to 073 555 0101. Limited spots!!"
2. Retail learnership: "Learnership: Retail Operations NQF 3 at Sunrise Retail Holdings. Open to unemployed youth aged 18-30 with matric. Apply at https://careers.sunriseretail.gov.za/apply . No fee is charged at any stage. Closing date 30 November 2026."
3. Unknown employer: "Shop assistant needed in Mamelodi. Send your CV on WhatsApp to 082 555 0107. Interviews on Friday at the shop."
4. NSFAS fee: "NSFAS 2027 applications OPEN. Pay R200 admin fee to secure your funding. Send ID and proof of residence on WhatsApp 061 555 0102. 100% guaranteed approval."
5. Stamped poster: built at runtime from the demo issuer: "Sunrise Youth Fund bursary 2027. Apply at sunriseyouth.org.za/apply . Code {stamp_code}".
6. Impersonation: "Sunrise Youth Fund bursary 2027! Pay R200 admin fee to secure funding. Send ID on WhatsApp 061 555 0102." (expected: Suspicious, and the issuer sees an alert).

## 11. Deliver
Work in small commits. After each screen, run the app and check it in a mobile viewport (390 x 844) and a desktop viewport (1440 x 900). Finish with a summary of what is done, what is stubbed (`TODO(api)`), and how to run everything.
