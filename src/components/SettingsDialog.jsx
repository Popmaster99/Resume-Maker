import { useEffect, useRef, useState } from "react";
import { LLM } from "../lib/llm.js";

export default function SettingsDialog({ open, onClose, onSaved }) {
  const dialogRef = useRef(null);
  const [draft, setDraft] = useState(() => LLM.getConfig());
  const [showKey, setShowKey] = useState(false);
  const [status, setStatus] = useState({ message: "", state: "" });
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    setDraft(LLM.getConfig());
    setShowKey(false);
    setStatus({ message: "", state: "" });
    setTesting(false);
  }, [open]);

  const provider = LLM.providers.find((p) => p.id === draft.provider) || LLM.providers[0];
  const key = draft.keys[draft.provider] || "";

  const setProvider = (id) => {
    setDraft((current) => {
      const keys = { ...current.keys, [current.provider]: key.trim() };
      return { provider: id, keys };
    });
    setStatus({ message: "", state: "" });
  };

  const setKey = (value) => {
    setDraft((current) => ({ ...current, keys: { ...current.keys, [current.provider]: value } }));
  };

  const test = async () => {
    if (testing) return;
    setTesting(true);
    setStatus({ message: `Testing the connection to ${provider.label}…`, state: "pending" });
    try {
      await LLM.testConnection(draft.provider, key);
      setStatus({ message: `Connected. ${provider.label} answered correctly. Press Save to keep this key.`, state: "ok" });
    } catch (error) {
      setStatus({ message: error.message || "Something went wrong. Please try again.", state: "error" });
    } finally {
      setTesting(false);
    }
  };

  const save = () => {
    const next = { provider: draft.provider, keys: { ...draft.keys, [draft.provider]: key.trim() } };
    if (LLM.saveConfig(next)) {
      onSaved(next.keys[next.provider] ? "Settings saved" : "Settings saved (no key yet)");
    } else {
      setStatus({
        message:
          "Your browser is blocking storage, so the key couldn't be saved. Allow site data for this page and try again.",
        state: "error",
      });
    }
  };

  if (!open) return null;

  return (
    <dialog
      className="dialog dialog--settings"
      ref={dialogRef}
      aria-labelledby="settings-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <form
        method="dialog"
        id="settings-form"
        noValidate
        onSubmit={(event) => event.preventDefault()}
      >
        <h2 id="settings-title">AI settings</h2>
        <p>Pick a provider and paste a free API key to turn on the AI features.</p>

        <fieldset className="settings__group">
          <legend className="toolbar__label">Provider</legend>
          <div className="segmented" role="radiogroup" aria-label="AI provider">
            {LLM.providers.map((option) => (
              <label key={option.id}>
                <input
                  type="radio"
                  name="llm-provider"
                  value={option.id}
                  checked={draft.provider === option.id}
                  onChange={() => setProvider(option.id)}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="field">
          <label>
            <span>API key</span>
            <input
              type={showKey ? "text" : "password"}
              value={key}
              onChange={(event) => setKey(event.target.value)}
              autoComplete="off"
              spellCheck="false"
              autoCapitalize="off"
              aria-describedby="llm-links llm-note"
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  test();
                }
              }}
            />
          </label>
          <label className="check settings__show">
            <input type="checkbox" checked={showKey} onChange={(event) => setShowKey(event.target.checked)} />
            <span>Show key</span>
          </label>
        </div>

        <p className="field__hint" id="llm-links">
          Get a free key:{" "}
          <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">
            Google AI Studio (Gemini)
          </a>{" "}
          ·{" "}
          <a href="https://console.groq.com/keys" target="_blank" rel="noopener noreferrer">
            Groq Console
          </a>
        </p>
        <p className="settings__note" id="llm-note">
          Your key stays in this browser and is only sent to the provider you chose.
        </p>

        {status.message && (
          <p className="settings__status" role="status" aria-live="polite" data-state={status.state || undefined}>
            {status.message}
          </p>
        )}

        <div className="dialog__actions settings__actions">
          <button type="button" className="btn-outline" onClick={test} disabled={testing} aria-busy={testing || undefined}>
            Test connection
          </button>
          <button type="button" className="btn-outline" onClick={onClose}>
            Close
          </button>
          <button type="button" className="btn btn--sm" onClick={save}>
            Save
          </button>
        </div>
      </form>
    </dialog>
  );
}
