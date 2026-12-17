export const STORAGE_KEY = "resumeiq:v1";
export const THEME_KEY = "resumeiq-theme";
export const JOB_DRAFT_KEY = "resumeiq:jobdesc";
export const HIGHLIGHT_KEY = "resumeiq:highlight";
export const DEFAULT_ACCENT = "#c32069";
export const TEMPLATES = ["classic", "modern", "minimal", "elegant", "sidebar"];
export const MAX_PHOTO_CHARS = 2000000;
// Stored at 700 x 900 px, which prints the 35 x 45 mm passport frame at ~508 DPI.
export const PHOTO_WIDTH = 700;
export const PHOTO_HEIGHT = 900;
export const MAX_SKILLS = 40;
export const MAX_ENTRIES = 20;

export const ACCENT_PRESETS = [
  { value: DEFAULT_ACCENT, name: "Pink" },
  { value: "#7c3aed", name: "Purple" },
  { value: "#0d9488", name: "Teal" },
  { value: "#059669", name: "Emerald" },
  { value: "#e11d48", name: "Rose" },
  { value: "#d97706", name: "Amber" },
  { value: "#334155", name: "Slate" },
];

export const CONTACT = [
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "location", label: "Location" },
  { key: "linkedin", label: "LinkedIn" },
];

export const PLACEHOLDERS = {
  "personal.name": "Enter your full name",
  "personal.title": "Enter your job title",
  "personal.email": "Enter your email address",
  "personal.phone": "Enter your phone number",
  "personal.location": "Enter your city or address",
  "personal.linkedin": "Enter your LinkedIn profile",
  summary: "Enter a short professional summary",
  experience: {
    role: "Enter your role",
    company: "Enter your company",
    dates: "Enter dates, e.g. Jun 2021 – Present",
    bullets: "Enter your achievements, one per line",
  },
  education: {
    degree: "Enter your degree",
    school: "Enter your school",
    year: "Enter your year, e.g. 2016 – 2019",
  },
  projects: {
    name: "Enter the project name",
    link: "Enter the project link",
    description: "Enter a short project description",
  },
};

export const SECTIONS = {
  experience: {
    label: "Experience",
    empty: "No experience added yet.",
    fields: [
      { key: "role", label: "Role" },
      { key: "company", label: "Company" },
      { key: "dates", label: "Dates", full: true },
      { key: "bullets", label: "Bullet points", hint: "(one per line)", type: "textarea", rows: 4, full: true },
    ],
    blank: () => ({ role: "", company: "", dates: "", bullets: "" }),
  },
  education: {
    label: "Education",
    empty: "No education added yet.",
    fields: [
      { key: "degree", label: "Degree" },
      { key: "school", label: "School" },
      { key: "year", label: "Year", full: true },
    ],
    blank: () => ({ degree: "", school: "", year: "" }),
  },
  projects: {
    label: "Project",
    empty: "No projects added yet.",
    fields: [
      { key: "name", label: "Project name" },
      { key: "link", label: "Link", inputMode: "url" },
      { key: "description", label: "Description", type: "textarea", rows: 3, full: true },
    ],
    blank: () => ({ name: "", link: "", description: "" }),
  },
};

export const SECTION_KEYS = Object.keys(SECTIONS);

export const store = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (e) {
      return false;
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch (e) {
      /* storage may be blocked */
    }
  },
};

export const storeAvailable = () => store.set(`${STORAGE_KEY}:test`, "1") && (store.remove(`${STORAGE_KEY}:test`), true);

let nextId = 1;

export const blankPersonal = () => ({
  name: "",
  title: "",
  email: "",
  phone: "",
  location: "",
  linkedin: "",
  photo: "",
});

const PHOTO_PATTERN = /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i;
export const isPhotoData = (value) =>
  typeof value === "string" && value.length <= MAX_PHOTO_CHARS && PHOTO_PATTERN.test(value);

/**
 * Renders the visible 35 x 45 mm passport crop of an image into a high-resolution JPEG.
 * `frameWidth` / `frameHeight` are the on-screen crop frame in pixels, `zoom` is a
 * multiplier on the cover scale, and `offsetX` / `offsetY` shift the image inside it.
 */
export function cropPassportPhoto(
  image,
  { width, height, frameWidth, frameHeight, zoom = 1, offsetX = 0, offsetY = 0, outWidth = PHOTO_WIDTH, outHeight = PHOTO_HEIGHT }
) {
  const scale = Math.max(frameWidth / width, frameHeight / height) * zoom;
  const sourceWidth = frameWidth / scale;
  const sourceHeight = frameHeight / scale;
  const maxX = Math.max(0, (width - sourceWidth) / 2);
  const maxY = Math.max(0, (height - sourceHeight) / 2);
  const dx = Math.min(maxX, Math.max(-maxX, offsetX / scale));
  const dy = Math.min(maxY, Math.max(-maxY, offsetY / scale));
  const sx = Math.min(width - sourceWidth, Math.max(0, width / 2 - sourceWidth / 2 - dx));
  const sy = Math.min(height - sourceHeight, Math.max(0, height / 2 - sourceHeight / 2 - dy));

  const canvas = document.createElement("canvas");
  canvas.width = outWidth;
  canvas.height = outHeight;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, outWidth, outHeight);
  ctx.drawImage(image, sx, sy, sourceWidth, sourceHeight, 0, 0, outWidth, outHeight);
  return canvas.toDataURL("image/jpeg", 0.92);
}

