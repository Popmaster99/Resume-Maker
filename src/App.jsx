import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Builder from "./components/Builder.jsx";
import PreviewPanel from "./components/PreviewPanel.jsx";
import JobMatch from "./components/JobMatch.jsx";
import ConfirmDialog from "./components/ConfirmDialog.jsx";
import SettingsDialog from "./components/SettingsDialog.jsx";
import { ResumeMatcher } from "./lib/matcher.js";
import { ResumeSemantic } from "./lib/semantic.js";
import {
  HIGHLIGHT_KEY,
  JOB_DRAFT_KEY,
  MAX_ENTRIES,
  MAX_SKILLS,
  THEME_KEY,
  freshData,
  hasContent,
  loadSaved,
  newEntry,
  resumeForSemantic,
  resumeToText,
  saveData,
  store,
  storeAvailable,
} from "./lib/resume.js";

const SKILL_ACRONYMS = new Set([
  "sql", "aws", "gcp", "css", "html", "api", "apis", "ui", "ux", "seo", "crm", "erp", "kpi",
  "okr", "sdk", "qa", "ml", "ai", "etl", "cdn", "saas", "b2b", "b2c", "wcag", "rest",
]);

function skillLabel(term) {
  if (SKILL_ACRONYMS.has(term)) return term.toUpperCase();
  if (/^[a-z]+$/.test(term) || /^[a-z]+\.js$/.test(term)) return term.charAt(0).toUpperCase() + term.slice(1);
  return term;
}

function playWordmark(event) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const link = event.currentTarget;
  link.querySelectorAll(".logo__letter").forEach((letter, index) => {
    letter.getAnimations().forEach(animation => animation.cancel());
    letter.animate([
      { transform: "translateY(0)" },
      { transform: "translateY(-.28em) rotate(-9deg)", offset: .4 },
      { transform: "translateY(.06em) rotate(4deg)", offset: .75 },
      { transform: "translateY(0)" },
    ], { duration: 420, delay: index * 38, easing: "ease-in-out" });
  });
}

function Wordmark() {
  return (
    <a href="#builder" className="logo" aria-label="Resume Maker home" onClick={playWordmark}>
      <span className="logo__text" aria-hidden="true">
        {["Resume", "Maker"].map(word => (
          <span className="logo__word" key={word}>
            {[...word].map((letter, i) => <span className="logo__letter" key={i}>{letter}</span>)}
          </span>
        ))}
      </span>
    </a>
  );
}

