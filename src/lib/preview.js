import { CONTACT, accentPalette, isBlank, isPhotoData, lines } from "./resume.js";

export const A4 = { width: (210 * 96) / 25.4, height: (297 * 96) / 25.4 };

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

function filledEntries(section, data) {
  const filled = data[section].filter((entry) => !isBlank(entry));
  return filled.length ? filled : null;
}

export function buildView(data) {
  const p = data.personal;
  return {
    name: p.name.trim(),
    title: p.title.trim(),
    photo: isPhotoData(p.photo) ? p.photo : "",
    contact: CONTACT.map((c) => ({ label: c.label, value: p[c.key].trim() })).filter((c) => c.value),
    summary: data.summary.trim(),
    experience: filledEntries("experience", data),
    projects: filledEntries("projects", data),
    education: filledEntries("education", data),
    skills: data.skills.length ? data.skills : null,
  };
}

const appendIf = (parent, node) => node && parent.appendChild(node);

function row(left, right) {
  const l = left.trim();
  const r = right.trim();
  if (!l && !r) return null;
  const node = el("div", "r-row");
  if (l) node.appendChild(el("strong", "", l));
  if (r) node.appendChild(el("span", "r-meta", r));
  return node;
}

const entryBuilders = {
  experience(e) {
    const box = el("div", "r-entry");
    appendIf(box, row(e.role, e.dates));
    if (e.company.trim()) box.appendChild(el("p", "r-sub", e.company.trim()));
    const items = lines(e.bullets);
    if (items.length) {
      const list = el("ul", "r-bullets");
      items.forEach((item) => list.appendChild(el("li", "", item)));
      box.appendChild(list);
    }
    return box;
  },
  education(e) {
    const box = el("div", "r-entry");
    appendIf(box, row(e.degree, e.year));
    if (e.school.trim()) box.appendChild(el("p", "r-sub", e.school.trim()));
    return box;
  },
  projects(e) {
    const box = el("div", "r-entry");
    appendIf(box, row(e.name, e.link));
    if (e.description.trim()) box.appendChild(el("p", "r-text", e.description.trim()));
    return box;
  },
};

function skillsList(skills, className) {
  const list = el("ul", className);
  skills.forEach((skill) => list.appendChild(el("li", "", skill)));
  return list;
}

function photoNode(view, variant) {
  if (!view.photo) return null;
  const img = el("img", "r-photo r-photo--" + variant);
  img.src = view.photo;
  img.alt = view.name ? `${view.name} portrait` : "Profile photo";
  return img;
}

function headerNode(view, withContact, photoLayout) {
  const side = photoLayout === "side" && view.photo;
  const head = el("header", "r-head" + (side ? " r-head--row" : ""));
  const text = side ? el("div", "r-head__text") : head;
  if (photoLayout === "center") appendIf(head, photoNode(view, "center"));
  if (side) appendIf(head, photoNode(view, "side"));
  if (view.name) text.appendChild(el("div", "r-name", view.name));
  if (view.title) text.appendChild(el("p", "r-title", view.title));
  if (withContact && view.contact.length) {
    text.appendChild(el("p", "r-contact", view.contact.map((c) => c.value).join(" · ")));
  }
  appendIf(head, text === head ? null : text);
  return head;
}

function wrapUnit(heading, body, gap) {
  const unit = el("div", "r-unit" + (heading ? " r-unit--first" : "") + (gap ? " " + gap : ""));
  if (heading) unit.appendChild(el("h4", "r-heading", heading));
  const wrap = el("div", "r-body");
  wrap.appendChild(body);
  unit.appendChild(wrap);
  return unit;
}

const headerUnit = (view, withContact, photoLayout) => {
  const unit = el("div", "r-unit r-unit--header");
  unit.appendChild(headerNode(view, withContact, photoLayout));
  return { node: unit };
};

function splitExperience(entry, heading, gap) {
  const bullets = lines(entry.bullets);
  const head = { ...entry, bullets: bullets[0] };
  const parts = [{ node: wrapUnit(heading, entryBuilders.experience(head), "r-unit--cont") }];
  bullets.slice(1).forEach((item, index, rest) => {
    const list = el("ul", "r-bullets r-bullets--cont");
    list.appendChild(el("li", "", item));
    const isLast = index === rest.length - 1;
    parts.push({ node: wrapUnit(null, list, isLast ? gap : "r-unit--cont") });
  });
  return parts;
}

function entryUnits(section, title, entries) {
  return entries.map((entry, index) => {
    const heading = index === 0 ? title : null;
    const gap = index < entries.length - 1 ? "r-unit--more" : "";
    const unit = { node: wrapUnit(heading, entryBuilders[section](entry), gap) };
    if (section === "experience" && lines(entry.bullets).length > 1) {
      unit.split = () => splitExperience(entry, heading, gap);
    }
    return unit;
  });
}

