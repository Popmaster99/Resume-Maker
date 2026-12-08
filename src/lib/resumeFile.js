import { ResumePDF } from "./resume-pdf.js";
import { accentPalette } from "./resume.js";
import { loadPdfLib } from "./preview.js";

async function newPdfDocument() {
  await loadPdfLib();
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;left:-9999px;top:0;width:8px;height:8px;background:#fff";
  document.body.appendChild(probe);
  try {
    return await window
      .html2pdf()
      .set({
        margin: 0,
        html2canvas: { scale: 1, logging: false },
        jsPDF: { unit: "pt", format: "a4", orientation: "portrait", compress: true },
      })
      .from(probe)
      .toPdf()
      .get("pdf");
  } finally {
    probe.remove();
  }
}

/** Renders a real text PDF (selectable, ATS-friendly) for the given resume data. */
export async function downloadResumePdf(data, settings, kind) {
  const pdf = await newPdfDocument();
  const result = ResumePDF.render(pdf, JSON.parse(JSON.stringify(data)), {
    template: settings.template,
    palette: accentPalette(settings.accent),
  });
  pdf.deletePage(1);
  const name = ResumePDF.fileName(data.personal.name, kind === "tailored" ? "Tailored" : "Original");
  pdf.save(name);
  return { name, lossy: result.lossy };
}