export default function App() {
  const [initial] = useState(() => loadSaved());
  const [data, setData] = useState(() => initial || freshData());
  const [saveStatus, setSaveStatus] = useState(() =>
    initial ? { message: "Restored your last session", state: "ok" } : { message: "Auto-save is on", state: "ok" }
  );
  const [view, setView] = useState("edit");
  const [theme, setTheme] = useState(() => document.documentElement.getAttribute("data-theme") || "light");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [announcer, setAnnouncer] = useState("");
  const [confirmState, setConfirmState] = useState(null);
  const [activeSection, setActiveSection] = useState("builder");
  const [resetToken, setResetToken] = useState(0);

  const [job, setJob] = useState(() => (store.get(JOB_DRAFT_KEY) || "").slice(0, 30000));
  const [analyzedJob, setAnalyzedJob] = useState(null);
  const [matchError, setMatchError] = useState("");
  const [highlightOn, setHighlightOn] = useState(() => store.get(HIGHLIGHT_KEY) !== "off");

  const [smart, setSmart] = useState("off");
  const [progress, setProgress] = useState(null);
  const [smartNote, setSmartNote] = useState(null);
  const [sem, setSem] = useState(null);
  const [semLoading, setSemLoading] = useState(false);
  const embedRef = useRef(null);
  const cacheRef = useRef(null);
  const smartToken = useRef(0);

  const toastTimer = useRef(0);
  const announceTimer = useRef(0);
  const dataRef = useRef(data);
  dataRef.current = data;

  const showToast = useCallback((message) => {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3600);
  }, []);

  const announce = useCallback((message) => {
    setAnnouncer("");
    clearTimeout(announceTimer.current);
    announceTimer.current = setTimeout(() => setAnnouncer(message), 60);
  }, []);

  const confirm = useCallback(
    (options) => new Promise((resolve) => setConfirmState({ ...options, resolve })),
    []
  );

  const resolveConfirm = (value) => {
    const current = confirmState;
    setConfirmState(null);
    current?.resolve(value);
  };

  /* ---------- data actions ---------- */

  const actions = useMemo(
    () => ({
      setPersonal: (key, value) =>
        setData((current) => ({ ...current, personal: { ...current.personal, [key]: value } })),
      setSummary: (value) => setData((current) => ({ ...current, summary: value })),
      setEntryField: (section, id, field, value) =>
        setData((current) => ({
          ...current,
          [section]: current[section].map((entry) => (entry.id === id ? { ...entry, [field]: value } : entry)),
        })),
      addEntry: (section) => {
        if (dataRef.current[section].length >= MAX_ENTRIES) {
          showToast(`You can add up to ${MAX_ENTRIES} entries here.`);
          return;
        }
        setData((current) => ({ ...current, [section]: [...current[section], newEntry(section)] }));
      },
      removeEntry: (section, id) =>
        setData((current) => ({ ...current, [section]: current[section].filter((entry) => entry.id !== id) })),
      addSkill: (raw) => {
        const skill = String(raw).trim().replace(/\s+/g, " ");
        if (!skill) return;
        const current = dataRef.current;
        if (current.skills.some((existing) => existing.toLowerCase() === skill.toLowerCase())) return;
        if (current.skills.length >= MAX_SKILLS) {
          showToast(`You can add up to ${MAX_SKILLS} skills.`);
          return;
        }
        setData((latest) => ({ ...latest, skills: [...latest.skills, skill] }));
      },
      removeSkill: (index) =>
        setData((current) => ({ ...current, skills: current.skills.filter((_, i) => i !== index) })),
      replaceSummary: (value) => setData((current) => ({ ...current, summary: value })),
      replaceSkills: (skills) => setData((current) => ({ ...current, skills: [...skills] })),
      replaceBullets: (id, value) =>
        setData((current) => ({
          ...current,
          experience: current.experience.map((entry) => (entry.id === id ? { ...entry, bullets: value } : entry)),
        })),
      setTemplate: (template) =>
        setData((current) => ({ ...current, settings: { ...current.settings, template } })),
      setAccent: (accent) =>
        setData((current) =>
          /^#[0-9a-f]{6}$/i.test(accent)
            ? { ...current, settings: { ...current.settings, accent: accent.toLowerCase() } }
            : current
        ),
    }),
    [showToast]
  );

  /* ---------- persistence ---------- */

  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      if (!storeAvailable()) setSaveStatus({ message: "Auto-save unavailable", state: "error" });
      return undefined;
    }
    setSaveStatus({ message: "Saving…", state: "pending" });
    const timer = setTimeout(() => {
      const ok = saveData(data);
      setSaveStatus(
        ok ? { message: "All changes saved", state: "ok" } : { message: "Auto-save unavailable", state: "error" }
      );
    }, 250);
    return () => clearTimeout(timer);
  }, [data]);

  useEffect(() => {
    const flush = () => saveData(dataRef.current);
    window.addEventListener("pagehide", flush);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => store.set(JOB_DRAFT_KEY, job), 400);
    return () => clearTimeout(timer);
  }, [job]);

  /* ---------- theme ---------- */

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = theme === "dark" ? "#28141f" : "#fff7fa";
    store.set(THEME_KEY, theme);
  }, [theme]);

  /* ---------- nav highlight ---------- */

  useEffect(() => {
    if (!("IntersectionObserver" in window)) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActiveSection(entry.target.id);
        });
      },
      { rootMargin: "-40% 0px -55% 0px" }
    );
    ["builder", "job-match"].forEach((id) => {
      const node = document.getElementById(id);
      if (node) observer.observe(node);
    });
    return () => observer.disconnect();
  }, []);

  /* ---------- job match ---------- */

  const match = useMemo(
    () => (analyzedJob ? ResumeMatcher.analyze(resumeToText(data), analyzedJob) : null),
    [data, analyzedJob]
  );

  const stems = useMemo(() => {
    if (!match || !match.ok || !match.matched.length) return null;
    const map = Object.create(null);
    match.matched.forEach((keyword) => {
      if (keyword.stem) map[keyword.stem] = true;
    });
    return Object.keys(map).length ? map : null;
  }, [match]);

  const jobError = matchError || (match && !match.ok ? match.error.message : "");

  const analyze = () => {
    if (!job.trim()) {
      setAnalyzedJob(null);
      setMatchError("Upload a PDF or paste a job description first.");
      return;
    }
    setMatchError("");
    setAnalyzedJob(job);
    if (match && match.ok) announce(`Match score ${match.score} out of 100. ${match.verdict}`);
  };

  const changeJob = (value) => {
    setJob(value);
    setAnalyzedJob(null);
    setSem(null);
    setMatchError("");
  };

  const clearJob = () => {
    setJob("");
    setAnalyzedJob(null);
    setMatchError("");
    setSem(null);
    store.remove(JOB_DRAFT_KEY);
  };

  const toggleHighlight = (value) => {
    setHighlightOn(value);
    store.set(HIGHLIGHT_KEY, value ? "on" : "off");
  };

  const addKeyword = async (term) => {
    const skill = skillLabel(term);
    if (data.skills.some((existing) => existing.toLowerCase() === skill.toLowerCase())) {
      showToast(`“${skill}” is already in your Skills.`);
      return;
    }
    if (data.skills.length >= MAX_SKILLS) {
      showToast(`You can add up to ${MAX_SKILLS} skills.`);
      return;
    }
    const ok = await confirm({
      title: "Add to Skills?",
      message: `Add “${skill}” to the Skills section of your resume? Only add it if it truly describes your experience.`,
      confirmLabel: "Add skill",
    });
    if (!ok) return;
    actions.addSkill(skill);
    showToast(`Added “${skill}” to Skills`);
  };

  /* ---------- smart mode ---------- */

  const toggleSmart = async (on) => {
    if (!on) {
      smartToken.current += 1;
      setSmart("off");
      setProgress(null);
      setSem(null);
      setSmartNote(null);
      return;
    }
    setSmartNote(null);
    if (embedRef.current) {
      setSmart("ready");
      return;
    }
    const token = ++smartToken.current;
    setSmart("loading");
    setProgress({ phase: "library", percent: null });
    try {
      const embed = await ResumeSemantic.load({ onProgress: setProgress });
      if (token !== smartToken.current) return;
      embedRef.current = embed;
      cacheRef.current = cacheRef.current || ResumeSemantic.createCache();
      setSmart("ready");
      setProgress(null);
      setSmartNote({
        message: analyzedJob ? "Smart mode is on." : "Smart mode is on. Click Analyze to compare both scores.",
      });
    } catch (error) {
      if (token !== smartToken.current) return;
      console.warn("Smart mode unavailable:", error);
      let reason = (error && error.message) || "unknown error";
      if (/dynamically imported module|CDN|NetworkError|Load failed|^Failed to fetch$/i.test(reason)) {
        reason = "couldn't download the AI library, so check your internet connection";
      }
      setSmart("off");
      setProgress(null);
      setSem(null);
      setSmartNote({
        message: `Smart mode couldn't start (${reason}). Showing the keyword match only.`,
        state: "error",
      });
    }
  };

  useEffect(() => {
    if (smart !== "ready" || !embedRef.current || !analyzedJob) return undefined;
    let cancelled = false;
    setSemLoading(true);
    ResumeSemantic.analyze(embedRef.current, resumeForSemantic(data), analyzedJob, cacheRef.current)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setSem(null);
          setSmartNote({ message: result.error.message, state: "error" });
        } else {
          setSem(result);
          setSmartNote(null);
        }
      })
      .catch((error) => {
        if (cancelled) return;
        setSem(null);
        setSmartNote({ message: error.message || "Smart mode failed.", state: "error" });
      })
      .finally(() => {
        if (!cancelled) setSemLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [smart, analyzedJob, data]);

  /* ---------- reset / tabs ---------- */

  const reset = async () => {
    if (hasContent(data)) {
      const ok = await confirm({
        title: "Reset your resume?",
        message: "This clears everything you've entered. Your template and accent color stay as they are.",
        confirmLabel: "Reset",
        danger: true,
      });
      if (!ok) return;
    }
    setData((current) => ({ ...freshData(), settings: current.settings }));
    setSem(null);
    setResetToken((token) => token + 1);
    showToast("Resume reset");
  };

  const TABS = [
    { id: "edit", label: "Edit", panel: "panel-edit" },
    { id: "preview", label: "Preview & PDF", panel: "panel-preview" },
  ];

  const selectTab = (next) => {
    setView(next);
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  const onTabKeyDown = (event, index) => {
    const last = TABS.length - 1;
    const target = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    selectTab(TABS[target].id);
    document.getElementById(`tab-${TABS[target].id}`)?.focus();
  };

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="navbar">
        <div className="navbar__inner container">
          <Wordmark />
          <nav className="navbar__links" aria-label="Primary">
            <a
              href="#builder"
              className={"nav-link" + (activeSection === "builder" ? " is-active" : "")}
              aria-current={activeSection === "builder" ? "location" : undefined}
            >
              Builder
            </a>
            <a
              href="#job-match"
              className={"nav-link" + (activeSection === "job-match" ? " is-active" : "")}
              aria-current={activeSection === "job-match" ? "location" : undefined}
            >
              Job Match
            </a>
          </nav>
          <div className="navbar__actions">
            <button
              className="icon-btn"
              type="button"
              aria-label="AI settings"
              aria-haspopup="dialog"
              title="AI settings"
              onClick={() => setSettingsOpen(true)}
            >
              <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
              </svg>
            </button>
            <button
              className="icon-btn"
              type="button"
              aria-label="Dark mode"
              aria-pressed={theme === "dark"}
              title="Toggle dark / light mode"
              onClick={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}
            >
              <svg className="icon icon--moon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
              </svg>
              <svg className="icon icon--sun" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      <main id="main">
        <h1 className="sr-only">Resume Maker</h1>

        <section id="builder" className="container" aria-labelledby="builder-title">
          <div className="hero">
            <h2 id="builder-title" className="hero__title">
              Resume <span>builder</span>
            </h2>
            <p className="hero__punchline">Edit your details, choose a template and download your PDF.</p>
          </div>

          <div className="tabs" role="tablist" aria-label="Builder view">
            {TABS.map((tab, index) => (
              <button
                key={tab.id}
                className={"tabs__btn" + (view === tab.id ? " is-active" : "")}
                role="tab"
                id={`tab-${tab.id}`}
                aria-selected={view === tab.id}
                tabIndex={view === tab.id ? 0 : -1}
                aria-controls={tab.panel}
                type="button"
                onClick={() => selectTab(tab.id)}
                onKeyDown={(event) => onTabKeyDown(event, index)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="workspace" data-view={view}>
            <Builder key={resetToken} data={data} actions={actions} saveStatus={saveStatus} onReset={reset} />
            <PreviewPanel
              data={data}
              settings={data.settings}
              stems={stems}
              highlightOn={highlightOn}
              onToggleHighlight={toggleHighlight}
              onTemplate={actions.setTemplate}
              onAccent={actions.setAccent}
              showToast={showToast}
            />
          </div>
        </section>

        <JobMatch
          data={data}
          actions={actions}
          settings={data.settings}
          job={job}
          onJobChange={changeJob}
          onAnalyze={analyze}
          onClear={clearJob}
          matchError={jobError}
          match={match}
          analyzedJob={analyzedJob}
          smart={smart}
          onSmartChange={toggleSmart}
          progress={progress}
          smartNote={smartNote}
          sem={sem}
          semLoading={semLoading}
          onAddKeyword={addKeyword}
          confirm={confirm}
          showToast={showToast}
          announce={announce}
          onOpenSettings={() => setSettingsOpen(true)}
          resetToken={resetToken}
        />
      </main>

      <footer className="footer container">
        <p>© {new Date().getFullYear()} Resume Maker</p>
        <p>Your resume stays in your browser unless you use AI.</p>
        <p>
          <a href="#main">Back to top</a>
        </p>
      </footer>

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSaved={(message) => {
          setSettingsOpen(false);
          showToast(message);
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ""}
        message={confirmState?.message || ""}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        onResolve={resolveConfirm}
      />

      <div className={"toast" + (toast ? " is-visible" : "")} role="status" aria-live="polite">
        {toast}
      </div>

      <div className="announcer" role="status" aria-live="polite" aria-atomic="true">
        {announcer}
      </div>
    </>
  );
}
