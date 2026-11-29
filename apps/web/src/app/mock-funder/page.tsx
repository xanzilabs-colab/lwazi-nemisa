"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, FileText, LockKeyhole, ShieldCheck, Upload } from "lucide-react";
import { allDemoListings, type Listing } from "@/lib/opportunities";
import { getSupabaseClient } from "@/lib/supabase";
import { useVulaStore } from "@/lib/store";

const STEPS = [
  "Personal details",
  "Education & family",
  "Documents",
  "Security check",
  "Verification",
  "Review",
] as const;

const WAIT_MS = 140;

type FormValues = Record<string, string>;
type MockDocument = { key: string; label: string; inputId: string; required: boolean };

function getApplicationValues(profile: Record<string, unknown>): FormValues {
  const guardians = Array.isArray(profile.guardians) ? profile.guardians : [];
  const guardian = guardians[0] && typeof guardians[0] === "object"
    ? guardians[0] as Record<string, unknown>
    : {};
  const name = [profile.firstName, profile.middleNames, profile.surname]
    .filter((part): part is string => typeof part === "string" && Boolean(part.trim()))
    .join(" ");
  const get = (...values: unknown[]) => values.find((value) => typeof value === "string" && value.trim()) as string | undefined ?? "";
  return {
    fullName: get(profile.fullName, name, profile.preferredName),
    idNumber: get(profile.idNumber, profile.passportNumber),
    email: get(profile.email),
    phone: get(profile.phone, profile.altPhone),
    residentialAddress: get(profile.residentialAddress, profile.street, profile.address),
    school: get(profile.school, profile.institution, profile.preferredInstitutions),
    qualification: get(profile.highestQualification, profile.educationLevel, profile.matricStatus),
    studyField: get(profile.fieldOfInterest, profile.preferredStudyFields),
    average: get(profile.average, profile.overallAverage),
    guardianName: get(profile.parent1Name, guardian.fullName),
    guardianPhone: get(profile.parent1Phone, guardian.phone),
    kinName: get(profile.kinName),
    kinPhone: get(profile.kinPhone),
  };
}

function getDocuments(listing: Listing): MockDocument[] {
  const requirements = listing.requirements.join(" ").toLowerCase();
  const docs: MockDocument[] = [];
  const add = (key: string, label: string, inputId: string, matches: RegExp) => {
    if (matches.test(requirements)) docs.push({ key, label, inputId, required: true });
  };
  add("id", "South African ID or passport", "id-upload", /\b(id|passport|identity)\b/);
  add("results", "Matric or academic results", "results-upload", /\b(result|academic|matric|transcript)\b/);
  add("income", "Proof of household income", "income-upload", /\bincome\b/);
  add("acceptance", "Proof of registration or acceptance", "acceptance-upload", /\b(registration|acceptance|admission)\b/);
  add("cv", "Updated CV", "cv-upload", /\bcv\b/);
  add("address", "Proof of address", "address-upload", /\b(address|residence)\b/);
  return docs.length ? docs : [
    { key: "id", label: "Identity document", inputId: "id-upload", required: true },
    { key: "results", label: "Academic results", inputId: "results-upload", required: true },
  ];
}

