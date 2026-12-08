import { useEffect, useMemo, useRef, useState } from "react";
import { tailorResume, ResumeTailor } from "../lib/tailor.js";
import { buildPages, fitPreview, loadPdfLib } from "../lib/preview.js";
import { downloadResumePdf } from "../lib/resumeFile.js";
import { store } from "../lib/resume.js";
import { diffText, sameText } from "../lib/diff.js";

const AI_NOTICE_KEY = "resumeiq:ai-notice";
const AI_NOTICE =
  "AI can make mistakes. Review every line before sending your resume, and never claim skills you don't have.";
const COOLDOWN_KEY = "resumeiq:ai-cooldown";
const COOLDOWN = { success: 10000, rateLimit: 60000, other: 5000 };
const KEY_ERRORS = ["missing_key", "invalid_key"];
const ERROR_TITLES = {
  missing_key: "AI key needed",
  invalid_key: "That key didn't work",
  rate_limit: "Rate limit reached",
  network: "Can't reach the AI service",
  bad_json: "The AI's answer was unreadable",
  provider: "The AI service had a problem",
};

function TailoredPreview({ data, settings }) {
  const areaRef = useRef(null);
  const pagesRef = useRef(null);
  const [count, setCount] = useState(0);

  useEffect(() => {
    const pages = buildPages(data, settings);
    pages.forEach((page, index) =>
      page.setAttribute("aria-label", `Tailored resume, page ${index + 1} of ${pages.length}`)
    );
    pagesRef.current.replaceChildren(...pages);
    setCount(pages.length);
    fitPreview(areaRef.current);
  }, [data, settings]);

  useEffect(() => {
    const area = areaRef.current;
    if (!area) return undefined;
    const fit = () => fitPreview(area);
    if ("ResizeObserver" in window) {
      const observer = new ResizeObserver(fit);
      observer.observe(area);
      if (pagesRef.current) observer.observe(pagesRef.current);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  return (
    <>
      <div className="page-area page-area--flow" role="region" aria-label="Tailored resume preview" ref={areaRef}>
        <div className="page-wrap">
          <div className="pages" ref={pagesRef} />
        </div>
      </div>
      <p className="page-hint">A4 · {count} {count === 1 ? "page" : "pages"}</p>
    </>
  );
}

function SkillChips({ list, original }) {
  return (
    <ul className="tcmp__chips">
      {list.map((skill, index) => (
        <li key={skill + index} className={original && original[index] !== skill ? "is-moved" : ""}>
          {skill}
        </li>
      ))}
    </ul>
  );
}

function DiffColumn({ lines, tag }) {
  return (
    <ul className="tcmp__list">
      {lines.map((words, index) => (
        <li key={index}>
          {words.map((word, i) => (
            <span key={i}>
              {i > 0 && " "}
              {word.changed ? <span className={tag === "ins" ? "diff-ins" : "diff-del"}>{word.text}</span> : word.text}
            </span>
          ))}
        </li>
      ))}
    </ul>
  );
}

function Comparison({ section, decision, onDecide }) {
  const diff = section.changed && section.kind !== "skills" ? diffText(section.original, section.tailored) : null;
  const state = section.changed ? decision || "pending" : "same";

  return (
    <article className={"tcmp" + (section.changed ? "" : " tcmp--same")} data-state={state}>
      <div className="tcmp__head">
        <h4 className="tcmp__title">{section.title}</h4>
        <span className="tcmp__state">
          {decision === "accepted" ? "✓ Accepted" : decision === "kept" ? "Keeping original" : ""}
        </span>
      </div>

      {!section.changed ? (
        <p className="tcmp__same">No changes suggested.</p>
      ) : (
        <>
          <div className="tcmp__cols">
            <div className="tcmp__col" role="group" aria-label={`Original ${section.title}`}>
              <p className="tcmp__label">Original</p>
              {section.kind === "skills" ? (
                <SkillChips list={section.original} />
              ) : (
                <DiffColumn lines={diff.left} tag="del" />
              )}
            </div>
            <div className="tcmp__col tcmp__col--new" role="group" aria-label={`Tailored ${section.title}`}>
              <p className="tcmp__label">Tailored</p>
              {section.kind === "skills" ? (
                <SkillChips list={section.tailored} original={section.original} />
              ) : (
                <DiffColumn lines={diff.right} tag="ins" />
              )}
            </div>
          </div>
          <div className="tcmp__actions">
            <button
              type="button"
              className="btn btn--sm"
              aria-pressed={decision === "accepted"}
              aria-label={`Accept tailored ${section.title}`}
              onClick={() => onDecide(section.key, "accept")}
            >
              Accept
            </button>
            <button
              type="button"
              className="btn-outline"
              aria-pressed={decision === "kept"}
              aria-label={`Keep original ${section.title}`}
              onClick={() => onDecide(section.key, "keep")}
            >
              Keep original
            </button>
          </div>
        </>
      )}
    </article>
  );
}

export default function TailorPanel({
  data,
  actions,
  job,
  kwScore,
  settings,
  confirm,
  showToast,
  announce,
  onOpenSettings,
  resetToken,
}) {
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState(null);
  const [base, setBase] = useState(null);
  const [tailored, setTailored] = useState(null);
  const [decisions, setDecisions] = useState({});
  const [before, setBefore] = useState(null);
  const [changes, setChanges] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [trimNote, setTrimNote] = useState("");
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const busy = status === "busy";
  const asking = useRef(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    setCooldownUntil(Number(store.get(COOLDOWN_KEY)) || 0);
  }, []);

  // A new job description or a reset invalidates previous suggestions.
  useEffect(() => {
    setStatus("idle");
    setError(null);
    setBase(null);
    setTailored(null);
    setDecisions({});
    setChanges([]);
    setWarnings([]);
    setTrimNote("");
  }, [job, resetToken]);

  const sections = useMemo(() => {
    if (!base || !tailored) return [];
    const list = [
      { key: "summary", title: "Summary", kind: "text", original: base.summary, tailored: tailored.summary || "" },
      { key: "skills", title: "Skills", kind: "skills", original: base.skills, tailored: tailored.skills || [] },
    ];
    base.experience.forEach((entry) => {
      const match = (tailored.experience || []).find((e) => e.id === entry.id) || entry;
      const name =
        [entry.role, entry.company]
          .map((t) => t.trim())
          .filter(Boolean)
          .join(" · ") || "Experience";
      list.push({
        key: "exp-" + entry.id,
        title: name,
        kind: "bullets",
        id: entry.id,
        original: entry.bullets,
        tailored: match.bullets || "",
      });
    });
    list.forEach((section) => {
      section.changed =
        section.kind === "skills"
          ? section.original.join("\n") !== section.tailored.join("\n")
          : !sameText(section.original, section.tailored);
    });
    return list;
  }, [base, tailored]);

  const cooling = Math.max(0, Math.ceil((cooldownUntil - now) / 1000));
  const locked = busy || cooling > 0;
  const pending = sections.filter((s) => s.changed && decisions[s.key] !== "accepted").length;
  const beforeScore = before ?? kwScore;
  const delta = kwScore - beforeScore;

  const startCooldown = (ms) => {
    if (!ms) return;
    const until = Date.now() + ms;
    store.set(COOLDOWN_KEY, String(until));
    setCooldownUntil(until);
    setNow(Date.now());
  };

  const confirmNotice = async () => {
    if (store.get(AI_NOTICE_KEY) === "1") return true;
    const ok = await confirm({ title: "Before you use AI", message: AI_NOTICE, confirmLabel: "I understand" });
    if (ok) store.set(AI_NOTICE_KEY, "1");
    return ok;
  };

  const applySection = (section, value) => {
    if (section.kind === "text") actions.replaceSummary(value);
    else if (section.kind === "skills") actions.replaceSkills(value);
    else actions.replaceBullets(section.id, value);
  };

  const run = async () => {
    if (!job || asking.current || busy) return;
    if (cooling > 0) {
      showToast(`Please wait ${cooling} ${cooling === 1 ? "second" : "seconds"} before asking the AI again.`);
      return;
    }
    asking.current = true;
    let accepted;
    try {
      accepted = await confirmNotice();
    } finally {
      asking.current = false;
    }
    if (!accepted) return;

    const snapshot = data;
    setStatus("busy");
    setError(null);
    announce("Tailoring your resume...");

    let result;
    try {
      result = await tailorResume(snapshot, job);
    } catch (caught) {
      setStatus("error");
      setError(caught);
      startCooldown(
        caught && caught.code === "rate_limit"
          ? COOLDOWN.rateLimit
          : caught && KEY_ERRORS.includes(caught.code)
            ? 0
            : COOLDOWN.other
      );
      return;
    }

    setBase(snapshot);
    setTailored(result.resume);
    setDecisions({});
    setChanges(result.changes);
    setWarnings(result.warnings);
    setTrimNote(
      result.jobTrimmed
        ? `Your job description has ${result.jobWords.toLocaleString()} words, so only the first ${ResumeTailor.MAX_JOB_WORDS.toLocaleString()} were used for tailoring.`
        : ""
    );
    setBefore(kwScore);
    setStatus("done");
    startCooldown(COOLDOWN.success);
    announce(
      `Your tailored resume is ready to review. ${result.changes.length ? result.changes.length + " changes" : "No changes"} suggested.`
    );
  };

  const decide = (key, act) => {
    const section = sections.find((s) => s.key === key);
    if (!section) return;
    const previous = decisions[key];
    if ((act === "accept" ? "accepted" : "kept") === previous) return;

    if (act === "accept") {
      applySection(section, section.tailored);
      setDecisions((current) => ({ ...current, [key]: "accepted" }));
      announce(`Accepted the tailored ${section.title}.`);
    } else {
      if (previous === "accepted") applySection(section, section.original);
      setDecisions((current) => ({ ...current, [key]: "kept" }));
      announce(`Keeping your original ${section.title}.`);
    }
  };

  const acceptAll = () => {
    let applied = 0;
    const next = { ...decisions };
    sections.forEach((section) => {
      if (!section.changed || decisions[section.key] === "accepted") return;
      applySection(section, section.tailored);
      next[section.key] = "accepted";
      applied++;
    });
    setDecisions(next);
    announce(applied ? `Accepted ${applied} tailored ${applied === 1 ? "section" : "sections"}.` : "Nothing to accept.");
  };

  const regenerate = async () => {
    if (busy || cooling > 0) return;
    const accepted = sections.filter((s) => s.changed && decisions[s.key] === "accepted");
    if (accepted.length) {
      const ok = await confirm({
        title: "Regenerate suggestions?",
        message: `This puts back your original text for the ${accepted.length} ${
          accepted.length === 1 ? "section" : "sections"
        } you accepted, then asks the AI for a new version.`,
        confirmLabel: "Regenerate",
      });
      if (!ok) return;
      accepted.forEach((section) => applySection(section, section.original));
      setDecisions({});
    }
    run();
  };

  const download = async (kind) => {
    const target = kind === "tailored" ? tailored : base;
    if (!target) return;
    try {
      await loadPdfLib();
      const { name, lossy } = await downloadResumePdf(target, settings, kind);
      showToast(
        lossy
          ? `Downloaded ${name}. Characters the standard PDF fonts can't draw were replaced with "?".`
          : `Downloaded ${name}`
      );
    } catch (caught) {
      console.error(caught);
      showToast(
        /load/i.test(caught.message || "")
          ? "The PDF library couldn't load. Check your connection and try again."
          : "Couldn't create the PDF. Please try again."
      );
    }
  };

  const isKeyError = Boolean(error && KEY_ERRORS.includes(error.code));
  const showOutput = status === "done" && sections.length > 0;

  return (
    <section className="tailor" aria-labelledby="tailor-title">
      <div className="tailor__cta">
        <div className="tailor__intro">
          <h3 className="jm__h" id="tailor-title">
            Tailor your resume to this job
          </h3>
          <p className="field__hint">
            AI rewrites your summary, skills and bullets. It adds no new facts, and nothing changes until you accept.
          </p>
        </div>
        {!(showOutput && !busy) && (
          <button
            type="button"
            className="btn btn--tailor"
            onClick={run}
            aria-disabled={locked}
            aria-busy={busy || undefined}
            disabled={busy}
            title={cooling ? "Free AI plans limit how often you can ask, so there is a short pause between runs." : undefined}
          >
            <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
            </svg>
            <span className="btn__label">
              {busy ? "Tailoring your resume..." : cooling ? `Wait ${cooling}s` : "Tailor my resume with AI"}
            </span>
          </button>
        )}
      </div>

      {status === "error" && error && (
        <div className="tailor__error">
          <svg className="icon tailor__error-icon" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7.5v5M12 16h.01" />
          </svg>
          <div className="tailor__error-body">
            <p className="tailor__error-title">{ERROR_TITLES[error.code] || "Couldn't tailor your resume"}</p>
            <p className="tailor__error-text" role="alert">
              {error.message || "Something went wrong. Please try again."}
            </p>
          </div>
          <div className="tailor__error-actions">
            {isKeyError ? (
              <button type="button" className="btn-outline" onClick={onOpenSettings}>
                Open settings
              </button>
            ) : (
              <button type="button" className="btn-outline" onClick={run} disabled={busy || cooling > 0}>
                <span className="btn__label">{cooling ? `Wait ${cooling}s` : "Try again"}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {busy && (
        <div className="tailor__loading" aria-hidden="true">
          <span className="skeleton" style={{ width: "40%", height: 14 }} />
          <div className="tcmp__cols">
            <span className="skeleton" style={{ height: 96 }} />
            <span className="skeleton" style={{ height: 96 }} />
          </div>
          <div className="tcmp__cols">
            <span className="skeleton" style={{ height: 120 }} />
            <span className="skeleton" style={{ height: 120 }} />
          </div>
        </div>
      )}

      {showOutput && (
        <div className="tailor__out">
          <p className="tailor__review">AI can make mistakes. Check every line before you send your resume.</p>
          {trimNote && <p className="jm__length">{trimNote}</p>}
          <div className="tailor__head">
            <h4 className="tailor__title" tabIndex={-1}>
              What changed
            </h4>
            <ul className="tailor__changes">
              {changes.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
            {warnings.length > 0 && (
              <details className="tailor__warnings">
                <summary>Some suggestions were not used</summary>
                <ul>
                  {warnings.map((text) => (
                    <li key={text}>{text}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>

          {before !== null && (
            <div className="tailor-score" data-trend={delta > 0 ? "up" : delta < 0 ? "down" : "same"}>
              <p className="sr-only" role="status">
                {`Match score ${delta === 0 ? "stayed at " + kwScore : "went from " + beforeScore + " to " + kwScore}.`}
              </p>
              <div className="tailor-score__visual" aria-hidden="true">
                <span className="tailor-score__label">Match score</span>
                <span className="tailor-score__num">{beforeScore}</span>
                <span className="tailor-score__arrow">&rarr;</span>
                <span className="tailor-score__num tailor-score__num--after">{kwScore}</span>
                <span className="tailor-score__delta">
                  {delta > 0 ? "+" + delta : delta < 0 ? "\u2212" + Math.abs(delta) : "no change"}
                </span>
              </div>
            </div>
          )}

          <div className="tailor__bar">
            <button type="button" className="btn btn--sm" onClick={acceptAll} disabled={pending === 0}>
              Accept all
            </button>
            <button type="button" className="btn-outline tailor-regen" onClick={regenerate} disabled={busy || cooling > 0}>
              <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
              </svg>
              <span className="btn__label">{cooling ? `Wait ${cooling}s` : "Regenerate"}</span>
            </button>
            <span className="field__hint">Only sections you accept change. You can switch back anytime.</span>
          </div>

          <div className="tailor__sections">
            {sections.map((section) => (
              <Comparison
                key={section.key}
                section={section}
                decision={decisions[section.key]}
                onDecide={decide}
              />
            ))}
          </div>

          <section className="tailored" aria-labelledby="tailored-title">
            <h4 className="tailored__title" id="tailored-title">
              Tailored Resume
            </h4>
            <p className="field__hint">The AI's version, in the same template and colour as the builder.</p>
            <TailoredPreview data={tailored} settings={settings} />
            <div className="tailored__downloads">
              <button type="button" className="btn btn--download" onClick={() => download("tailored")}>
                <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14" />
                </svg>
                <span className="btn__label">Download Tailored PDF</span>
              </button>
              <button type="button" className="btn-outline" onClick={() => download("original")}>
                Download Original PDF
              </button>
            </div>
            <p className="field__hint tailored__note">
              These PDFs contain real, selectable text in standard fonts, with no images of text, so applicant
              tracking systems can read them. Jobs are never split across pages, and keyword highlighting is never
              included.
            </p>
          </section>
        </div>
      )}
    </section>
  );
}
