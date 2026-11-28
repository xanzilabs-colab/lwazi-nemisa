# Lwazi implementation audit

## Verification

- The main `/` route now renders the Next.js Discover page. The old `/lwazi.html` prototype has been removed from `public/` and redirects to `/`, preventing its hardcoded demo identities from appearing as the live app.
- The Check flow accepts copied text, direct URLs, and screenshots. Direct links are retrieved server-side over HTTP(S); redirect hops are revalidated and DNS-resolved addresses are pinned for the request.
- Submitted page content is kept separate from the applicant's claims during extraction and risk scoring, so a page title or text cannot replace or contaminate the poster being checked.
- Public social posts can be retrieved when their content is available without login. Detected login walls return a paste-text/screenshot fallback; private groups are not crawled.
- The result is evidence-gated. Generic careers pages and invalid model output cannot verify a specific opportunity. Unknown official fee policy is not treated as proof of fraud. Model comparison output is schema-checked, and verdict checks use source text and bounded claim evidence.
- The source registry can use verified entries from Supabase plus the built-in registry. Search results are only candidates; pages must be retrieved from the registered official domain before use.
- Verification results now carry retrieval timestamps, source URLs, incomplete checks, and evidence. Authenticated history persists these fields and the Checks screen can reopen a report.
- Screenshot OCR uses browser Tesseract and a server-side Gemini Vision fallback. OCR still depends on those runtimes/services; when neither can read an image, the user is told to paste text or upload a clearer image.

## Assisted apply

- The current implementation is a local, visible Playwright run, not a cloud browser service. It opens a new tab in a per-user persistent profile, reads the saved application profile from Supabase, retrieves documents from the private vault into a per-job temporary directory, validates browser requests, and verifies that selected files are attached.
- CAPTCHA, OTP, and login challenges pause the run for user intervention. Required-field/document gaps stop automation and are surfaced. Final submit/payment/declaration buttons are not clicked by Lwazi.
- The API now requires authentication for vault and application-session access. Job reads and cancellation are owner-scoped. The local demo form is restricted to the same-origin `/mock-funder` route.

## Personal information and documents

- The Profile area links to `/profile/personal-information/`, with personal/contact details, addresses, guardian records, academic marks, applicant preferences, a profile-completion indicator, and an explicit Save Changes action. Sign-in/create-account controls are shown directly on this page and in Settings; signed-in users see their account email and a Sign out action.
- Authenticated profile updates are validated and saved to the user's existing `profiles.application_profile` and academic `profiles.marks` fields. Existing JSON fields are merged rather than replaced wholesale; study goals continue using the existing profile store.
- Empty values do not erase stored fields on a normal save. The page sends explicit clear markers only when an applicant deliberately clears a field, subject list, or guardian record.
- The document manager supports private uploads, preview/download links, replacement, and deletion. It validates file type/signature and a 10 MB limit; signed file URLs are short-lived and user-scoped.
- Upload and replace controls are labeled buttons that can be reached and activated by keyboard; file selection remains handled by the native file picker.
- Apply reads these saved profile fields and document metadata, maps guardian and academic information for autofill, attaches matching saved files, and links applicants to the relevant profile section when required data is missing.
- The new `202611280001_lwazi_personal_information_documents.sql` migration adds document verification metadata, enforces owner-scoped metadata RLS and storage paths, and configures the private vault bucket and owner policies.
- All seven local Supabase migrations, including the personal-information and vault migration, were applied to the confirmed staging project on 2026-11-28; the remote migration history confirms all seven versions.

## Known gaps — not production-complete

- JavaScript-only verification pages are not rendered in a browser. The previous direct Playwright fallback was removed because it did not provide network isolation. A separate restricted browser worker/proxy is still needed before enabling rendered crawling.
- OCR has not been proven against the full acceptance image set in this workspace; successful OCR needs an operational Tesseract browser worker or working Gemini Vision credentials.
- Verification search and Gemini are external dependencies. Missing/unavailable providers are reported as incomplete; they are not replaced with invented evidence.
- The Apply flow is still hosted inside the local Next.js process. It is not a separately authenticated desktop agent, has no remote mobile-browser view, durable recovery, persistent notification/push service, or restart-safe live browser state.
- Assisted apply has not passed the requested complete multi-step CAPTCHA/OTP/document-upload acceptance suite. Only safe field mapping, required-field checks, file attachment checks, and the final-submit gate are implemented here.
- Production-browser smoke covered Profile navigation, responsive layout, guardian entry, local save/reload, and anonymous API denial. The app's configured Supabase project reference matches the linked staging project. However, the shared browser is currently signed out, so authenticated profile reads/writes, private Storage upload/download/replace/delete and cross-user denial, logout/relogin persistence, and an authenticated Apply run remain unverified.
- Desktop navigation now uses the authenticated user's display name/email instead of a fixed greeting; signed-out users are directed to account access.
- Generated verified cards appear in Check results and can be added to the existing local custom-list store. They are not yet a shared, cloud-persisted feed/search/saved-opportunity integration.
- The staging project has the seven migrations recorded; production has not been migrated. Authentication, storage policies, and provider credentials must be operational for cloud persistence and OCR/search; this audit does not claim those external providers work.

## Validation for this pass

- `npm run lint`
- `npx tsc --noEmit`
- `npm run test:verify` (evidence/verdict/SSRF checks plus profile validation, merge behavior, guardian completion, and Apply profile mapping)
- `npm run build`
- Live production API check on the NSFAS homepage: retrieved and listed the submitted URL, returned `unverified` (not suspicious), and disclosed that no specific 2027 opportunity page was confirmed.
- Production browser smoke test for Profile-menu navigation, mobile overflow, guardian entry, local save/reload, and anonymous API denial
- Browser check confirms sign-in/create-account controls are visible on the personal-information route at desktop and mobile widths
- Production route smoke confirms `/lwazi.html` redirects to the Next.js home, which contains no prototype greeting or researcher names; signed-out account controls are visible in Settings
- Staging migration push and follow-up remote migration-history check