function delay(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

function subscribeToLocation(callback: () => void) {
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}

export default function MockFunder() {
  const profile = useVulaStore((state) => state.ap);
  const doneIds = useVulaStore((state) => state.done);
  const progress = useVulaStore((state) => state.prog);
  const hydrated = useVulaStore((state) => state.hydrated);
  const setLegacy = useVulaStore((state) => state.setLegacy);
  const search = useSyncExternalStore(subscribeToLocation, () => window.location.search, () => "");
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const requestedListingId = params.get("listingId");
  const listingId = requestedListingId && allDemoListings.some((item) => item.id === requestedListingId && item.id.startsWith("demo-"))
    ? requestedListingId
    : "demo-telkom";
  const guided = params.get("guided") === "1";
  const backgroundDemo = params.get("backgroundDemo") === "1";
  const [step, setStep] = useState(1);
  const [values, setValues] = useState<FormValues>({});
  const [documents, setDocuments] = useState<Record<string, string>>({});
  const [solved, setSolved] = useState(false);
  const [otp, setOtp] = useState("");
  const [otpVerified, setOtpVerified] = useState(false);
  const [filling, setFilling] = useState(false);
  const [fillMessage, setFillMessage] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [reference, setReference] = useState("");
  const [logoFailed, setLogoFailed] = useState(false);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const recipeInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const startedGuidedFill = useRef(false);
  const listing = useMemo(
    () => allDemoListings.find((item) => item.id === listingId) ?? allDemoListings.find((item) => item.id === "demo-telkom")!,
    [listingId],
  );
  const documentSlots = useMemo(() => getDocuments(listing), [listing]);
  const currentProfileValues = useMemo(
    () => getApplicationValues(profile as Record<string, unknown>),
    [profile],
  );

  useEffect(() => {
    if (!backgroundDemo || (step !== 4 && step !== 5)) return;
    const timer = window.setTimeout(() => {
      if (step === 4) setSolved(true);
      if (step === 5) {
        setOtp("1234");
        setOtpVerified(true);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [backgroundDemo, step]);

  const attachVaultDocuments = useCallback(async () => {
    const client = getSupabaseClient();
    const token = client ? (await client.auth.getSession()).data.session?.access_token : undefined;
    if (!token) {
      setFillMessage("No signed-in private vault was found. Choose any required files below to continue.");
      return;
    }
    const headers = { Authorization: `Bearer ${token}` };
    const listResponse = await fetch("/api/vault", { headers });
    const vault = await listResponse.json() as Record<string, { name?: string }> & { error?: string };
    if (!listResponse.ok) throw new Error(vault.error ?? "Could not check your private document vault.");
    let attached = 0;
    for (const doc of documentSlots) {
      if (!vault[doc.key] || !doc.inputId) continue;
      const linkResponse = await fetch(`/api/vault?key=${encodeURIComponent(doc.key)}&download=1`, { headers });
      const link = await linkResponse.json() as { url?: string; error?: string };
      if (!linkResponse.ok || !link.url) throw new Error(link.error ?? `Could not access your saved ${doc.label.toLowerCase()}.`);
      const fileResponse = await fetch(link.url);
      if (!fileResponse.ok) throw new Error(`Could not download your saved ${doc.label.toLowerCase()} from the private vault.`);
      const file = new File([await fileResponse.blob()], vault[doc.key].name ?? `${doc.key}.pdf`, {
        type: fileResponse.headers.get("content-type") ?? "application/pdf",
      });
      const input = inputRefs.current[doc.key] ?? recipeInputRefs.current[doc.key];
      if (!input) continue;
      const transfer = new DataTransfer();
      transfer.items.add(file);
      input.files = transfer.files;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      setDocuments((current) => ({ ...current, [doc.key]: file.name }));
      attached += 1;
      await delay(180);
    }
    if (attached) setFillMessage(`${attached} matching document${attached === 1 ? "" : "s"} attached from your private vault.`);
    else setFillMessage("No matching files were found in your private vault. Add required files below.");
  }, [documentSlots]);

  useEffect(() => {
    if (!hydrated || !guided || startedGuidedFill.current) return;
    startedGuidedFill.current = true;
    void (async () => {
      setFilling(true);
      setFillMessage("Lwazi is filling your saved details…");
      for (const [key, value] of Object.entries(currentProfileValues)) {
        if (!value) continue;
        setStep(key === "fullName" || key === "idNumber" || key === "email" || key === "phone" || key === "residentialAddress" ? 1 : 2);
        setValues((current) => ({ ...current, [key]: value }));
        await delay(WAIT_MS);
      }

      setStep(3);
      setFillMessage("Checking your private vault for matching documents…");
      await attachVaultDocuments();

      setStep(4);
      setFillMessage("Completing the demo-only security check…");
      await delay(500);
      setSolved(true);
      setStep(5);
      setFillMessage("Completing demo verification…");
      setOtp("1234");
      await delay(350);
      setOtpVerified(true);
      setStep(6);
      setFillMessage("Your demo form is ready to review. Nothing has been submitted.");
      setFilling(false);
    })().catch((caught: unknown) => {
      setFilling(false);
      setError(caught instanceof Error ? caught.message : "Could not prepare this demo application.");
    });
  }, [attachVaultDocuments, currentProfileValues, guided, hydrated]);

  const updateValue = (key: string, value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
    setError("");
  };

  const addDocument = (key: string, file?: File) => {
    if (!file) return;
    setDocuments((current) => ({ ...current, [key]: file.name }));
    setError("");
  };

  const moveTo = (nextStep: number) => {
    setStep(Math.max(1, Math.min(STEPS.length, nextStep)));
    setError("");
    if (nextStep > 1) {
      setLegacy({ prog: { ...progress, [listing.id]: Math.max(progress[listing.id] ?? 0, Math.min(nextStep, 5)) } });
    }
  };

  const submit = () => {
    const requiredFields = ["fullName", "email", "phone"];
    const missingFields = requiredFields.filter((field) => !values[field]?.trim());
    const missingDocs = documentSlots.filter((doc) => doc.required && !documents[doc.key]);
    if (!otpVerified) {
      setError("Complete the demo verification before submitting.");
      setStep(5);
      return;
    }
    if (missingFields.length || missingDocs.length) {
      setError(missingFields.length
        ? "Add your name, email and phone number before continuing."
        : `Add the required document${missingDocs.length === 1 ? "" : "s"} before continuing: ${missingDocs.map((doc) => doc.label).join(", ")}.`);
      setStep(missingFields.length ? 1 : 3);
      return;
    }
    const nextReference = `LWZ-DEMO-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    setLegacy({
      done: doneIds.includes(listing.id) ? doneIds : [...doneIds, listing.id],
      prog: Object.fromEntries(Object.entries(progress).filter(([id]) => id !== listing.id)),
    });
    setReference(nextReference);
    setDone(true);
    setError("");
  };

  const initials = listing.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");

  return (
    <div className="mock-site">
      <div className="mock-demo-banner">
        <ShieldCheck size={16} aria-hidden="true" />
        <span>Interactive demo only. This is not the provider’s real application website. No application or document is sent to the provider.</span>
      </div>
      <header className="mock-header">
        <Link className="mock-brand" href="/" aria-label="Lwazi home">
          <span className="mock-brand-mark">L</span>
          <span>Lwazi <small>APPLICATION PORTAL DEMO</small></span>
        </Link>
        <span className="mock-header-secure"><LockKeyhole size={15} aria-hidden="true" /> Secure demo session</span>
      </header>

      <div className="mock-provider">
        <div className="mock-provider-logo" aria-hidden="true">
          {!logoFailed
            ? <img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(listing.domain)}&sz=128`} alt="" referrerPolicy="no-referrer" onError={() => setLogoFailed(true)} />
            : initials}
        </div>
        <div><small>SIMULATED PROVIDER APPLICATION</small><h1>{listing.name}</h1></div>
        <span className="mock-provider-tag">DEMO FORM</span>
      </div>

      <div className="mock-layout">
        <section className="mock-main">
          <div className="mock-heading">
            <div>
              <p className="mock-eyebrow">{listing.kind} APPLICATION</p>
              <h2>{listing.title}</h2>
              <p className="mock-intro">Complete the simulated application below. Your saved Lwazi profile can fill in the form for you.</p>
            </div>
            <div className="mock-close"><small>APPLICATION DEADLINE</small><b>{listing.deadline ?? "See provider"}</b></div>
          </div>

          <div className="mock-stepper" aria-label="Application progress">
            {STEPS.map((label, index) => {
              const number = index + 1;
              return (
                <button key={label} type="button" className={`mock-step${step === number ? " current" : ""}${step > number ? " complete" : ""}`} onClick={() => moveTo(number)}>
                  <span>{step > number ? <Check size={14} aria-hidden="true" /> : number}</span><small>{label}</small>
                </button>
              );
            })}
          </div>

          {filling && <p className="mock-fill-status" role="status"><span className="mock-spinner" />{fillMessage}</p>}
          {!filling && fillMessage && guided && <p className="mock-fill-status completed" role="status"><CheckCircle2 size={17} aria-hidden="true" />{fillMessage}</p>}
          {error && <p className="mock-form-error" role="alert">{error}</p>}

          {done ? (
            <section className="mock-success" role="status">
              <span><CheckCircle2 size={32} aria-hidden="true" /></span>
              <p className="mock-eyebrow">DEMO SUBMISSION COMPLETE</p>
              <h2>Application submitted</h2>
              <p>This confirmation is part of the Lwazi demo. No application was sent to {listing.name}. In a real application, watch your inbox or email for a response.</p>
              <div className="mock-reference"><small>DEMO REFERENCE</small><b>{reference}</b></div>
              <Link className="mock-primary" href="/prepare/?tab=applied">View My Applications <ArrowRight size={17} aria-hidden="true" /></Link>
            </section>
          ) : (
            <div className="mock-form-card">
              <div className="mock-card-heading"><span>STEP {step} OF {STEPS.length}</span><h3>{STEPS[step - 1]}</h3></div>

              <section className="mock-fields" hidden={step !== 1}>
                <p className="mock-section-intro">Enter the applicant’s contact and identity information.</p>
                <div className="mock-field-grid">
                  <label>Full name <input required autoComplete="name" value={values.fullName ?? ""} onChange={(event) => updateValue("fullName", event.target.value)} /></label>
                  <label>ID number or passport number <input value={values.idNumber ?? ""} onChange={(event) => updateValue("idNumber", event.target.value)} /></label>
                  <label>Email address <input required type="email" autoComplete="email" value={values.email ?? ""} onChange={(event) => updateValue("email", event.target.value)} /></label>
                  <label>Phone number <input required type="tel" autoComplete="tel" value={values.phone ?? ""} onChange={(event) => updateValue("phone", event.target.value)} /></label>
                  <label className="wide">Residential address <input value={values.residentialAddress ?? ""} onChange={(event) => updateValue("residentialAddress", event.target.value)} /></label>
                </div>
              </section>

              <section className="mock-fields" hidden={step !== 2}>
                <p className="mock-section-intro">Tell us about your education and provide a contact in case we need to reach your family.</p>
                <div className="mock-field-grid">
                  <label>School or institution <input value={values.school ?? ""} onChange={(event) => updateValue("school", event.target.value)} /></label>
                  <label>Current or highest qualification <input value={values.qualification ?? ""} onChange={(event) => updateValue("qualification", event.target.value)} /></label>
                  <label>Study field <input value={values.studyField ?? ""} onChange={(event) => updateValue("studyField", event.target.value)} /></label>
                  <label>Average (%) <input inputMode="decimal" value={values.average ?? ""} onChange={(event) => updateValue("average", event.target.value)} /></label>
                  <label>Parent / guardian name <input value={values.guardianName ?? ""} onChange={(event) => updateValue("guardianName", event.target.value)} /></label>
                  <label>Parent phone <input value={values.guardianPhone ?? ""} onChange={(event) => updateValue("guardianPhone", event.target.value)} /></label>
                  <label>Next of kin name <input value={values.kinName ?? ""} onChange={(event) => updateValue("kinName", event.target.value)} /></label>
                  <label>Next of kin phone <input value={values.kinPhone ?? ""} onChange={(event) => updateValue("kinPhone", event.target.value)} /></label>
                </div>
              </section>

              <section className="mock-fields" hidden={step !== 3}>
                <p className="mock-section-intro">Attach the documents listed for this simulated opportunity. Vault files are loaded only into this local demo form.</p>
                <div className="mock-document-list">
                  {documentSlots.map((doc) => (
                    <div className="mock-document-row" key={doc.key}>
                      <span className="mock-document-icon"><FileText size={19} aria-hidden="true" /></span>
                      <div className="mock-document-copy"><b>{doc.label}{doc.required && <em>Required</em>}</b><small>{documents[doc.key] ?? "PDF, JPG or PNG · select a file or load it from your Lwazi vault"}</small></div>
                      {doc.key === "income"
                        ? <button className="mock-upload" type="button" onClick={() => recipeInputRefs.current.income?.click()}><Upload size={15} aria-hidden="true" />{documents[doc.key] ? "Replace proof of income" : "Upload proof of income"}</button>
                        : <label className="mock-upload">
                            <Upload size={15} aria-hidden="true" />{documents[doc.key] ? "Replace" : "Choose file"}
                            <input
                              ref={(element) => { inputRefs.current[doc.key] = element; }}
                              id={doc.inputId}
                              type="file"
                              accept=".pdf,.jpg,.jpeg,.png"
                              onChange={(event) => addDocument(doc.key, event.target.files?.[0])}
                              aria-label={`Upload ${doc.label}`}
                            />
                          </label>}
                    </div>
                  ))}
                </div>
                <input id="id-doc" type="file" hidden ref={(element) => { recipeInputRefs.current.id = element; }} onChange={(event) => addDocument("id", event.target.files?.[0])} />
                <input id="results-doc" type="file" hidden ref={(element) => { recipeInputRefs.current.results = element; }} onChange={(event) => addDocument("results", event.target.files?.[0])} />
                <input id="income-doc" type="file" hidden ref={(element) => { recipeInputRefs.current.income = element; }} onChange={(event) => addDocument("income", event.target.files?.[0])} />
                {!documentSlots.some((doc) => doc.key === "income") && <button className="mock-income-upload" type="button" onClick={() => recipeInputRefs.current.income?.click()}>Optional: Upload proof of income</button>}
              </section>

              <section className="mock-fields" hidden={step !== 4}>
                <p className="mock-section-intro">This simulated check demonstrates the provider’s security step. It is not a real CAPTCHA.</p>
                <div className={`fake-captcha mock-captcha${solved ? " solved" : ""}`}>
                  <label><input type="checkbox" checked={solved} onChange={(event) => setSolved(event.target.checked)} /> I am not a robot <span>DEMO CHECK</span></label>
                </div>
              </section>

              <section className="mock-fields" hidden={step !== 5}>
                <p className="mock-section-intro">The demo accepts any four digits. No text message is sent.</p>
                <label className="mock-otp-label">Demo verification code
                  <input placeholder="Enter OTP" inputMode="numeric" maxLength={4} value={otp} onChange={(event) => { setOtp(event.target.value.replace(/\D/g, "").slice(0, 4)); setOtpVerified(false); }} />
                </label>
                {otpVerified && <p className="mock-verified"><CheckCircle2 size={16} aria-hidden="true" /> Demo code accepted</p>}
                <button className="mock-secondary" type="button" onClick={() => /^\d{4}$/.test(otp) && setOtpVerified(true)}>Verify</button>
              </section>

              <section className="mock-fields" hidden={step !== 6}>
                <p className="mock-section-intro">Review your details and attachments. You control the final demo submission.</p>
                <div className="mock-review">
                  <div><b>Applicant</b><span>{values.fullName || "Name not provided"}</span><span>{values.email || "Email not provided"} · {values.phone || "Phone not provided"}</span></div>
                  <div><b>Education</b><span>{values.school || "Institution not provided"}</span><span>{values.qualification || "Qualification not provided"} · {values.studyField || "Field not provided"}</span></div>
                  <div><b>Documents</b>{documentSlots.map((doc) => <span key={doc.key}>{doc.label}: {documents[doc.key] ? `Attached: ${documents[doc.key]}` : "Not attached"}</span>)}</div>
                  <p><ShieldCheck size={15} aria-hidden="true" /> Demo only. Clicking submit updates your local My Applications list; it does not contact the provider.</p>
                </div>
              </section>

              <div className="mock-form-actions">
                {step > 1 && <button className="mock-back" type="button" onClick={() => moveTo(step - 1)}><ArrowLeft size={16} aria-hidden="true" /> Back</button>}
                <span className="mock-action-spacer" />
                {step < 6
                  ? <button className="mock-primary" type="button" disabled={filling || (step === 4 && !solved) || (step === 5 && !otpVerified)} onClick={() => moveTo(step + 1)}>Continue <ArrowRight size={16} aria-hidden="true" /></button>
                  : <button className="mock-primary mock-submit" type="button" disabled={filling} onClick={submit}>Submit demo application <ArrowRight size={16} aria-hidden="true" /></button>}
              </div>
            </div>
          )}
        </section>

        <aside className="mock-sidebar">
          <div className="mock-side-card">
            <p className="mock-eyebrow">APPLICATION SUMMARY</p>
            <h3>{listing.title}</h3>
            <p>{listing.name} · {listing.kind}</p>
            <div><small>DEADLINE</small><b>{listing.deadline ?? "Not listed"}</b></div>
            <div><small>DOCUMENTS REQUIRED</small><b>{documentSlots.length} files</b></div>
          </div>
          <div className="mock-side-note"><ShieldCheck size={18} aria-hidden="true" /><p><b>Your information stays in Lwazi.</b> This is a local demonstration. Your details and files are not sent to {listing.name}.</p></div>
          <Link className="mock-side-link" href={`/opportunities/${listing.id}/`}>Return to opportunity details <ArrowRight size={15} aria-hidden="true" /></Link>
        </aside>
      </div>

      <footer className="mock-footer">
        <div><span className="mock-brand-mark">L</span><span><b>Lwazi</b><small>APPLICATION PORTAL DEMO</small></span></div>
        <p>Demonstration only · No real applications are submitted · Lwazi opportunity-preparation service</p>
      </footer>
    </div>
  );
}
