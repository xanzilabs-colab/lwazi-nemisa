"use client";

import { useState } from "react";
import { Plus, Search, Sparkles } from "lucide-react";
import { api } from "@/lib/api";
import { provinces, studySubjects } from "@/lib/samples";
import { useVulaStore } from "@/lib/store";
import type { CourseRow, EligibilityResponse } from "@/lib/types";

export default function StudyPage() {
  const { profile, setProfile, hydrated, settings } = useVulaStore();
  const [dirty, setDirty] = useState(false);
  const [marks, setMarks] = useState<Record<string, number>>({
    Mathematics: 0,
    English: 0,
    "Physical Sciences": 0,
    "Life Sciences": 0,
    Geography: 0,
    "Business Studies": 0,
  });
  const [province, setProvince] = useState("");
  const [income, setIncome] = useState("");
  const [newSubject, setNewSubject] = useState("");
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<EligibilityResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const visibleMarks = !dirty && hydrated && Object.keys(profile.marks ?? {}).length ? profile.marks! : marks;
  const visibleProvince = !dirty && hydrated ? profile.province ?? province : province;
  const visibleIncome = !dirty && hydrated ? (profile.household_income === undefined ? income : String(profile.household_income)) : income;

  const addSubject = () => {
    const name = newSubject.trim();
    if (!name || !studySubjects.some((subject) => subject.toLowerCase() === name.toLowerCase())) {
      setError("Choose a subject from the list.");
      return;
    }
    if (!(name in visibleMarks)) setMarks({ ...visibleMarks, [name]: 0 });
    setDirty(true);
    setNewSubject("");
    setSearch("");
    setError("");
  };

  const showOptions = async () => {
    setError("");
    setBusy(true);
    const invalidMark = Object.entries(visibleMarks).find(([, value]) => !Number.isFinite(value) || value < 0 || value > 100);
    if (invalidMark) {
      setError(`${invalidMark[0]} must be a mark from 0 to 100.`);
      setBusy(false);
      return;
    }
    const cleanedMarks = Object.fromEntries(Object.entries(visibleMarks));
    if (!Object.keys(cleanedMarks).length) {
      setError("Add at least one subject mark between 0 and 100.");
      setBusy(false);
      return;
    }
    const householdIncome = visibleIncome ? Number(visibleIncome) : undefined;
    const savedProfile = {
      ...profile,
      marks: cleanedMarks,
      province: visibleProvince || undefined,
      household_income: householdIncome,
    };
    setProfile(savedProfile);
    try {
      setResult(await api.eligibility({
        marks: cleanedMarks,
        province: visibleProvince || undefined,
        household_income: householdIncome,
      }));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Lwazi could not load study options.");
    } finally {
      setBusy(false);
    }
  };

  const groups: { title: string; courses: CourseRow[] }[] = result
    ? [
        { title: "Realistic", courses: result.courses.realistic },
        { title: "Stretch", courses: result.courses.stretch },
        { title: "Not yet", courses: result.courses.not_yet },
      ]
    : [];

  return (
    <section className="stack">
      <div className="hero hero-soft">
        <p className="eyebrow">Discover</p>
        <h1>What could I study with my marks?</h1>
        <p>Enter your school subjects and results to explore illustrative options. Confirm every requirement with the institution.</p>
      </div>
      <section className="card">
        <p className="eyebrow">Your school results</p>
        <div className="field-grid">
          {Object.entries(marks).map(([subject, mark]) => (
            <label className="label" key={subject} htmlFor={`mark-${subject}`}>
              {subject}{subject === "Life Orientation" && <span className="helper">Not counted toward this APS illustration</span>}
              <span className="row">
                <input
                  id={`mark-${subject}`}
                  className="field"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  inputMode="numeric"
                  value={visibleMarks[subject] ?? mark}
                  onChange={(event) => { setDirty(true); setMarks((current) => ({ ...current, [subject]: Number(event.target.value) })); }}
                />
                <span aria-hidden="true">%</span>
              </span>
            </label>
          ))}
        </div>
        <div className="grid-2">
          <label className="label" htmlFor="subject-search">Add another subject
            <div className="row">
              <input
                id="subject-search"
                className="field"
                list="study-subjects"
                value={search || newSubject}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setNewSubject(event.target.value);
                }}
                placeholder="Search subject"
              />
              <datalist id="study-subjects">{studySubjects.map((subject) => <option key={subject} value={subject} />)}</datalist>
              <button className="icon-button" type="button" aria-label="Add subject" onClick={addSubject}><Plus size={19} aria-hidden="true" /></button>
            </div>
          </label>
          <label className="label" htmlFor="province">Province
            <select id="province" className="select" value={visibleProvince} onChange={(event) => { setDirty(true); setProvince(event.target.value); }}>
              <option value="">Choose province</option>
              {provinces.map((name) => <option key={name}>{name}</option>)}
            </select>
          </label>
        </div>
        <label className="label" htmlFor="income">Household income band (optional)
          <select id="income" className="select" value={visibleIncome} onChange={(event) => { setDirty(true); setIncome(event.target.value); }}>
            <option value="">Prefer not to say / not sure</option>
            <option value="175000">Up to R350,000 a year</option>
            <option value="500000">Above R350,000 a year</option>
          </select>
        </label>
        {settings.gradeMode && <div className="message">Talk to your teacher or parent about subject choices. Course requirements differ between institutions.</div>}
        <button className="button button-block" type="button" disabled={busy} onClick={() => void showOptions()}>
          {busy ? <><span className="spinner" /> Finding options…</> : <><Search size={18} aria-hidden="true" /> Show my options</>}
        </button>
        {error && <div className="message message-error" role="alert">{error}</div>}
      </section>

      <div className="disclaimer"><strong>Illustrative data. Funding is never promised.</strong> Check the current entry requirements and funding rules with the institution and NSFAS.</div>

      {result && (
        <section className="stack" aria-live="polite">
          <div className="card">
            <div className="course-aps"><strong>{result.aps.aps}</strong><div><h2>Illustrative APS</h2><p className="small">{result.aps.note}</p></div></div>
            <div className="row wrap">{result.aps.counted.map((subject) => <span className="pill" key={subject.subject}>{subject.subject}: {subject.percent}% · {subject.points} points</span>)}</div>
          </div>
          <div className="study-results">
            {groups.map((group) => (
              <section className="course-group" key={group.title}>
                <h2 className="section-title">{group.title}</h2>
                {!group.courses.length ? <div className="empty-state">No options in this group were returned for these marks.</div> : group.courses.map((course) => (
                  <article className="course-card" key={course.id}>
                    <span className="pill">{course.type} · {course.province}</span>
                    <div><h3>{course.course}</h3><p className="small muted">{course.institution} · {course.duration_years} year{course.duration_years === 1 ? "" : "s"}</p></div>
                    <strong>{course.funding}</strong>
                    {course.gaps.length > 0 && <div><strong>Gaps to check</strong><ul className="list">{course.gaps.map((gap) => <li key={gap}>{gap}</li>)}</ul></div>}
                  </article>
                ))}
              </section>
            ))}
          </div>
          <div className="disclaimer"><Sparkles size={16} aria-hidden="true" /> {result.courses.disclaimer}</div>
        </section>
      )}
    </section>
  );
}
