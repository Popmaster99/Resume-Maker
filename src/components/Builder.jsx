import { useEffect, useRef, useState } from "react";
import PhotoCropDialog from "./PhotoCropDialog.jsx";
import {
  MAX_SKILLS,
  SECTIONS,
  SECTION_KEYS,
  PLACEHOLDERS,
  blankPersonal,
  countEntries,
  isBlank,
} from "../lib/resume.js";

const validators = {
  email(value) {
    if (!value) return "";
    const ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
    return ok ? "" : "That email doesn't look quite right. Try something like name@example.com.";
  },
  phone(value) {
    if (!value) return "";
    const validChars = /^\+?[\d\s().-]+$/.test(value);
    const digits = value.replace(/\D/g, "").length;
    const ok = validChars && digits >= 7 && digits <= 15;
    return ok ? "" : "That phone number looks off. Use 7–15 digits, like +1 555 010 1234.";
  },
};

const PERSONAL_FIELDS = [
  { key: "name", label: "Full name", autoComplete: "name" },
  { key: "title", label: "Job title", autoComplete: "organization-title" },
  { key: "email", label: "Email", type: "email", validate: "email", autoComplete: "email" },
  { key: "phone", label: "Phone", type: "tel", validate: "phone", autoComplete: "tel" },
  { key: "location", label: "Location", autoComplete: "address-level2" },
  { key: "linkedin", label: "LinkedIn", inputMode: "url", autoComplete: "url" },
];

