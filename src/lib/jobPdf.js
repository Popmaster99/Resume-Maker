import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = workerUrl;

export async function readJobPdf(file) {
  const task = getDocument({ data: await file.arrayBuffer(), isEvalSupported: false });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 50) throw new RangeError("Choose a PDF with 50 pages or fewer.");
    const pages = [];
    let length = 0;
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const { items } = await page.getTextContent();
      const text = items.map(item => {
        if (!("str" in item)) return "";
        return item.str + (item.hasEOL ? "\n" : " ");
      }).join("").replace(/[ \t]+/g, " ").trim();
      page.cleanup();
      if (text) {
        length += text.length + (pages.length ? 2 : 0);
        if (length > 30000) throw new RangeError("This PDF exceeds 30,000 characters. Paste the relevant part instead.");
        pages.push(text);
      }
    }
    if (!pages.length) throw new RangeError("No selectable text found. For scanned PDFs, paste the job description manually.");
    return pages.join("\n\n");
  } finally {
    await task.destroy();
  }
}