const summaryUnit = (view) => ({ node: wrapUnit("Summary", el("p", "r-text", view.summary)) });

function mainUnits(view, includeSkills) {
  const units = view.summary ? [summaryUnit(view)] : [];
  if (view.experience) units.push(...entryUnits("experience", "Experience", view.experience));
  if (view.projects) units.push(...entryUnits("projects", "Projects", view.projects));
  if (view.education) units.push(...entryUnits("education", "Education", view.education));
  if (includeSkills && view.skills) {
    units.push({ node: wrapUnit("Skills", skillsList(view.skills, "chips")) });
  }
  return units;
}

function sideSkillUnits(skills) {
  return skills.map((skill, index) => {
    const list = el("ul", "r-skill-list");
    list.appendChild(el("li", "", skill));
    const isLast = index === skills.length - 1;
    return { node: wrapUnit(index === 0 ? "Skills" : null, list, isLast ? "" : "r-unit--cont") };
  });
}

function sideUnits(view, options) {
  const units = [];
  if (options && options.photo && view.photo) {
    const unit = el("div", "r-unit r-photo-unit");
    unit.appendChild(photoNode(view, options.photo));
    units.push({ node: unit });
  }
  if (view.contact.length) {
    const contact = el("ul", "r-contact-list");
    view.contact.forEach((item) => {
      const li = el("li");
      li.append(el("span", "r-label", item.label), el("span", "r-value", item.value));
      contact.appendChild(li);
    });
    units.push({ node: wrapUnit("Contact", contact) });
  }
  if (view.skills) units.push(...sideSkillUnits(view.skills));
  return units;
}

const COLUMNS = {
  classic: ["r-col--main"],
  modern: ["r-col--side", "r-col--main"],
  minimal: ["r-col--main"],
  elegant: ["r-col--main"],
  sidebar: ["r-col--side", "r-col--main"],
};

const singleColumn = (view, photoLayout) => [[headerUnit(view, true, photoLayout), ...mainUnits(view, true)]];

const flowBuilders = {
  classic: (view) => singleColumn(view, "center"),
  minimal: (view) => singleColumn(view, "side"),
  elegant: (view) => singleColumn(view, "center"),
  modern: (view) => [
    sideUnits(view, { photo: "modern" }),
    [headerUnit(view, false), ...mainUnits(view, false)],
  ],
  sidebar: (view) => [
    sideUnits(view, { photo: "sidebar" }),
    [headerUnit(view, false), ...mainUnits(view, false)],
  ],
};

function measureHost(template) {
  const host = el("div", "measure-host");
  host.setAttribute("aria-hidden", "true");
  const page = el("div", "page page--measure page--" + template);
  const cols = el("div", "page__cols");
  const columnEls = COLUMNS[template].map((name) => cols.appendChild(el("div", "r-col " + name)));
  page.appendChild(cols);
  host.appendChild(page);
  document.body.appendChild(host);
  return { host, columnEls };
}

function verticalPadding(node) {
  const style = getComputedStyle(node);
  return parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
}

function expand(units, column, capacity) {
  units.forEach((unit) => column.appendChild(unit.node));
  const heights = units.map((unit) => unit.node.getBoundingClientRect().height);
  const out = [];
  units.forEach((unit, index) => {
    if (heights[index] > capacity && unit.split) {
      unit.node.remove();
      out.push(...expand(unit.split(), column, capacity));
    } else {
      unit.height = heights[index];
      out.push(unit);
    }
  });
  return out;
}

function fill(units, capacity) {
  const pages = [[]];
  let used = 0;
  units.forEach((unit) => {
    if (pages[pages.length - 1].length && used + unit.height > capacity + 0.5) {
      pages.push([]);
      used = 0;
    }
    pages[pages.length - 1].push(unit.node);
    used += unit.height;
  });
  return pages;
}

function applyAccent(page, accent) {
  const { text, onAccent, light, tint, tintBorder, line } = accentPalette(accent);
  const vars = {
    "--r-accent": accent,
    "--r-accent-text": text,
    "--r-on-accent": onAccent,
    "--r-tint": tint,
    "--r-tint-border": tintBorder,
    "--r-line": line,
  };
  Object.keys(vars).forEach((name) => page.style.setProperty(name, vars[name]));
  return light;
}

function pageElement(template, chunks, accent) {
  const page = el("article", "page page--" + template);
  const cols = el("div", "page__cols");
  chunks.forEach((nodes, index) => {
    const col = el("div", "r-col " + COLUMNS[template][index]);
    col.append(...nodes);
    cols.appendChild(col);
  });
  page.appendChild(cols);
  applyAccent(page, accent);
  return page;
}

