"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Download, FileText, Plus, Save, Trash2, Upload } from "lucide-react";
import { getProfileCompletion, type ProfileDocumentKey } from "@/lib/profileCompletion";
import { validateApplicationProfile } from "@/lib/profileValidation";
import { getSupabaseClient } from "@/lib/supabase";
import { useVulaStore } from "@/lib/store";
import type { ApplicationProfile, GuardianProfile } from "@/lib/types";
import { PageHero } from "@/components/PageHero";

type DocumentInfo = {
  name: string;
  size: number;
  mime_type: string | null;
  verification_status: string | null;
  created_at: string;
  updated_at: string;
};

const DOCUMENTS: { key: ProfileDocumentKey | "income" | "other" | "parent1_id" | "parent2_id"; label: string; description: string }[] = [
  { key: "id", label: "South African ID document/card", description: "Both sides, if applicable." },
  { key: "passport", label: "Passport", description: "If you use a passport instead of an ID." },
  { key: "matric_certificate", label: "Matric certificate", description: "Your final National Senior Certificate." },
  { key: "results", label: "Matric results", description: "Current or final results." },
  { key: "transcript", label: "Academic transcript", description: "Post-school marks." },
  { key: "school_report", label: "School report", description: "Recent report, where requested." },
  { key: "cv", label: "CV", description: "Your latest CV." },
  { key: "address", label: "Proof of residential address", description: "A recent document." },
  { key: "acceptance", label: "Proof of registration", description: "Registration or admission evidence." },
  { key: "certificate", label: "Certificates", description: "Other qualifications or achievements." },
  { key: "income", label: "Proof of household income", description: "Only when an application asks." },
  { key: "parent1_id", label: "Parent/guardian ID", description: "Only when required." },
  { key: "parent2_id", label: "Additional guardian ID", description: "Only when required." },
  { key: "other", label: "Other supporting document", description: "Anything else an application requests." },
];
const MAIN_DOCS = 9;

const PROVINCES = [
  "Eastern Cape", "Free State", "Gauteng", "KwaZulu-Natal", "Limpopo",
  "Mpumalanga", "Northern Cape", "North West", "Western Cape",
];
const STEPS = [
  { id: "personal", label: "You" },
  { id: "address", label: "Address" },
  { id: "family", label: "Family" },
  { id: "academic", label: "Academic" },
  { id: "documents", label: "Documents" },
] as const;

const LANGUAGES = ["Afrikaans", "English", "isiNdebele", "isiXhosa", "isiZulu", "Sepedi", "Sesotho", "Setswana", "siSwati", "Tshivenda", "Xitsonga"];
const SUBJECT_GROUPS: [string, string[]][] = [
  ["Languages", [...LANGUAGES.flatMap((language) => [`${language} (Home Language)`, `${language} (First Additional Language)`]), "South African Sign Language (Home Language)"]],
  ["Mathematics", ["Mathematics", "Mathematical Literacy", "Technical Mathematics"]],
  ["Compulsory", ["Life Orientation"]],
  ["Sciences", ["Physical Sciences", "Life Sciences", "Technical Sciences", "Geography", "Agricultural Sciences", "Marine Sciences"]],
  ["Business and services", ["Accounting", "Business Studies", "Economics", "Consumer Studies", "Hospitality Studies", "Tourism", "Maritime Economics"]],
  ["Technology", ["Computer Applications Technology (CAT)", "Information Technology (IT)", "Engineering Graphics and Design (EGD)", "Civil Technology", "Electrical Technology", "Mechanical Technology", "Agricultural Technology", "Agricultural Management Practices"]],
  ["Arts and humanities", ["History", "Religion Studies", "Dramatic Arts", "Music", "Visual Arts", "Design", "Dance Studies", "Equine Studies"]],
];
const ALL_SUBJECTS = SUBJECT_GROUPS.flatMap(([, subjects]) => subjects);
const STUDY_FIELDS = ["Engineering", "Teaching and education", "Finance and accounting", "IT and computer science", "Science and research", "Health and medicine", "Business and management", "Law", "Agriculture", "Construction and built environment", "Trades and artisan", "Hospitality and tourism", "Arts and design", "Social work and community", "Energy and mining"];

