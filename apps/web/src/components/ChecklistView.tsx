"use client";

import { useState } from "react";
import { Check, Save } from "lucide-react";
import type { ChecklistItem } from "@/lib/types";

export function ChecklistView({
  items,
  onSave,
}: {
  items: ChecklistItem[];
  onSave: (items: ChecklistItem[]) => void;
}) {
  const [values, setValues] = useState(items);
  const [saved, setSaved] = useState(false);

  if (!values.length) return null;

  return (
    <section className="card">
      <div>
        <p className="eyebrow">Get ready to apply</p>
        <h3>Document checklist</h3>
      </div>
      <div className="check-list">
        {values.map((item) => (
          <label className={`check-row${item.done ? " checked" : ""}`} key={item.id}>
            <input
              type="checkbox"
              checked={item.done}
              onChange={(event) => {
                setSaved(false);
                setValues((current) =>
                  current.map((entry) => (entry.id === item.id ? { ...entry, done: event.target.checked } : entry)),
                );
              }}
            />
            <span>{item.label}</span>
          </label>
        ))}
      </div>
      <button
        className="button button-secondary button-block"
        type="button"
        onClick={() => {
          onSave(values);
          setSaved(true);
        }}
      >
        {saved ? <Check size={18} aria-hidden="true" /> : <Save size={18} aria-hidden="true" />}
        {saved ? "Saved to Prepare" : "Save to Prepare"}
      </button>
    </section>
  );
}