export function buildPages(data, settings) {
  const template = settings.template;
  const flows = flowBuilders[template](buildView(data));
  const { host, columnEls } = measureHost(template);

  let paged;
  try {
    paged = flows.map((units, index) => {
      const capacity = A4.height - verticalPadding(columnEls[index]);
      return fill(expand(units, columnEls[index], capacity), capacity);
    });
  } finally {
    host.remove();
  }

  const count = Math.max(...paged.map((pages) => pages.length));
  return Array.from({ length: count }, (_, n) => pageElement(template, paged.map((pages) => pages[n] || []), settings.accent));
}

export function fitPreview(area) {
  if (!area) return;
  const wrap = area.querySelector(".page-wrap");
  const pages = area.querySelector(".pages");
  if (!wrap || !pages) return;
  const style = getComputedStyle(area);
  const available = area.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  if (available <= 0) return;
  const scale = Math.min(1, available / A4.width);
  pages.style.transform = `scale(${scale})`;
  wrap.style.width = Math.round(A4.width * scale) + "px";
  wrap.style.height = Math.round(pages.offsetHeight * scale) + "px";
}

/* ---------- keyword highlighting ---------- */

const HL_SKIP = ".r-name, .r-contact, a, mark";

export function applyHighlights(container, stems) {
  if (!container) return;
  container.querySelectorAll("mark.kw-hl").forEach((mark) => mark.replaceWith(document.createTextNode(mark.textContent)));
  container.normalize();

  const active = Boolean(stems && window.ResumeMatcher);
  container.classList.toggle("is-highlighting", active);
  if (!active) return;

  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.parentElement && node.parentElement.closest(HL_SKIP)
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);

  nodes.forEach((node) => {
    const ranges = window.ResumeMatcher.matchRanges(node.data, stems);
    if (!ranges.length) return;
    const frag = document.createDocumentFragment();
    let at = 0;
    ranges.forEach(([start, end]) => {
      if (start > at) frag.appendChild(document.createTextNode(node.data.slice(at, start)));
      frag.appendChild(el("mark", "kw-hl", node.data.slice(start, end)));
      at = end;
    });
    if (at < node.data.length) frag.appendChild(document.createTextNode(node.data.slice(at)));
    node.replaceWith(frag);
  });
}

/* ---------- raster PDF export ---------- */

const PDF_PAGE_PX = 1122;
const PDF_LIB_URL = "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js";
let pdfLibPromise = null;

export function loadPdfLib() {
  if (typeof window !== "undefined" && typeof window.html2pdf === "function") return Promise.resolve();
  if (!pdfLibPromise) {
    pdfLibPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = PDF_LIB_URL;
      script.referrerPolicy = "no-referrer";
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        pdfLibPromise = null;
        reject(new Error("PDF library failed to load"));
      };
      document.head.appendChild(script);
    });
  }
  return pdfLibPromise;
}

export function pdfFileName(data) {
  const slug = data.personal.name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug ? `${slug}-resume.pdf` : "resume.pdf";
}

function keepFirstPageOnly(pdf) {
  if (typeof pdf.deletePage !== "function") return;
  while (pdf.internal.getNumberOfPages() > 1) pdf.deletePage(pdf.internal.getNumberOfPages());
}

async function renderPdfPages(pages, filename) {
  const options = {
    margin: 0,
    filename,
    image: { type: "jpeg", quality: 0.95 },
    html2canvas: {
      // ~288 DPI on A4, so the 35 x 45 mm photo stays crisp in the PDF.
      scale: 3,
      useCORS: true,
      backgroundColor: "#ffffff",
      logging: false,
      scrollX: 0,
      scrollY: 0,
      height: PDF_PAGE_PX,
    },
    jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
  };

  pages.forEach((page) => {
    page.classList.add("page--export");
    page.style.height = PDF_PAGE_PX + "px";
  });

  const pdf = await window.html2pdf().set(options).from(pages[0]).toPdf().get("pdf");
  keepFirstPageOnly(pdf);

  for (let i = 1; i < pages.length; i++) {
    const canvas = await window.html2pdf().set(options).from(pages[i]).toCanvas().get("canvas");
    pdf.addPage();
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, 210, (210 * canvas.height) / canvas.width);
  }
  pdf.save(filename);
}

export async function downloadPdf(data, settings) {
  await loadPdfLib();
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  const pages = buildPages(data, settings);
  await Promise.all(
    pages
      .flatMap((page) => Array.from(page.querySelectorAll("img")))
      .map((img) => (img.decode ? img.decode().catch(() => {}) : Promise.resolve()))
  );
  await renderPdfPages(pages, pdfFileName(data));
}