function customStudyFieldText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.split(",").map((field) => field.trim()).filter((field) => field && !STUDY_FIELDS.includes(field)).join(", ");
}

const EMPTY_GUARDIAN: GuardianProfile = {
  fullName: "", relationship: "", phone: "", altPhone: "", email: "",
  idNumber: "", address: "", employmentStatus: "", occupation: "",
};

async function authHeaders(): Promise<Record<string, string>> {
  const client = getSupabaseClient();
  const token = client ? (await client.auth.getSession()).data.session?.access_token : undefined;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function isSignedIn(headers: Record<string, string>) {
  return Boolean(headers.Authorization);
}

function profileWithLegacyGuardians(profile: ApplicationProfile): ApplicationProfile {
  const stringValue = (key: string) => typeof profile[key] === "string" ? profile[key] as string : "";
  const guardians: GuardianProfile[] = (profile.guardians ?? []).map((guardian) => ({ ...EMPTY_GUARDIAN, ...guardian }));
  for (const number of [1, 2] as const) {
    const name = stringValue(`parent${number}Name`);
    if (typeof name !== "string" || !name.trim()) continue;
    const legacy: GuardianProfile = {
      fullName: name,
      relationship: number === 1 ? stringValue("kinRelationship") : "",
      phone: stringValue(`parent${number}Phone`) || (number === 1 ? stringValue("kinPhone") : ""),
      altPhone: "",
      email: stringValue(`parent${number}Email`) || (number === 1 ? stringValue("kinEmail") : ""),
      idNumber: stringValue(`parent${number}IdNumber`),
      address: "",
      employmentStatus: "",
      occupation: stringValue(`parent${number}Occupation`),
    };
    const index = number - 1;
    if (guardians[index]) {
      guardians[index] = Object.fromEntries(
        Object.entries(guardians[index]).map(([key, value]) => [key, value || legacy[key as keyof GuardianProfile] || ""]),
      ) as GuardianProfile;
    } else {
      guardians.push(legacy);
    }
  }
  if (!guardians.length && stringValue("kinName")) {
    guardians.push({
      ...EMPTY_GUARDIAN,
      fullName: stringValue("kinName"),
      relationship: stringValue("kinRelationship"),
      phone: stringValue("kinPhone"),
      email: stringValue("kinEmail"),
    });
  }
  return { ...profile, guardians };
}

function bytesLabel(size: number) {
  return size < 1024 * 1024 ? `${Math.max(1, Math.ceil(size / 1024))} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export default function PersonalInformationPage() {
  const { profile, setApplicationProfile, setProfile, hydrated } = useVulaStore();
  const [form, setForm] = useState<ApplicationProfile>({});
  const [marks, setMarks] = useState<{ subject: string; mark: string }[]>([]);
  const [customStudyFieldsDraft, setCustomStudyFieldsDraft] = useState("");
  const [documents, setDocuments] = useState<Record<string, DocumentInfo>>({});
  const [signedIn, setSignedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState(0);
  const [busyDocument, setBusyDocument] = useState("");
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const initialProfile = useRef<ApplicationProfile>({});
  const initialMarks = useRef<Record<string, number>>({});
  const initialProvince = useRef("");
  const uploadInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const completion = useMemo(
    () => getProfileCompletion(
      form,
      profile.marks ?? {},
      Object.fromEntries(Object.keys(documents).map((key) => [key, true])) as Partial<Record<ProfileDocumentKey, boolean>>,
    ),
    [form, profile.marks, documents],
  );

  const filled = (key: string) => typeof form[key] === "string" && (form[key] as string).trim() !== "";
  const stepDone = [
    filled("firstName") && filled("surname") && filled("email") && filled("phone"),
    filled("street") && filled("city") && filled("province"),
    Boolean(form.guardianNotApplicable) || (form.guardians?.length ?? 0) > 0 || filled("kinName"),
    filled("school") || filled("matricStatus") || marks.some((row) => row.subject.trim() && row.mark.trim()),
    Object.keys(documents).length > 0,
  ];

  useEffect(() => {
    if (!hydrated) return;
    let active = true;
    const load = async () => {
      try {
        const headers = await authHeaders();
        if (!active) return;
        setSignedIn(isSignedIn(headers));
        const currentState = useVulaStore.getState();
        if (isSignedIn(headers)) {
          const response = await fetch("/api/profile/personal-information", { headers });
          const data = await response.json() as {
            applicationProfile?: ApplicationProfile;
            marks?: Record<string, number>;
            province?: string;
            error?: string;
          };
          if (!response.ok) throw new Error(data.error ?? "Could not load your saved profile.");
          if (!active) return;
          const saved = profileWithLegacyGuardians({
            ...(data.applicationProfile ?? {}),
            province: data.applicationProfile?.province || data.province || "",
          });
          setForm(saved);
          setCustomStudyFieldsDraft(customStudyFieldText(saved.preferredStudyFields));
          initialProfile.current = saved;
          const savedMarks = data.marks ?? {};
          setMarks(Object.entries(savedMarks).map(([subject, mark]) => ({ subject, mark: String(mark) })));
          initialMarks.current = savedMarks;
          initialProvince.current = data.province ?? "";
          useVulaStore.getState().setApplicationProfile(saved);
          useVulaStore.getState().setProfile({
            ...currentState.profile,
            marks: savedMarks,
            province: data.province || currentState.profile.province,
          });
          const vaultResponse = await fetch("/api/vault", { headers });
          const vault = await vaultResponse.json() as Record<string, DocumentInfo> & { error?: string };
          if (!vaultResponse.ok) throw new Error(vault.error ?? "Could not load your private documents.");
          if (active) setDocuments(vault);
        } else {
          const localProfile = profileWithLegacyGuardians(currentState.ap);
          const localMarks = currentState.profile.marks ?? {};
          setForm(localProfile);
          setCustomStudyFieldsDraft(customStudyFieldText(localProfile.preferredStudyFields));
          initialProfile.current = localProfile;
          setMarks(Object.entries(localMarks).map(([subject, mark]) => ({ subject, mark: String(mark) })));
          initialMarks.current = localMarks;
          initialProvince.current = currentState.profile.province ?? "";
        }
      } catch (error) {
        if (active) setNotice({ text: error instanceof Error ? error.message : "Could not load your profile.", error: true });
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [hydrated]);

  const setField = (key: string, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const setMark = (index: number, patch: Partial<(typeof marks)[number]>) => {
    setMarks((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row));
  };

  const adjustMark = (index: number, delta: number) => {
    const currentMark = Number(marks[index]?.mark) || 0;
    setMark(index, { mark: String(Math.max(0, Math.min(100, currentMark + delta))) });
  };

  const gradedMarks = marks
    .filter((row) => row.subject && row.mark !== "" && !/Life Orientation/.test(row.subject))
    .map((row) => Number(row.mark));
  const average = gradedMarks.length ? Math.round(gradedMarks.reduce((sum, mark) => sum + mark, 0) / gradedMarks.length) : null;
  const preferredFields = typeof form.preferredStudyFields === "string"
    ? form.preferredStudyFields.split(",").map((field) => field.trim()).filter(Boolean)
    : [];
  const selectedStudyFields = preferredFields.filter((field) => STUDY_FIELDS.includes(field));

  const goTo = (next: number) => {
    setStep(Math.max(0, Math.min(STEPS.length - 1, next)));
    setNotice(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const validateMarks = () => {
    const parsed: Record<string, number> = {};
    for (const row of marks) {
      if (!row.subject.trim() && !row.mark.trim()) continue;
      const mark = Number(row.mark);
      if (!row.subject.trim() || !row.mark.trim() || !Number.isFinite(mark) || mark < 0 || mark > 100) {
        return { marks: null, error: "Enter a subject and a mark from 0 to 100 for each academic result." };
      }
      parsed[row.subject.trim()] = mark;
    }
    return { marks: parsed, error: null };
  };

  const save = async () => {
    setNotice(null);
    const validationError = validateApplicationProfile(form);
    if (validationError) {
      setNotice({ text: validationError, error: true });
      return;
    }
    const checkedMarks = validateMarks();
    if (checkedMarks.error || !checkedMarks.marks) {
      setNotice({ text: checkedMarks.error ?? "Check your subject marks.", error: true });
      return;
    }
    setSaving(true);
    const nextForm: ApplicationProfile = {
      ...form,
      average: form.overallAverage || form.average || "",
      guardians: form.guardianNotApplicable ? [] : form.guardians ?? [],
    };
    const [guardianOne, guardianTwo] = nextForm.guardians ?? [];
    Object.assign(nextForm, {
      parent1Name: guardianOne?.fullName ?? "",
      parent1IdNumber: guardianOne?.idNumber ?? "",
      parent1Phone: guardianOne?.phone ?? "",
      parent1Email: guardianOne?.email ?? "",
      parent1Occupation: guardianOne?.occupation ?? "",
      parent2Name: guardianTwo?.fullName ?? "",
      parent2IdNumber: guardianTwo?.idNumber ?? "",
      parent2Phone: guardianTwo?.phone ?? "",
      parent2Email: guardianTwo?.email ?? "",
      parent2Occupation: guardianTwo?.occupation ?? "",
    });
    const clearFields = Object.entries(nextForm).flatMap(([key, value]) => {
      const previous = initialProfile.current[key];
      return typeof value === "string" && !value.trim() && typeof previous === "string" && previous.trim() ? [key] : [];
    });
    const previousGuardians = initialProfile.current.guardians ?? [];
    if ((nextForm.guardians?.length ?? 0) < previousGuardians.length) clearFields.push("guardians");
    (nextForm.guardians ?? []).forEach((guardian, index) => {
      const previousGuardian = previousGuardians[index];
      if (!previousGuardian) return;
      for (const [key, value] of Object.entries(guardian)) {
        if (typeof value !== "string") continue;
        const previousValue = previousGuardian[key as keyof GuardianProfile];
        if (!value.trim() && typeof previousValue === "string" && previousValue.trim()) {
          clearFields.push(`guardians.${index}.${key}`);
        }
      }
    });
    if (Object.keys(checkedMarks.marks).length === 0 && Object.keys(initialMarks.current).length) clearFields.push("marks");
    if (!nextForm.province && initialProvince.current) clearFields.push("province");
    try {
      if (signedIn) {
        const response = await fetch("/api/profile/personal-information", {
          method: "PATCH",
          headers: { "Content-Type": "application/json", ...await authHeaders() },
          body: JSON.stringify({
            applicationProfile: nextForm,
            marks: checkedMarks.marks,
            province: typeof nextForm.province === "string" ? nextForm.province : "",
            clearFields,
          }),
        });
        const result = await response.json() as { error?: string };
        if (!response.ok) throw new Error(result.error ?? "Could not save your profile.");
      }
      setApplicationProfile(nextForm);
      setProfile({ ...profile, marks: checkedMarks.marks, province: typeof nextForm.province === "string" ? nextForm.province : profile.province });
      setForm(nextForm);
      initialProfile.current = nextForm;
      initialMarks.current = checkedMarks.marks;
      initialProvince.current = typeof nextForm.province === "string" ? nextForm.province : "";
      setNotice({ text: signedIn ? "Saved to your private account." : "Saved on this device." });
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : "Could not save your profile.", error: true });
    } finally {
      setSaving(false);
    }
  };

  const updateGuardian = (index: number, key: keyof GuardianProfile, value: string | boolean) => {
    setForm((current) => ({
      ...current,
      guardians: (current.guardians ?? []).map((guardian, itemIndex) =>
        itemIndex === index
          ? { ...guardian, [key]: value, ...(key === "sameAsApplicant" && value === true ? { address: "" } : {}) }
          : guardian,
      ),
    }));
  };

  const uploadDocument = async (key: string, file?: File) => {
    if (!file) return;
    setNotice(null);
    const headers = await authHeaders();
    if (!isSignedIn(headers)) {
      setNotice({ text: "Sign in to upload documents to private storage.", error: true });
      return;
    }
    setBusyDocument(key);
    try {
      const body = new FormData();
      body.set("key", key);
      body.set("file", file);
      const response = await fetch("/api/vault", { method: "POST", headers, body });
      const result = await response.json() as { error?: string; cleanupWarning?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not upload this document.");
      const listResponse = await fetch("/api/vault", { headers });
      const listed = await listResponse.json() as Record<string, DocumentInfo> & { error?: string };
      if (!listResponse.ok) throw new Error(listed.error ?? "Uploaded, but the list could not be refreshed.");
      setDocuments(listed);
      setNotice({ text: result.cleanupWarning ?? `${file.name} saved to your private vault.` });
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : "Could not upload this document.", error: true });
    } finally {
      setBusyDocument("");
    }
  };

  const openDocument = async (key: string, download: boolean) => {
    const tab = window.open("about:blank", "_blank");
    setBusyDocument(key);
    try {
      const headers = await authHeaders();
      const response = await fetch(`/api/vault?key=${encodeURIComponent(key)}${download ? "&download=1" : ""}`, { headers });
      const result = await response.json() as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error ?? "Could not open this document.");
      if (tab) tab.location.assign(result.url);
      else window.location.assign(result.url);
    } catch (error) {
      tab?.close();
      setNotice({ text: error instanceof Error ? error.message : "Could not open this document.", error: true });
    } finally {
      setBusyDocument("");
    }
  };

  const removeDocument = async (key: string) => {
    if (!window.confirm("Delete this document from your private vault?")) return;
    setBusyDocument(key);
    try {
      const response = await fetch(`/api/vault?key=${encodeURIComponent(key)}`, { method: "DELETE", headers: await authHeaders() });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not delete this document.");
      setDocuments((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
      setNotice({ text: "Document deleted." });
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : "Could not delete this document.", error: true });
    } finally {
      setBusyDocument("");
    }
  };

  const textField = (
    key: string,
    label: string,
    options: { type?: string; helper?: string; required?: boolean; autoComplete?: string } = {},
  ) => (
    <label className="label" htmlFor={`personal-${key}`} key={key}>
      {label}{options.required && <span aria-hidden="true"> *</span>}
      <input
        id={`personal-${key}`}
        className="field"
        type={options.type ?? "text"}
        autoComplete={options.autoComplete}
        required={options.required}
        value={typeof form[key] === "string" ? form[key] as string : ""}
        onChange={(event) => setField(key, event.target.value)}
      />
      {options.helper && <span className="helper">{options.helper}</span>}
    </label>
  );

  const renderDocument = ({ key, label, description }: (typeof DOCUMENTS)[number]) => {
    const document = documents[key];
    const extension = document?.name.split(".").pop()?.toUpperCase() ?? "";
    return (
      <article className="document-item" key={key}>
        <div className="document-icon"><FileText size={20} aria-hidden="true" /></div>
        <div className="document-info">
          <strong>{label}</strong>
          {document
            ? <span className="small muted">{document.name} · {extension} · {bytesLabel(document.size)}{document.verification_status === "verified" ? " · Verified" : ""}</span>
            : <span className="helper">{description}</span>}
        </div>
        <div className="document-actions">
          <button className="button button-secondary button-small" type="button" aria-label={`${document ? "Replace" : "Upload"} ${label}`} disabled={!signedIn || busyDocument !== ""} onClick={() => uploadInputRefs.current[key]?.click()}>
            <Upload size={15} aria-hidden="true" />{busyDocument === key ? "Working…" : document ? "Replace" : "Upload"}
          </button>
          <input
            ref={(element) => { uploadInputRefs.current[key] = element; }}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            hidden
            aria-label={`Choose ${label} file`}
            onChange={(event) => { void uploadDocument(key, event.target.files?.[0]); event.currentTarget.value = ""; }}
          />
          {document && <>
            <button className="button button-ghost button-small" type="button" disabled={busyDocument !== ""} onClick={() => void openDocument(key, false)}>Preview</button>
            <button className="icon-button" type="button" aria-label={`Download ${label}`} disabled={busyDocument !== ""} onClick={() => void openDocument(key, true)}><Download size={16} aria-hidden="true" /></button>
            <button className="icon-button" type="button" aria-label={`Delete ${label}`} disabled={busyDocument !== ""} onClick={() => void removeDocument(key)}><Trash2 size={16} aria-hidden="true" /></button>
          </>}
        </div>
      </article>
    );
  };

  if (loading) {
    return <section className="stack"><div className="card" role="status">Loading your information…</div></section>;
  }

  const last = step === STEPS.length - 1;

  return (
    <section className="stack personal-page">
      <PageHero
        title="Personal information"
        sub="Fill this in once and reuse it on every application."
        stats={[{ value: `${completion.percent}%`, label: "Complete" }, { value: Object.keys(documents).length, label: "Documents" }]}
      />

      <div className="steps-nav" role="tablist" aria-label="Profile steps">
        {STEPS.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={step === index}
            className={`step-tab${step === index ? " on" : ""}${stepDone[index] ? " done" : ""}`}
            onClick={() => goTo(index)}
          >
            <span className="sn2">{stepDone[index] && step !== index ? <Check size={13} aria-hidden="true" /> : index + 1}</span>
            {item.label}
          </button>
        ))}
      </div>
      <div className="step-progress">
        <div className="progress-track" role="progressbar" aria-label="Steps" aria-valuemin={0} aria-valuemax={STEPS.length} aria-valuenow={step + 1}>
          <div className="progress-fill" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
        </div>
        <span className="helper">Step {step + 1} of {STEPS.length} · {STEPS[step].label}</span>
      </div>

      {!signedIn && (
        <p className="message message-warning small">Saving on this device only. <Link className="call-link" href="/settings/#account">Sign in</Link> to sync and upload documents.</p>
      )}

      {step === 0 && (
        <section className="card" id="personal">
          <h2>About you</h2>
          <div className="field-grid">
            {textField("firstName", "First name", { required: true, autoComplete: "given-name" })}
            {textField("surname", "Surname", { required: true, autoComplete: "family-name" })}
            {textField("preferredName", "Preferred name", { autoComplete: "nickname" })}
            {textField("dob", "Date of birth", { type: "date", autoComplete: "bday" })}
            {textField("email", "Email address", { type: "email", required: true, autoComplete: "email" })}
            {textField("phone", "Mobile number", { type: "tel", required: true, autoComplete: "tel" })}
          </div>
          <details className="fold-inline">
            <summary>More details (only if an application asks)</summary>
            <div className="field-grid">
              {textField("middleNames", "Middle name(s)")}
              {textField("idNumber", "SA ID number", { autoComplete: "off" })}
              {textField("passportNumber", "Passport number", { autoComplete: "off" })}
              {textField("gender", "Gender")}
              {textField("nationality", "Nationality")}
              {textField("citizenship", "Citizenship")}
              {textField("altPhone", "Alternative number", { type: "tel" })}
              {textField("maritalStatus", "Marital status")}
              {textField("populationGroup", "Population group", { helper: "Only when genuinely required." })}
              {textField("homeLanguage", "Home language")}
            </div>
          </details>
        </section>
      )}

      {step === 1 && (
        <section className="card" id="address">
          <h2>Where you live</h2>
          <div className="field-grid">
            {textField("street", "Street address", { autoComplete: "address-line1" })}
            {textField("suburb", "Suburb", { autoComplete: "address-level3" })}
            {textField("city", "City / town", { autoComplete: "address-level2" })}
            <label className="label" htmlFor="personal-province">Province
              <select id="personal-province" className="select" value={typeof form.province === "string" ? form.province : ""} onChange={(event) => setField("province", event.target.value)}>
                <option value="">Select a province</option>
                {PROVINCES.map((provinceName) => <option key={provinceName}>{provinceName}</option>)}
              </select>
            </label>
            {textField("postalCode", "Postal code", { autoComplete: "postal-code" })}
            {textField("country", "Country", { autoComplete: "country-name" })}
          </div>
          <label className="check-row">
            <input type="checkbox" checked={Boolean(form.postalSame)} onChange={(event) => setForm((current) => ({ ...current, postalSame: event.target.checked }))} />
            <span>Postal address is the same</span>
          </label>
          {!form.postalSame && (
            <label className="label" htmlFor="personal-postalAddress">Postal address
              <textarea id="personal-postalAddress" className="textarea personal-textarea" value={typeof form.postalAddress === "string" ? form.postalAddress : ""} onChange={(event) => setField("postalAddress", event.target.value)} />
            </label>
          )}
        </section>
      )}

      {step === 2 && (
        <section className="card" id="family">
          <h2>Parent or guardian</h2>
          <label className="check-row">
            <input type="checkbox" checked={Boolean(form.guardianNotApplicable)} onChange={(event) => setForm((current) => ({ ...current, guardianNotApplicable: event.target.checked }))} />
            <span>This does not apply to me</span>
          </label>
          {!form.guardianNotApplicable && (
            <>
              {(form.guardians ?? []).map((guardian, index) => (
                <div className="guardian-card" key={`guardian-${index}`}>
                  <div className="row row-between wrap"><h3>Guardian {index + 1}</h3>
                    <button className="button button-ghost button-small" type="button" onClick={() => setForm((current) => ({ ...current, guardians: (current.guardians ?? []).filter((_, itemIndex) => itemIndex !== index) }))}>
                      <Trash2 size={15} aria-hidden="true" /> Remove
                    </button>
                  </div>
                  <div className="field-grid">
                    {([
                      ["fullName", "Full name", "text"], ["relationship", "Relationship to you", "text"],
                      ["phone", "Mobile number", "tel"], ["email", "Email address", "email"],
                      ["idNumber", "ID number (only if required)", "text"], ["occupation", "Occupation", "text"],
                    ] as const).map(([key, label, type]) => {
                      const id = `guardian-${index}-${key}`;
                      return <label className="label" htmlFor={id} key={key}>{label}
                        <input id={id} className="field" type={type} autoComplete="off" value={guardian[key] ?? ""} onChange={(event) => updateGuardian(index, key, event.target.value)} />
                      </label>;
                    })}
                  </div>
                  <label className="check-row">
                    <input type="checkbox" checked={Boolean(guardian.sameAsApplicant)} onChange={(event) => updateGuardian(index, "sameAsApplicant", event.target.checked)} />
                    <span>Same address as mine</span>
                  </label>
                  {!guardian.sameAsApplicant && (
                    <label className="label" htmlFor={`guardian-${index}-address`}>Address
                      <input id={`guardian-${index}-address`} className="field" autoComplete="off" value={guardian.address ?? ""} onChange={(event) => updateGuardian(index, "address", event.target.value)} />
                    </label>
                  )}
                </div>
              ))}
              <button className="button button-secondary" type="button" disabled={(form.guardians?.length ?? 0) >= 5} onClick={() => setForm((current) => ({ ...current, guardians: [...(current.guardians ?? []), { ...EMPTY_GUARDIAN }] }))}>
                <Plus size={17} aria-hidden="true" /> Add parent / guardian
              </button>
            </>
          )}
          <details className="fold-inline">
            <summary>Emergency contact (optional)</summary>
            <div className="field-grid">
              {textField("kinName", "Full name")}
              {textField("kinRelationship", "Relationship")}
              {textField("kinPhone", "Phone", { type: "tel" })}
              {textField("kinEmail", "Email", { type: "email" })}
            </div>
          </details>
        </section>
      )}

      {step === 3 && (
        <section className="card" id="academic">
          <h2>Your education</h2>
          <div className="field-grid">
            {textField("school", "School or institution")}
            {textField("educationLevel", "Current level")}
            <label className="label" htmlFor="personal-matricStatus">Matric status
              <select id="personal-matricStatus" className="select" value={typeof form.matricStatus === "string" ? form.matricStatus : ""} onChange={(event) => setField("matricStatus", event.target.value)}>
                <option value="">Select status</option><option>In progress</option><option>Completed</option><option>Not applicable</option>
              </select>
            </label>
            {textField("matricYear", "Matric year", { type: "number" })}
            {textField("overallAverage", "Overall average (%)", { type: "number" })}
            {textField("highestQualification", "Highest qualification")}
          </div>
          <div className="academic-marks">
            <div className="row row-between wrap"><h3>Subjects and marks</h3></div>
            <p className="small muted">Add your latest results. Marks are saved with your profile.</p>
            {marks.map((row, index) => (
              <div className="sjr" key={`mark-${index}`}>
                <select aria-label={`Subject ${index + 1}`} value={row.subject} onChange={(event) => setMark(index, { subject: event.target.value })}>
                  <option value="">Choose subject</option>
                  {row.subject && !ALL_SUBJECTS.includes(row.subject) && <option value={row.subject}>{row.subject}</option>}
                  {SUBJECT_GROUPS.map(([group, subjects]) => (
                    <optgroup label={group} key={group}>{subjects.map((subject) => <option key={subject} value={subject}>{subject}</option>)}</optgroup>
                  ))}
                </select>
                <div className="sjl">
                  <div className="stp">
                    <button type="button" aria-label="Lower mark" onClick={() => adjustMark(index, -1)}>−</button>
                    <input type="number" min={0} max={100} step={1} inputMode="numeric" placeholder="--" aria-label={`Mark for ${row.subject || `subject ${index + 1}`}`} value={row.mark}
                      onChange={(event) => setMark(index, { mark: event.target.value === "" ? "" : String(Math.max(0, Math.min(100, Math.round(Number(event.target.value))))) })} />
                    <button type="button" aria-label="Raise mark" onClick={() => adjustMark(index, 1)}>+</button>
                    <i>%</i>
                  </div>
                  <button className="sjx" type="button" onClick={() => setMarks((current) => current.filter((_, rowIndex) => rowIndex !== index))}>Remove</button>
                </div>
              </div>
            ))}
            <button className="addsj" type="button" onClick={() => setMarks((current) => [...current, { subject: "", mark: "" }])}>+ Add a subject</button>
            <div className="avg">{average === null ? "Your average will show here" : <>Your average: <b>{average}%</b> <small>(without Life Orientation)</small></>}</div>
            {marks.length === 0 && <p className="empty-state">No subjects yet.</p>}
          </div>
          <details className="fold-inline">
            <summary>Experience and interests (optional)</summary>
            <div className="field-grid">
              {textField("employmentStatus", "Employment status")}
              {textField("careerInterests", "Career interests")}
              {textField("skills", "Skills")}
              <label className="label" htmlFor="personal-workExperience">Work experience
                <textarea id="personal-workExperience" className="textarea personal-textarea" value={typeof form.workExperience === "string" ? form.workExperience : ""} onChange={(event) => setField("workExperience", event.target.value)} />
              </label>
            </div>
            <div className="fh">Fields I like <small>(pick any)</small></div>
            <div className="fl">
              {STUDY_FIELDS.map((field) => {
                const selected = selectedStudyFields.includes(field);
                return <button type="button" key={field} className={selected ? "on" : ""} aria-pressed={selected} onClick={() => {
                  const nextSelected = selected
                    ? selectedStudyFields.filter((item) => item !== field)
                    : [...selectedStudyFields, field];
                  const customFields = customStudyFieldsDraft.split(",").map((item) => item.trim()).filter((item) => item && !STUDY_FIELDS.includes(item));
                  setField("preferredStudyFields", [...nextSelected, ...customFields].join(", "));
                }}>{field}</button>;
              })}
            </div>
            <label className="label" htmlFor="personal-customStudyFields">Other preferred fields
              <input id="personal-customStudyFields" className="field" value={customStudyFieldsDraft} onChange={(event) => {
                setCustomStudyFieldsDraft(event.target.value);
                const nextCustom = event.target.value.split(",").map((field) => field.trim()).filter((field) => field && !STUDY_FIELDS.includes(field));
                setField("preferredStudyFields", [...selectedStudyFields, ...nextCustom].join(", "));
              }} />
            </label>
          </details>
        </section>
      )}

      {step === 4 && (
        <section className="card" id="documents">
          <div><h2>Your documents</h2><p className="small muted">PDF, JPG or PNG up to 10 MB. Private to your account.</p></div>
          <div className="document-list">{DOCUMENTS.slice(0, MAIN_DOCS).map(renderDocument)}</div>
          <details className="fold-inline">
            <summary>More documents</summary>
            <div className="document-list">{DOCUMENTS.slice(MAIN_DOCS).map(renderDocument)}</div>
          </details>
        </section>
      )}

      {notice && <p className={`message${notice.error ? " message-error" : " message-success"}`} role={notice.error ? "alert" : "status"}>{notice.text}</p>}

      <div className="step-bar">
        <button className="button button-ghost" type="button" disabled={step === 0} onClick={() => goTo(step - 1)}><ArrowLeft size={16} aria-hidden="true" /> Back</button>
        <div className="row">
          <button className={`button${last ? "" : " button-secondary"}`} type="button" onClick={() => void save()} disabled={saving}><Save size={16} aria-hidden="true" />{saving ? "Saving…" : "Save"}</button>
          {!last && <button className="button" type="button" onClick={() => goTo(step + 1)}>Next <ArrowRight size={16} aria-hidden="true" /></button>}
        </div>
      </div>
    </section>
  );
}