import { useRef, useState } from "react";
import Gauge from "./Gauge.jsx";
import TailorPanel from "./TailorPanel.jsx";
import { ResumeMatcher } from "../lib/matcher.js";
import { ResumeSemantic } from "../lib/semantic.js";
import { ResumeTailor } from "../lib/tailor.js";
import { resumeSections } from "../lib/resume.js";

const megabytes = (bytes) => (bytes / 1048576).toFixed(1);

function progressText(info) {
  if (!info) return "";
  if (info.phase === "library") return "Loading the AI library…";
  if (info.percent == null) return "Downloading the language model…";
  if (info.phase === "ready" || info.percent >= 99) return "Starting the model…";
  return `Downloading the language model… ${Math.round(info.percent)}% (${megabytes(info.loaded)} of ${megabytes(
    info.total
  )} MB)`;
}

function KeywordList({ id, items, emptyText, onAdd }) {
  return (
    <ul className="kw-list" id={id}>
      {items.map((keyword) =>
        keyword.found ? (
          <li className="kw kw--found" title="Appears in your resume" key={keyword.term}>
            {keyword.term}
          </li>
        ) : (
          <li key={keyword.term}>
            <button
              type="button"
              className="kw kw--missing"
              title={`Add “${keyword.term}” to your Skills`}
              aria-label={`Add ${keyword.term} to your Skills`}
              onClick={() => onAdd(keyword.term)}
            >
              {keyword.term}
            </button>
          </li>
        )
      )}
      {!items.length && <li className="kw-empty">{emptyText}</li>}
    </ul>
  );
}

