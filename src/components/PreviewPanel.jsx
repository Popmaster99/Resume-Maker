import { useEffect, useRef, useState } from "react";
import { ACCENT_PRESETS, TEMPLATES, hasContent } from "../lib/resume.js";
import { applyHighlights, buildPages, downloadPdf, fitPreview } from "../lib/preview.js";

const TEMPLATE_LABELS = {
  classic: "Classic",
  modern: "Modern",
  minimal: "Minimal",
  elegant: "Elegant",
  sidebar: "Sidebar",
};

export default function PreviewPanel({
  data,
  settings,
  stems,
  highlightOn,
  onToggleHighlight,
  onTemplate,
  onAccent,
  showToast,
}) {
  const areaRef = useRef(null);
  const pagesRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [pageCount, setPageCount] = useState(0);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [fontRevision, setFontRevision] = useState(0);
  const empty = !hasContent(data);

  useEffect(() => {
    const remeasure = () => setFontRevision(value => value + 1);
    document.fonts.addEventListener("loadingdone", remeasure);
    return () => document.fonts.removeEventListener("loadingdone", remeasure);
  }, []);

  useEffect(() => {
    const pagesEl = pagesRef.current;
    if (!pagesEl) return;
    const pages = buildPages(data, settings);
    pages.forEach((page, index) => page.setAttribute("aria-label", `Page ${index + 1} of ${pages.length}`));
    pagesEl.replaceChildren(...pages);
    setPageCount(pages.length);
    setReady(true);
    applyHighlights(pagesEl, !empty && highlightOn ? stems : null);
    fitPreview(areaRef.current);
    if (empty) areaRef.current.scrollTop = 0;
  }, [data, settings, stems, highlightOn, empty, fontRevision]);

  useEffect(() => {
    const area = areaRef.current;
    const pages = pagesRef.current;
    if (!area) return undefined;
    const fit = () => fitPreview(area);
    if ("ResizeObserver" in window) {
      const observer = new ResizeObserver(fit);
      observer.observe(area);
      if (pages) observer.observe(pages);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  const handlePdf = async () => {
    setPdfBusy(true);
    try {
      await downloadPdf(data, settings);
      showToast("PDF downloaded");
    } catch (error) {
      console.error(error);
      showToast("Couldn't create the PDF. Check your connection, or press Ctrl+P and choose Save as PDF.");
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <section className="panel panel--preview" id="panel-preview" role="tabpanel" aria-labelledby="tab-preview">
      <div className="preview-head">
        <h3>Live preview</h3>
        <div className="toolbar__group toolbar__group--end">
          <button type="button" className="btn btn--sm" onClick={handlePdf} disabled={empty || pdfBusy} aria-busy={pdfBusy || undefined}>
            <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14" />
            </svg>
            <span className="btn__label">{pdfBusy ? "Preparing…" : "Download PDF"}</span>
          </button>
        </div>

      </div>
      <div className="toolbar">
        {stems && !empty && (
          <div className="toolbar__group">
            <label
              className="check"
              title="Shades the job keywords your resume already contains. Never included in the PDF or print."
            >
              <input type="checkbox" checked={highlightOn} onChange={(event) => onToggleHighlight(event.target.checked)} />
              <span>Highlight matched keywords</span>
            </label>
          </div>
        )}

        <div className="toolbar__group">
          <span className="toolbar__label" id="template-label">
            Template
          </span>
          <div className="segmented" role="radiogroup" aria-labelledby="template-label">
            {TEMPLATES.map((template) => (
              <label key={template}>
                <input
                  type="radio"
                  name="template"
                  value={template}
                  checked={settings.template === template}
                  onChange={() => onTemplate(template)}
                />
                <span><i aria-hidden="true" className={`layout-icon layout-icon--${template}`} />{TEMPLATE_LABELS[template]}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="toolbar__group">
          <span className="toolbar__label" id="accent-label">
            Accent
          </span>
          <div className="swatches" role="radiogroup" aria-labelledby="accent-label">
            {ACCENT_PRESETS.map((preset) => (
              <label className="swatch" title={preset.name} key={preset.value}>
                <input
                  type="radio"
                  name="accent"
                  value={preset.value}
                  aria-label={preset.name}
                  checked={settings.accent === preset.value}
                  onChange={() => onAccent(preset.value)}
                />
                <span style={{ "--c": preset.value }} />
              </label>
            ))}
            <label className={"swatch swatch--custom" + (ACCENT_PRESETS.some((p) => p.value === settings.accent) ? "" : " is-selected")} title="Custom color">
              <input
                type="color"
                value={settings.accent}
                aria-label="Custom accent color"
                onChange={(event) => onAccent(event.target.value)}
              />
              <span style={{ "--c": settings.accent }} />
            </label>
          </div>
        </div>
      </div>

      <div
        data-empty={empty}
        className="page-area"
        data-ready={ready ? "true" : "false"}
        tabIndex={0}
        role="region"
        aria-label="Resume preview (scrollable)"
        ref={areaRef}
      >
        {!ready && (
          <div className="page-skeleton" aria-hidden="true">
            <span className="skeleton skeleton--title" />
            <span className="skeleton skeleton--short" />
            <span className="skeleton" />
            <span className="skeleton" />
            <span className="skeleton skeleton--short" />
            <span className="skeleton skeleton--block" />
            <span className="skeleton skeleton--block" />
          </div>
        )}
        <div className="page-wrap">
          <div className="pages" ref={pagesRef} />
        </div>
      </div>
      <p className="page-hint">{ready ? `A4 · ${pageCount} ${pageCount === 1 ? "page" : "pages"}` : ""}</p>
    </section>
  );
}