export function newEntry(section, values) {
  return { id: nextId++, ...SECTIONS[section].blank(), ...(values || {}) };
}

export function freshData() {
  const data = {
    personal: blankPersonal(),
    summary: "",
    experience: [],
    education: [],
    skills: [],
    projects: [],
    settings: { template: "classic", accent: DEFAULT_ACCENT },
  };
  SECTION_KEYS.forEach((section) => data[section].push(newEntry(section)));
  return data;
}

const text = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");

export function normalizeData(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const personalIn = source.personal && typeof source.personal === "object" ? source.personal : {};
  const settingsIn = source.settings && typeof source.settings === "object" ? source.settings : {};

  const data = {
    personal: blankPersonal(),
    summary: text(source.summary, 20000),
    experience: [],
    education: [],
    skills: [],
    projects: [],
    settings: { template: "classic", accent: DEFAULT_ACCENT },
  };

  Object.keys(data.personal).forEach((key) => {
    if (key === "photo") return;
    data.personal[key] = text(personalIn[key], 500);
  });
  if (isPhotoData(personalIn.photo)) data.personal.photo = personalIn.photo;

  SECTION_KEYS.forEach((section) => {
    const items = Array.isArray(source[section]) ? source[section].slice(0, MAX_ENTRIES) : [];
    items.forEach((item) => {
      if (!item || typeof item !== "object") return;
      const values = {};
      Object.keys(SECTIONS[section].blank()).forEach((field) => {
        values[field] = text(item[field], 20000);
      });
      data[section].push(newEntry(section, values));
    });
  });

  if (Array.isArray(source.skills)) {
    source.skills.forEach((rawSkill) => {
      const skill = text(rawSkill, 40).trim().replace(/\s+/g, " ");
      const duplicate = data.skills.some((s) => s.toLowerCase() === skill.toLowerCase());
      if (skill && !duplicate && data.skills.length < MAX_SKILLS) data.skills.push(skill);
    });
  }

  if (TEMPLATES.includes(settingsIn.template)) data.settings.template = settingsIn.template;
  if (typeof settingsIn.accent === "string" && /^#[0-9a-f]{6}$/i.test(settingsIn.accent)) {
    data.settings.accent = settingsIn.accent.toLowerCase();
  }
  return data;
}

export function loadSaved() {
  try {
    const raw = store.get(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== 1) return null;
    return normalizeData(parsed.resumeData);
  } catch (e) {
    return null;
  }
}

export function saveData(data) {
  return store.set(STORAGE_KEY, JSON.stringify({ version: 1, savedAt: Date.now(), resumeData: data }));
}

export const lines = (value) =>
  String(value || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

export const isBlank = (entry) =>
  Object.keys(entry).every((key) => key === "id" || !String(entry[key]).trim());

export const hasContent = (d) =>
  Object.keys(d.personal).some((key) => d.personal[key].trim()) ||
  Boolean(d.summary.trim()) ||
  d.skills.length > 0 ||
  SECTION_KEYS.some((section) => d[section].some((entry) => !isBlank(entry)));

export const isDefault = (d) =>
  !hasContent(d) && d.experience.length === 1 && d.education.length === 1 && d.projects.length === 1;

export function countEntries(data, section) {
  if (section === "skills") return data.skills.length;
  return data[section].filter((entry) => !isBlank(entry)).length;
}

/* ---------- resume text helpers ---------- */

export function resumeToText(d) {
  const parts = [d.personal.title, d.summary];
  d.experience.forEach((e) => parts.push(e.role, e.company, e.bullets));
  d.education.forEach((e) => parts.push(e.degree, e.school));
  parts.push(d.skills.join("\n"));
  d.projects.forEach((p) => parts.push(p.name, p.description));
  return parts.filter((part) => part && String(part).trim()).join("\n");
}

export function resumeSections(d) {
  return {
    title: d.personal.title,
    summary: d.summary,
    bullets: d.experience.flatMap((e) => lines(e.bullets)),
    skills: d.skills,
  };
}

export function resumeForSemantic(d) {
  return {
    title: d.personal.title,
    summary: d.summary,
    experience: d.experience.map((e) => ({ role: e.role, company: e.company, bullets: e.bullets })),
    skills: d.skills,
    projects: d.projects.map((p) => ({ name: p.name, description: p.description })),
  };
}

/* ---------- accent palette ---------- */

const hexToRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const toHex = (channels) =>
  "#" + channels.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("");

const luminance = (hex) => {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const mix = (a, b, t) => {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return toHex(ca.map((c, i) => c * t + cb[i] * (1 - t)));
};

const textAccent = (hex) => {
  let color = hex;
  for (let amount = 0.05; luminance(color) > 0.183 && amount < 0.9; amount += 0.05) {
    color = mix(hex, "#000000", 1 - amount);
  }
  return color;
};

const contrastWithWhite = (hex) => 1.05 / (luminance(hex) + 0.05);

export function accentPalette(accent) {
  const light = contrastWithWhite(accent) < 4.5;
  return {
    accent,
    text: textAccent(accent),
    onAccent: light ? "#111827" : "#ffffff",
    light,
    tint: mix(accent, "#ffffff", 0.12),
    tintBorder: mix(accent, "#ffffff", 0.45),
    line: light ? "rgba(17, 24, 39, 0.35)" : "rgba(255, 255, 255, 0.4)",
  };
}

export const prefersReducedMotion = () =>
  Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