function Chevron() {
  return (
    <svg className="icon acc__chev" viewBox="0 0 24 24" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

const sections = {
  personal: "Personal info",
  summary: "Summary",
  experience: "Experience",
  education: "Education",
  projects: "Projects",
  skills: "Skills",
};

function Accordion({ section, count, open, onToggle, children }) {
  return (
    <details id={`section-${section}`} className="acc" open={open} onToggle={(event) => onToggle?.(event.currentTarget.open)}>
      <summary>
        <span className="acc__title">{sections[section]}</span>
        {count > 0 && <span className="badge acc__count">{count}</span>}
        <Chevron />
      </summary>
      <div className="acc__body">{children}</div>
    </details>
  );
}

function EntryCard({ section, entry, index, onChange, onRemove }) {
  const meta = SECTIONS[section];
  const title = `${meta.label} ${index + 1}`;
  return (
    <div className="entry">
      <div className="entry__head">
        <h3 className="entry__title">{title}</h3>
        <button
          type="button"
          className="btn-ghost btn-ghost--danger"
          onClick={() => onRemove(entry.id)}
          aria-label={`Remove ${title.toLowerCase()}`}
        >
          Remove
        </button>
      </div>
      <div className="grid-2">
        {meta.fields.map((field) => {
          const value = entry[field.key] || "";
          const label = field.hint ? `${field.label} ${field.hint}` : field.label;
          return (
            <div className={"field" + (field.full ? " field--full" : "")} key={field.key}>
              <label>
                <span>
                  {field.label} {field.hint && <small>{field.hint}</small>}
                </span>
                {field.type === "textarea" ? (
                  <textarea
                    rows={field.rows || 3}
                    value={value}
                    placeholder={PLACEHOLDERS[section][field.key]}
                    aria-label={`${field.label}, ${title}`}
                    onChange={(event) => onChange(entry.id, field.key, event.target.value)}
                  />
                ) : (
                  <input
                    type="text"
                    inputMode={field.inputMode}
                    value={value}
                    placeholder={PLACEHOLDERS[section][field.key]}
                    aria-label={`${field.label}, ${title}`}
                    onChange={(event) => onChange(entry.id, field.key, event.target.value)}
                  />
                )}
              </label>
              <span className="sr-only">{label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SkillsField({ skills, onAdd, onRemove }) {
  const [value, setValue] = useState("");
  const inputRef = useRef(null);

  const commit = () => {
    if (value.trim()) onAdd(value);
    setValue("");
    inputRef.current?.focus();
  };

  const handleChange = (event) => {
    const next = event.target.value;
    if (!next.includes(",")) {
      setValue(next);
      return;
    }
    const parts = next.split(",");
    const rest = parts.pop();
    parts.forEach((part) => part.trim() && onAdd(part));
    setValue(rest.replace(/^\s+/, ""));
  };

  return (
    <div className="field">
      <label htmlFor="skill-input" className="field__label">
        Add skills
      </label>
      <div className="tags">
        {skills.map((skill, index) => (
          <span className="tag" key={skill + index}>
            {skill}
            <button
              type="button"
              className="tag__remove"
              aria-label={`Remove ${skill}`}
              onClick={() => {
                onRemove(index);
                inputRef.current?.focus();
              }}
            >
              ×
            </button>
          </span>
        ))}
        <input
          type="text"
          id="skill-input"
          ref={inputRef}
          className="tags__input"
          maxLength={40}
          value={value}
          placeholder="Type a skill and press Enter"
          aria-describedby="skill-hint"
          onChange={handleChange}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              commit();
            } else if (event.key === "Backspace" && !value && skills.length) {
              onRemove(skills.length - 1);
            }
          }}
          onBlur={commit}
        />
      </div>
      <p className="field__hint" id="skill-hint">
        Press Enter (or type a comma) to add. Click × or press Backspace to remove.
      </p>
    </div>
  );
}

function PhotoField({ photo, error, onPick, onAdjust, onRemove }) {
  return (
    <div className="field field--full">
      <span className="field__label">
        Profile photo <small>optional</small>
      </span>
      <div className="photo-field">
        <span className="photo-field__preview">
          {photo ? (
            <img src={photo} alt="Your profile photo" />
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="8.5" r="3.6" />
              <path d="M4.5 20c1.1-3.9 4-5.9 7.5-5.9s6.4 2 7.5 5.9" />
            </svg>
          )}
        </span>
        <div className="photo-field__body">
          <div className="photo-field__actions">
            <label className="btn-outline photo-field__pick">
              <input type="file" accept="image/*" className="sr-only" onChange={onPick} />
              {photo ? "Change photo" : "Upload photo"}
            </label>
            {photo && (
              <>
                <button type="button" className="btn-ghost" onClick={onAdjust}>
                  Adjust crop
                </button>
                <button type="button" className="btn-ghost btn-ghost--danger" onClick={onRemove}>
                  Remove
                </button>
              </>
            )}
          </div>
          {error && (
            <p className="field__error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Builder({ data, actions, saveStatus, onReset, sectionRefs }) {
  const [errors, setErrors] = useState({ email: "", phone: "" });
  const [photoError, setPhotoError] = useState("");
  const [crop, setCrop] = useState(null);
  const [open, setOpen] = useState({ personal: true, summary: false, experience: false, education: false, skills: false, projects: false });

  const setOpenFor = (key) => (value) => setOpen((current) => ({ ...current, [key]: value }));

  const filled = {
    personal: Object.values(data.personal).some(value => value.trim()),
    summary: Boolean(data.summary.trim()),
    skills: data.skills.length > 0,
    ...Object.fromEntries(SECTION_KEYS.map(key => [key, countEntries(data, key) > 0])),
  };

  const jumpTo = (key) => {
    const summary = document.querySelector(`#section-${key} > summary`);
    if (!summary) return;
    setOpenFor(key)(true);
    summary.focus({ preventScroll: true });
    summary.scrollIntoView({ block: "start" });
  };

  const validate = (field, value) => {
    setErrors((current) => ({ ...current, [field]: validators[field](value.trim()) }));
  };

  const closeCrop = () => setCrop(null);

  useEffect(
    () => () => {
      if (crop && crop.owned) URL.revokeObjectURL(crop.source);
    },
    [crop]
  );

  const handlePhoto = (event) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = "";
    if (!file) return;
    if (!/^image\//.test(file.type || "")) {
      setPhotoError("Choose an image file such as a JPG, PNG, or WebP.");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setPhotoError("That image is too large. Choose a file under 20 MB.");
      return;
    }
    setPhotoError("");
    setCrop({ source: URL.createObjectURL(file), owned: true });
  };

  const applyCrop = (photo) => {
    actions.setPersonal("photo", photo);
    setPhotoError("");
    closeCrop();
  };

  return (
    <section className="panel panel--edit" id="panel-edit" role="tabpanel" aria-labelledby="tab-edit" ref={sectionRefs?.edit}>
      <div className="form-actions">
        <select value="" aria-label="Jump to section" onChange={(event) => jumpTo(event.target.value)}>
          <option value="" disabled>Jump to section</option>
          {Object.entries(sections).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <button type="button" className="btn-ghost btn-ghost--danger" onClick={onReset}>
          Reset
        </button>
        <span className="save-status" role="status" aria-live="polite" data-state={saveStatus.state}>
          {saveStatus.message}
        </span>
      </div>

      <div className="section-track">
        <span>{Object.values(filled).filter(Boolean).length} of 6 sections started</span>
        <div>
          {Object.entries(sections).map(([key, label]) => (
            <button key={key} type="button" title={label} data-filled={filled[key]}
              aria-label={label + (filled[key] ? ", started" : ", empty")} onClick={() => jumpTo(key)} />
          ))}
        </div>
      </div>
      <form id="resume-form" noValidate onSubmit={(event) => event.preventDefault()}>
        <Accordion section="personal" open={open.personal} onToggle={setOpenFor("personal")}>
          <PhotoField
            photo={data.personal.photo}
            error={photoError}
            onPick={handlePhoto}
            onAdjust={() => setCrop({ source: data.personal.photo, owned: false })}
            onRemove={() => {
              actions.setPersonal("photo", "");
              setPhotoError("");
            }}
          />
          <div className="grid-2">
            {PERSONAL_FIELDS.map((field) => {
              const error = field.validate ? errors[field.validate] : "";
              return (
                <div className="field" key={field.key}>
                  <label>
                    <span>{field.label}</span>
                    <input
                      type={field.type || "text"}
                      value={data.personal[field.key] || ""}
                      placeholder={PLACEHOLDERS[`personal.${field.key}`]}
                      autoComplete={field.autoComplete}
                      inputMode={field.inputMode}
                      aria-invalid={field.validate ? Boolean(error) : undefined}
                      aria-describedby={field.validate ? `err-${field.key}` : undefined}
                      onChange={(event) => actions.setPersonal(field.key, event.target.value)}
                      onBlur={(event) => field.validate && validate(field.validate, event.target.value)}
                      onInput={(event) => {
                        if (field.validate && errors[field.validate]) validate(field.validate, event.target.value);
                      }}
                    />
                  </label>
                  {field.validate && (
                    <p className="field__error" id={`err-${field.key}`} aria-live="polite" hidden={!error}>
                      {error}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </Accordion>

        <Accordion section="summary" open={open.summary} onToggle={setOpenFor("summary")}>
          <div className="field">
            <label>
              <span>Professional summary</span>
              <textarea
                rows={4}
                value={data.summary}
                placeholder={PLACEHOLDERS.summary}
                onChange={(event) => actions.setSummary(event.target.value)}
              />
            </label>
          </div>
        </Accordion>

        {SECTION_KEYS.map((section) => (
          <Accordion
            key={section}
            section={section}
            count={countEntries(data, section)}
            open={open[section]}
            onToggle={setOpenFor(section)}
          >
            <div className="entry-list">
              {data[section].map((entry, index) => (
                <EntryCard
                  key={entry.id}
                  section={section}
                  entry={entry}
                  index={index}
                  onChange={(id, field, value) => actions.setEntryField(section, id, field, value)}
                  onRemove={actions.removeEntry}
                />
              ))}
            </div>
            {!data[section].length && <p className="empty">{SECTIONS[section].empty}</p>}
            <button type="button" className="add-btn" onClick={() => actions.addEntry(section)}>
              + Add {SECTIONS[section].label.toLowerCase()}
            </button>
          </Accordion>
        ))}

        <Accordion section="skills" count={data.skills.length} open={open.skills} onToggle={setOpenFor("skills")}>
          <SkillsField skills={data.skills} onAdd={actions.addSkill} onRemove={actions.removeSkill} />
        </Accordion>
      </form>

      <PhotoCropDialog
        open={Boolean(crop)}
        source={crop ? crop.source : ""}
        onCancel={closeCrop}
        onApply={applyCrop}
      />
    </section>
  );
}
