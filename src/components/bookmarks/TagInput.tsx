"use client";

import { useState } from "react";

export function TagInput({
  value,
  onChange,
  suggestions,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions: string[];
}) {
  const [draft, setDraft] = useState("");
  const lowerValue = new Set(value.map((t) => t.toLowerCase()));
  const matches = draft.trim()
    ? suggestions
        .filter((s) => s.toLowerCase().includes(draft.trim().toLowerCase()) && !lowerValue.has(s.toLowerCase()))
        .slice(0, 6)
    : [];

  function add(raw: string) {
    const name = raw.trim().replace(/,+$/, "").trim();
    if (!name || lowerValue.has(name.toLowerCase())) {
      setDraft("");
      return;
    }
    // Reuse existing casing if the tag already exists.
    const existing = suggestions.find((s) => s.toLowerCase() === name.toLowerCase());
    onChange([...value, existing ?? name]);
    setDraft("");
  }

  return (
    <div className="tag-input">
      <div className="tag-list">
        {value.map((t) => (
          <span key={t} className="tag">
            {t}
            <button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(value.filter((x) => x !== t))}>
              ×
            </button>
          </span>
        ))}
        <input
          value={draft}
          placeholder={value.length ? "" : "Add tags…"}
          onChange={(e) => {
            const v = e.target.value;
            if (v.endsWith(",")) add(v);
            else setDraft(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add(draft);
            } else if (e.key === "Backspace" && !draft && value.length) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => draft.trim() && add(draft)}
        />
      </div>
      {matches.length > 0 && (
        <div className="tag-suggestions">
          {matches.map((m) => (
            <button
              key={m}
              type="button"
              className="tag ghost"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => add(m)}
            >
              {m}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