export default function JobMatch({
  data,
  actions,
  settings,
  job,
  onJobChange,
  onAnalyze,
  onClear,
  matchError,
  match,
  analyzedJob,
  smart,
  onSmartChange,
  progress,
  smartNote,
  sem,
  semLoading,
  onAddKeyword,
  confirm,
  showToast,
  announce,
  onOpenSettings,
  resetToken,
}) {
  const picker = useRef(null);
  const [reading, setReading] = useState(false);
  const [notice, setNotice] = useState("");
  const [dragging, setDragging] = useState(false);

  const importPdf = async (file) => {
    if (!file || reading) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
      setNotice("Choose a PDF file.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setNotice("Choose a PDF smaller than 10 MB.");
      return;
    }
    setReading(true);
    setNotice("Reading PDF…");
    try {
      const { readJobPdf } = await import("../lib/jobPdf.js");
      const text = await readJobPdf(file);
      if (job.trim() && !(await confirm({
        title: "Replace job description?",
        message: "This will replace your current job description with the text from the PDF.",
        confirmLabel: "Replace",
      }))) {
        setNotice("");
        return;
      }
      onJobChange(text);
      setNotice("Imported " + file.name + ". Review the text before analyzing.");
    } catch (error) {
      setNotice(error.name === "PasswordException" ? "Choose an unlocked PDF or paste the text."
        : error instanceof RangeError ? error.message : "Couldn’t read this PDF. Try another file or paste the text.");
    } finally {
      setReading(false);
    }
  };

  const trimInfo = ResumeTailor.trimJob(job);
  const tips = match && match.ok ? ResumeMatcher.tips(resumeSections(data), analyzedJob || "", match) : [];
  const hasResults = Boolean(match && match.ok);
  const showLength = trimInfo.trimmed;

  return (
    <section id="job-match" className="container jobmatch" aria-labelledby="jm-title">
      <div className="card jm">
        <header className="jm__head">
          <h2 id="jm-title" className="card__title">
            Job Match
          </h2>
          <p className="muted">Compare your resume with a job posting to find matching skills and missing keywords.</p>
        </header>

        <div className={"pdf-drop" + (dragging ? " is-dragging" : "")}
          onDragOver={event => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={event => {
            event.preventDefault();
            setDragging(false);
            importPdf(event.dataTransfer.files[0]);
          }}>
          <input hidden type="file" accept=".pdf,application/pdf" ref={picker}
            onChange={event => { importPdf(event.target.files[0]); event.target.value = ""; }} />
          <button type="button" className="btn btn--sm" disabled={reading} onClick={() => picker.current.click()}>
            <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5" />
            </svg>
            Upload PDF
          </button>
          <span>Or drop a PDF here · Up to 10 MB and 50 pages<br />Text is extracted on this device.</span>
        </div>
        <p role="status" className="pdf-notice">{notice}</p>
        <div className="field">
          <label htmlFor="jm-input" className="field__label">
            Job description
          </label>
          <textarea
            id="jm-input"
            className="jm__input"
            rows={6}
            readOnly={reading}
            maxLength={30000}
            spellCheck="false"
            value={job}
            placeholder="Paste the full job posting here…"
            aria-describedby={matchError ? "jm-error" : undefined}
            aria-invalid={Boolean(matchError) || undefined}
            onChange={(event) => { setNotice(""); onJobChange(event.target.value); }}
            onKeyDown={(event) => {
              if (!reading && event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                onAnalyze();
              }
            }}
          />
          {matchError && (
            <p className="field__error" id="jm-error" role="alert">
              {matchError}
            </p>
          )}
          {showLength && (
            <p className="jm__length" aria-live="polite">
              This job description is very long ({trimInfo.words.toLocaleString()} words,{" "}
              {job.length.toLocaleString()} characters). AI tailoring uses only the first{" "}
              {ResumeTailor.MAX_JOB_WORDS.toLocaleString()} words. The keyword score still reads all of it.
            </p>
          )}
        </div>

        <div className="jm__actions">
          <button type="button" className="btn btn--sm" disabled={reading} onClick={onAnalyze}>
            Analyze
          </button>
          <button type="button" className="btn-outline" disabled={reading} onClick={() => { setNotice(""); onClear(); }}>
            Clear
          </button>
          <span className="jm-shortcut">Analyze with Ctrl or ⌘ + Enter</span>
        </div>

        <div className="jm__smart">
          <label className="check" htmlFor="jm-smart">
            <input
              type="checkbox"
              id="jm-smart"
              role="switch"
              checked={smart !== "off"}
              aria-describedby="jm-smart-desc"
              onChange={(event) => onSmartChange(event.target.checked)}
            />
            <span>Smart mode</span>
            <span className="badge">Beta</span>
          </label>
          <p className="field__hint" id="jm-smart-desc">
            Also compares meaning, not just words. Runs in your browser; one-time 25 MB download.
          </p>
          {smart === "loading" && progress && (
            <div className="progress">
              <div
                className="progress__track"
                role="progressbar"
                aria-label="Smart mode model download"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress.percent == null ? undefined : Math.round(progress.percent)}
                aria-valuetext={progressText(progress)}
              >
                <div className="progress__fill" style={{ width: `${progress.percent || 0}%` }} />
              </div>
              <p className="field__hint">{progressText(progress)}</p>
            </div>
          )}
          {smartNote && (
            <p className="jm__smart-note" role="status" data-state={smartNote.state}>
              {smartNote.message}
            </p>
          )}
        </div>

        {hasResults && (
          <div className="jm__results">
            <div className="jm__top">
              <div className="jm__gauges">
                <Gauge
                  value={match.score}
                  label="Keyword match score"
                  caption={
                    <>
                      <strong>Keyword match</strong>
                      <span>exact words (TF-IDF)</span>
                    </>
                  }
                />
                {(smart === "loading" || smart === "ready") && (
                  <Gauge
                    value={sem ? sem.score : 0}
                    loading={!sem}
                    label="Semantic match score"
                    caption={
                      <>
                        <strong>Semantic match</strong>
                        <span>meaning (AI embeddings)</span>
                      </>
                    }
                  />
                )}
              </div>
              <div className="jm__summary">
                <p className="jm__verdict" aria-live="polite">
                  {match.verdict}
                </p>
                <p className="jm__meta">
                  {match.matched.length} of {match.keywords.length} top keywords from the job description appear in
                  your resume.
                </p>
                {sem && smart === "ready" && (
                  <p className="jm__compare">{ResumeSemantic.explain(match.score, sem.score)}</p>
                )}
                <p className="jm__live muted">The scores update as you edit your resume.</p>
              </div>
            </div>

            <TailorPanel
              data={data}
              actions={actions}
              job={analyzedJob}
              kwScore={match.score}
              settings={settings}
              confirm={confirm}
              showToast={showToast}
              announce={announce}
              onOpenSettings={onOpenSettings}
              resetToken={resetToken}
            />

            {semLoading && (
              <div className="jm__sem" aria-hidden="true">
                <span className="skeleton" style={{ width: "45%", height: 14 }} />
                <div className="sem-skeleton">
                  <span className="skeleton" />
                  <span className="skeleton" />
                  <span className="skeleton" />
                </div>
              </div>
            )}

            {sem && smart === "ready" && (
              <div className="jm__sem">
                <h3 className="jm__h">Semantic match by resume section</h3>
                <ul className="sem-list">
                  {sem.sections.map((section) => (
                    <li className="sem-row" key={section.label}>
                      <div className="sem-row__head">
                        <span className="sem-row__label">{section.label}</span>
                        <span className="sem-row__score">{section.score}</span>
                      </div>
                      <div className="sem-bar" data-band={ResumeMatcher.bandFor(section.score)}>
                        <span style={{ width: `${section.score}%` }} />
                      </div>
                      <p className="sem-row__closest">Closest part of the job: “{section.closest}”</p>
                    </li>
                  ))}
                </ul>
                <p className="field__hint">
                  Compares meaning, so similar ideas score well even with different words.
                </p>
              </div>
            )}

            <div className="jm__keywords">
              <h3 className="jm__h">Top {match.keywords.length} keywords in the job description</h3>
              <div className="kw-group">
                <h4 className="kw-group__label">
                  <span className="kw-dot kw-dot--found" aria-hidden="true" />
                  Matched keywords <span>({match.matched.length})</span>
                </h4>
                <KeywordList
                  id="jm-found"
                  items={match.matched}
                  emptyText="None of the top keywords were found yet."
                  onAdd={onAddKeyword}
                />
              </div>
              <div className="kw-group">
                <h4 className="kw-group__label">
                  <span className="kw-dot kw-dot--missing" aria-hidden="true" />
                  Missing keywords <span>({match.missing.length})</span>
                </h4>
                <KeywordList
                  id="jm-missing"
                  items={match.missing}
                  emptyText="Nothing missing. Your resume covers every top keyword."
                  onAdd={onAddKeyword}
                />
                {match.missing.length > 0 && (
                  <p className="field__hint">
                    Click a missing keyword to add it to Skills. Only add what's true.
                  </p>
                )}
              </div>
            </div>

            <div className="jm__tips">
              <h3 className="jm__h">Tips to improve your match</h3>
              <ul className="tip-list">
                {tips.length ? (
                  tips.map((tip) => <li key={tip.text}>{tip.text}</li>)
                ) : (
                  <li className="tip--ok">
                    No obvious gaps. Re-read the posting for anything specific to this company.
                  </li>
                )}
              </ul>
            </div>
          </div>
        )}

        {!hasResults && (
          <div className="empty-state jm__empty">
            <svg className="icon empty-state__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 19V9M10 19V5M16 19v-7M22 19H2" />
            </svg>
            <h3 className="empty-state__title">No results yet</h3>
            <p>Upload a PDF or paste a job description, then press Analyze.</p>
          </div>
        )}
      </div>
    </section>
  );
}
