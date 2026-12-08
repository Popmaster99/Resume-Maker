(function (global) {
  "use strict";

  const INK = "#1f2430";
  const MUTED = "#566070";
  const SOFT = "#4b5563";
  const RULE = "#d6d9e0";

  function makeCleaner() {
    const state = { lossy: false };
    state.clean = function clean(value) {
      const text = String(value == null ? "" : value)
        .replace(/[‐-―−]/g, "-")
        .replace(/[‘’‚′]/g, "'")
        .replace(/[“”„″]/g, '"')
        .replace(/…/g, "...")
        .replace(/[•●▪‣]/g, "-")
        .replace(/[\u00a0\u1680\u2000-\u200b\u202f\u205f\u3000\ufeff]/g, " ")
        .replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g, "");
      let out = "";
      for (const ch of text) {
        if (ch.charCodeAt(0) <= 0xff) { out += ch; continue; }
        const base = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
        if (base.length === 1 && base.charCodeAt(0) <= 0xff) out += base;
        else { out += "?"; state.lossy = true; }
      }
      return out;
    };
    return state;
  }

  const rgb = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const blend = (a, b, t) => {
    const x = rgb(a), y = rgb(b);
    return "#" + x.map((c, i) => Math.round(c * t + y[i] * (1 - t)).toString(16).padStart(2, "0")).join("");
  };

  const bulletLines = (text) =>
    String(text || "").split("\n").map((line) => line.trim().replace(/^[-*]\s+/, "")).filter(Boolean);

  function toModel(data, clean) {
    const c = (value) => clean(value).trim();
    const filled = (entry) => Object.keys(entry).some((key) => key !== "id" && String(entry[key]).trim());
    const p = data.personal || {};
    return {
      name: c(p.name),
      title: c(p.title),
      contact: [["Email", p.email], ["Phone", p.phone], ["Location", p.location], ["LinkedIn", p.linkedin]]
        .map(([label, value]) => ({ label, value: c(value) })).filter((item) => item.value),
      summary: c(data.summary).replace(/\s*\n\s*/g, " "),
      experience: (data.experience || []).filter(filled).map((e) => ({
        role: c(e.role), company: c(e.company), dates: c(e.dates), bullets: bulletLines(clean(e.bullets)),
      })),
      projects: (data.projects || []).filter(filled).map((e) => ({
        name: c(e.name), link: c(e.link), description: c(e.description).replace(/\s*\n\s*/g, " "),
      })),
      education: (data.education || []).filter(filled).map((e) => ({ degree: c(e.degree), school: c(e.school), year: c(e.year) })),
      skills: (data.skills || []).map(c).filter(Boolean),
      photo: typeof p.photo === "string" ? p.photo : "",
    };
  }

  function render(pdf, data, options) {
    const template = ["classic", "modern", "minimal", "elegant", "sidebar"].includes(options.template)
      ? options.template
      : "classic";
    const palette = options.palette;
    const cleaner = makeCleaner();
    const m = toModel(data, cleaner.clean);

    const W = pdf.internal.pageSize.getWidth();
    const H = pdf.internal.pageSize.getHeight();
    const accentText = palette.text;

    const L = {
      classic: { x: 54, top: 50, bottom: H - 50, width: W - 108, side: 0 },
      modern: { x: 195 + 26, top: 50, bottom: H - 46, width: W - 195 - 26 - 40, side: 195 },
      minimal: { x: 62, top: 62, bottom: H - 54, width: W - 124, side: 0 },
      elegant: { x: 58, top: 64, bottom: H - 56, width: W - 116, side: 0 },
      sidebar: { x: 202 + 24, top: 50, bottom: H - 46, width: W - 202 - 24 - 34, side: 202 },
    }[template];
    const LABEL_W = 96;
    // 35 x 45 mm passport photo, in points.
    const PHOTO_W = (35 * 72) / 25.4;
    const PHOTO_H = (45 * 72) / 25.4;
    const bodyX = template === "minimal" ? LABEL_W : 0;
    const bodyW = L.width - bodyX;

    const widthOf = (text, font, style, size) => {
      pdf.setFont(font, style);
      pdf.setFontSize(size);
      return pdf.getTextWidth(text);
    };
    const spacedWidth = (text, font, style, size, space) =>
      widthOf(text, font, style, size) + space * Math.max(0, text.length - 1);

    function wrap(text, maxWidth, font, style, size) {
      const lines = [];
      let current = "";
      const fits = (s) => widthOf(s, font, style, size) <= maxWidth;
      String(text).split(/\s+/).filter(Boolean).forEach((word) => {
        let piece = word;
        if (!fits(piece)) {
          if (current) { lines.push(current); current = ""; }
          while (!fits(piece) && piece.length > 1) {
            let cut = piece.length - 1;
            while (cut > 1 && !fits(piece.slice(0, cut))) cut--;
            lines.push(piece.slice(0, cut));
            piece = piece.slice(cut);
          }
        }
        const next = current ? current + " " + piece : piece;
        if (current && !fits(next)) { lines.push(current); current = piece; }
        else current = next;
      });
      if (current) lines.push(current);
      return lines;
    }

    function block(width) {
      const b = { cmds: [], h: 0, after: 0, width };
      const baseline = (size, lh) => b.h + (lh - size) / 2 + size * 0.8;

      b.text = (str, o) => {
        const lh = o.lh || o.size * 1.38;
        b.cmds.push({ t: "text", s: str, x: o.x || 0, y: baseline(o.size, lh), font: o.font, style: o.style, size: o.size, color: o.color, align: o.align });
        b.h += lh;
      };
      b.para = (str, o) => {
        const maxW = (o.width || width) - (o.x || 0);
        wrap(str, maxW, o.font, o.style, o.size).forEach((line) =>
          b.text(line, Object.assign({}, o, { x: (o.x || 0) + (o.align === "center" ? maxW / 2 : 0) })));
      };
      b.row = (left, right, o) => {
        const rightW = right ? widthOf(right, o.font, "normal", o.rsize) + 14 : 0;
        const lines = wrap(left || "", width - (o.x || 0) - rightW, o.font, o.style, o.size);
        if (!lines.length && right) lines.push("");
        lines.forEach((line, i) => {
          const y = baseline(o.size, o.size * 1.4);
          if (i === 0 && right) b.cmds.push({ t: "text", s: right, x: width, y, font: o.font, style: o.rstyle || "normal", size: o.rsize, color: o.rcolor, align: "right" });
          b.text(line, { x: o.x, font: o.font, style: o.style, size: o.size, color: o.color, lh: o.size * 1.4 });
        });
      };
      b.bullets = (items, o) => {
        items.forEach((item) => {
          const lines = wrap(item, width - (o.x || 0) - 11, o.font, "normal", o.size);
          lines.forEach((line, i) => {
            if (i === 0) b.cmds.push({ t: "dot", x: (o.x || 0) + 3, y: baseline(o.size, o.size * 1.4) - o.size * 0.3, r: 1.4, color: o.color });
            b.text(line, { x: (o.x || 0) + 11, font: o.font, style: "normal", size: o.size, color: o.color, lh: o.size * 1.4 });
          });
          b.h += 1.5;
        });
      };
      b.gap = (n) => { b.h += n; };
      b.image = (src, o) => {
        b.cmds.push({ t: "image", src, format: /^data:image\/png/i.test(src) ? "PNG" : "JPEG", x: o.x || 0, y: b.h, w: o.w, h: o.h });
        b.h += o.h;
        if (o.after) b.h += o.after;
      };
      b.rule = (color, thickness, x1, x2) => {
        b.cmds.push({ t: "line", x1: x1 || 0, x2: x2 == null ? width : x2, y: b.h + thickness / 2, color, w: thickness });
        b.h += thickness;
      };
      b.append = (other) => {
        other.cmds.forEach((cmd) => b.cmds.push(Object.assign({}, cmd, { y: cmd.y + b.h })));
        b.h += other.h;
        b.after = other.after;
      };
      return b;
    }

    let pageCount = 0;
    function ensurePage(index) {
      while (pageCount <= index) {
        pdf.addPage();
        pageCount++;
        if (L.side) {
          pdf.setFillColor(...rgb(template === "modern" ? palette.accent : palette.tint));
          pdf.rect(0, 0, L.side, H, "F");
          if (template === "sidebar") {
            pdf.setDrawColor(...rgb(palette.tintBorder));
            pdf.setLineWidth(0.6);
            pdf.line(L.side, 0, L.side, H);
          }
        }
        if (template === "elegant") {
          pdf.setDrawColor(...rgb(palette.tintBorder));
          pdf.setLineWidth(0.7);
          pdf.rect(26, 26, W - 52, H - 52, "S");
        }
      }
    }

    function draw(b, page, x, y) {
      ensurePage(page);
      pdf.setPage(page + 2);
      b.cmds.forEach((cmd) => {
        if (cmd.t === "image") {
          pdf.addImage(cmd.src, cmd.format, x + cmd.x, y + cmd.y, cmd.w, cmd.h);
          return;
        }
        if (cmd.t === "text") {
          pdf.setFont(cmd.font, cmd.style);
          pdf.setFontSize(cmd.size);
          pdf.setTextColor(...rgb(cmd.color));
          if (cmd.space) pdf.setCharSpace(cmd.space);
          pdf.text(cmd.s, x + cmd.x, y + cmd.y, cmd.align ? { align: cmd.align } : undefined);
          if (cmd.space) pdf.setCharSpace(0);
        } else if (cmd.t === "line") {
          pdf.setDrawColor(...rgb(cmd.color));
          pdf.setLineWidth(cmd.w);
          pdf.line(x + cmd.x1, y + cmd.y, x + cmd.x2, y + cmd.y);
        } else if (cmd.t === "dot") {
          pdf.setFillColor(...rgb(cmd.color));
          pdf.circle(x + cmd.x, y + cmd.y, cmd.r, "F");
        }
      });
    }

    function column(x, top, bottom) { return { x, top, bottom, page: 0, y: top }; }
    function place(col, b) {
      if (col.y + b.h > col.bottom + 0.01 && col.y > col.top + 0.01) { col.page++; col.y = col.top; }
      draw(b, col.page, col.x, col.y);
      col.y += b.h + b.after;
    }
    const usable = (col) => col.bottom - col.top;

    const headingFont =
      template === "classic" ? ["times", "bold", 12.5]
      : template === "elegant" ? ["times", "bold", 8.8]
      : ["helvetica", "bold", template === "modern" || template === "sidebar" ? 9.5 : 7.8];

    function headingBlock(label, width) {
      const b = block(width);
      if (template === "elegant") {
        // Centered small caps with hairlines running out to the margins.
        const size = headingFont[2];
        const space = 1.6;
        const text = label.toUpperCase();
        const textW = spacedWidth(text, "times", "bold", size, space);
        const left = Math.max(0, (width - textW) / 2);
        b.text(text, { x: left, font: "times", style: "bold", size, color: accentText, lh: 14, space });
        const y = 6.2;
        b.cmds.push({ t: "line", x1: 0, x2: Math.max(0, left - 16), y, color: palette.tintBorder, w: 0.6 });
        b.cmds.push({ t: "line", x1: Math.min(width, left + textW + 16), x2: width, y, color: palette.tintBorder, w: 0.6 });
        b.gap(5);
        return b;
      }
      const text = template === "modern" || template === "sidebar" ? label.toUpperCase() : label;
      b.text(text, { font: headingFont[0], style: headingFont[1], size: headingFont[2], color: accentText, lh: headingFont[2] * 1.5 });
      if (template === "classic") b.rule(RULE, 0.6);
      b.gap(5);
      return b;
    }

    function shifted(b, dx) {
      const out = block(b.width);
      out.cmds = b.cmds.map((cmd) => Object.assign({}, cmd, {
        x: cmd.x == null ? cmd.x : cmd.x + dx,
        x1: cmd.x1 == null ? undefined : cmd.x1 + dx,
        x2: cmd.x2 == null ? undefined : cmd.x2 + dx,
      }));
      out.h = b.h;
      out.after = b.after;
      return out;
    }

    function section(label, blocks) {
      if (!blocks.length) return [];
      const first = block(L.width);
      if (template === "minimal") {
        first.rule("#e5e7eb", 0.6);
        first.gap(10);
        const body = shifted(blocks[0], bodyX);
        const baseline = Math.min(...body.cmds.filter((c) => c.t === "text").map((c) => c.y), 12);
        first.cmds.push({ t: "text", s: label.toUpperCase(), x: 0, y: first.h + baseline, font: "helvetica", style: "bold", size: 7.8, color: "#5f6675" });
        first.append(body);
        return [first].concat(blocks.slice(1).map((b) => shifted(b, bodyX)));
      }
      first.append(headingBlock(label, L.width));
      first.append(blocks[0]);
      return [first].concat(blocks.slice(1));
    }

    function paragraphBlocks(text, o, align) {
      const width = bodyW;
      const lines = wrap(text, width, o.font, o.style, o.size);
      const perPage = Math.max(1, Math.floor(usable(mainCol) / (o.size * 1.4)) - 2);
      const out = [];
      for (let i = 0; i < lines.length; i += perPage) {
        const b = block(width);
        lines.slice(i, i + perPage).forEach((line) =>
          b.text(line, Object.assign({ lh: o.size * 1.4 }, o, { x: align === "center" ? width / 2 : 0, align: align || undefined })));
        out.push(b);
      }
      if (out.length) out[out.length - 1].after = 12;
      return out;
    }

    function entryBlock(width, head, sub, bullets, text) {
      const serif = template === "elegant";
      const family = serif ? "times" : "helvetica";
      const b = block(width);
      b.row(head.left, head.right, {
        font: family, style: "bold", size: serif ? 11 : 10.5, color: INK,
        rsize: 9.5, rcolor: SOFT, rstyle: serif ? "italic" : "normal",
      });
      if (sub) b.para(sub, { font: family, style: "italic", size: 10, color: MUTED, lh: 14 });
      if (text) b.para(text, { font: "helvetica", style: "normal", size: 10, color: INK, lh: 14 });
      if (bullets && bullets.length) { b.gap(2); b.bullets(bullets, { font: "helvetica", size: 10, color: INK }); }
      b.after = 9;
      return b;
    }

    function experienceBlocks() {
      const blocks = [];
      m.experience.forEach((e) => {
        const whole = entryBlock(bodyW, { left: e.role, right: e.dates }, e.company, null, null);
        const bulletsBlock = (items) => { const b = block(bodyW); b.append(whole); b.after = 0; b.gap(2); b.bullets(items, { font: "helvetica", size: 10, color: INK }); b.after = 9; return b; };
        const all = bulletsBlock(e.bullets);
        if (all.h <= usable(mainCol) - 30) { blocks.push(all); return; }
        const head = bulletsBlock(e.bullets.slice(0, 1));
        head.after = 1;
        blocks.push(head);
        e.bullets.slice(1).forEach((item) => { const b = block(bodyW); b.bullets([item], { font: "helvetica", size: 10, color: INK }); b.after = 1; blocks.push(b); });
        blocks[blocks.length - 1].after = 9;
      });
      return blocks;
    }

    const projectBlocks = () => m.projects.map((p) => entryBlock(bodyW, { left: p.name, right: p.link }, "", null, p.description));
    const educationBlocks = () => m.education.map((e) => entryBlock(bodyW, { left: e.degree, right: e.year }, e.school, null, null));

    const mainCol = column(L.x, L.top, L.bottom);

    function headerBlock() {
      const b = block(L.width);
      if (template === "classic") {
        if (m.photo) { b.image(m.photo, { x: (L.width - PHOTO_W) / 2, w: PHOTO_W, h: PHOTO_H }); b.gap(10); }
        if (m.name) b.para(m.name, { font: "times", style: "bold", size: 26, color: INK, align: "center", lh: 31 });
        if (m.title) b.para(m.title, { font: "times", style: "italic", size: 13, color: accentText, align: "center", lh: 18 });
        if (m.contact.length) { b.gap(3); b.para(m.contact.map((c) => c.value).join("  |  "), { font: "helvetica", style: "normal", size: 9.5, color: MUTED, align: "center", lh: 14 }); }
        b.gap(8);
        b.rule(palette.accent, 1.5);
        b.after = 14;
      } else if (template === "modern") {
        if (m.name) b.para(m.name, { font: "helvetica", style: "bold", size: 26, color: INK, lh: 30 });
        if (m.title) b.para(m.title, { font: "helvetica", style: "bold", size: 12.5, color: accentText, lh: 18 });
        b.after = 18;
      } else if (template === "sidebar") {
        if (m.name) b.para(m.name, { font: "helvetica", style: "bold", size: 24, color: INK, lh: 28 });
        if (m.title) b.para(m.title, { font: "helvetica", style: "bold", size: 12, color: accentText, lh: 17 });
        b.after = 20;
      } else if (template === "elegant") {
        if (m.photo) { b.image(m.photo, { x: (L.width - PHOTO_W) / 2, w: PHOTO_W, h: PHOTO_H, after: 12 }); }
        if (m.name) {
          const nameSpace = 3.2;
          const text = m.name.toUpperCase();
          const w = spacedWidth(text, "times", "normal", 22, nameSpace);
          b.text(text, { x: Math.max(0, (L.width - w) / 2), font: "times", style: "normal", size: 22, color: INK, lh: 28, space: nameSpace });
        }
        if (m.title) {
          const titleSpace = 1.8;
          const text = m.title.toUpperCase();
          const w = spacedWidth(text, "times", "normal", 9, titleSpace);
          b.text(text, { x: Math.max(0, (L.width - w) / 2), font: "times", style: "normal", size: 9, color: accentText, lh: 16, space: titleSpace });
        }
        if (m.contact.length) {
          b.gap(5);
          b.para(m.contact.map((c) => c.value).join("   ·   "), { font: "helvetica", style: "normal", size: 9, color: MUTED, align: "center", lh: 14 });
        }
        b.gap(10);
        b.rule(palette.accent, 1.6, (L.width - 26) / 2, (L.width + 26) / 2);
        b.after = 18;
      } else {
        if (m.photo && template === "minimal") { b.image(m.photo, { x: 0, w: PHOTO_W, h: PHOTO_H, after: 9 }); }
        if (m.name) b.para(m.name, { font: "helvetica", style: "normal", size: 28, color: INK, lh: 33 });
        if (m.title) { b.gap(2); b.para(m.title.toUpperCase(), { font: "helvetica", style: "bold", size: 9.5, color: accentText, lh: 14 }); }
        if (m.contact.length) { b.gap(6); b.para(m.contact.map((c) => c.value).join("   |   "), { font: "helvetica", style: "normal", size: 9.5, color: SOFT, lh: 14 }); }
        b.after = 18;
      }
      return b;
    }

    ensurePage(0);
    place(mainCol, headerBlock());
    section("Summary", paragraphBlocks(m.summary, { font: "helvetica", style: "normal", size: 10.2, color: INK })).forEach((b) => place(mainCol, b));
    section("Experience", experienceBlocks()).forEach((b) => place(mainCol, b));
    section("Projects", projectBlocks()).forEach((b) => place(mainCol, b));
    section("Education", educationBlocks()).forEach((b) => place(mainCol, b));
    if (template !== "modern" && template !== "sidebar" && m.skills.length) {
      const align = template === "elegant" ? "center" : null;
      const skills = template === "elegant" ? m.skills.join("   ·   ") : m.skills.join(", ");
      section("Skills", paragraphBlocks(skills, { font: "helvetica", style: "normal", size: 10, color: INK }, align)).forEach((b) => place(mainCol, b));
    }

    if (template === "modern" || template === "sidebar") {
      const pad = 22, sw = L.side - pad * 2;
      const side = column(pad, 50, H - 46);
      const isModern = template === "modern";
      const headingColor = isModern ? palette.onAccent : accentText;
      const labelColor = isModern ? blend(palette.onAccent, palette.accent, 0.82) : "#6b7280";
      const valueColor = isModern ? palette.onAccent : "#2a2e38";
      const sideHeading = (label) => {
        const b = block(sw);
        b.text(label.toUpperCase(), { font: "helvetica", style: "bold", size: 9.5, color: headingColor, lh: 14 });
        b.rule(isModern ? labelColor : palette.tintBorder, 0.6);
        b.gap(7);
        return b;
      };
      if (m.photo) {
        const b = block(sw);
        b.image(m.photo, { x: (sw - PHOTO_W) / 2, w: PHOTO_W, h: PHOTO_H, after: 16 });
        place(side, b);
      }
      if (m.contact.length) {
        const items = m.contact.map((c) => {
          const b = block(sw);
          b.text(c.label.toUpperCase(), { font: "helvetica", style: "normal", size: 7.5, color: labelColor, lh: 10 });
          b.para(c.value, { font: "helvetica", style: "normal", size: 9.5, color: valueColor, lh: 13 });
          b.after = 8;
          return b;
        });
        const first = sideHeading("Contact"); first.append(items[0]);
        [first].concat(items.slice(1)).forEach((b) => place(side, b));
        side.y += 14;
      }
      if (m.skills.length) {
        const items = m.skills.map((skill) => {
          const b = block(sw);
          b.para(skill, { font: "helvetica", style: "normal", size: 9.5, color: valueColor, lh: 13 });
          b.after = 4;
          return b;
        });
        const first = sideHeading("Skills"); first.append(items[0]);
        [first].concat(items.slice(1)).forEach((b) => place(side, b));
      }
    }

    pdf.setProperties({
      title: (m.name ? m.name + " - " : "") + "Resume",
      subject: "Resume",
      author: m.name,
      creator: "ResumeIQ",
    });
    return { lossy: cleaner.lossy, pages: pageCount };
  }

  function fileName(name, kind) {
    const words = String(name || "")
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .split(/\s+/).map((w) => w.replace(/[^A-Za-z0-9]/g, "")).filter(Boolean).slice(0, 4);
    return (words.length ? words.join("_") + "_" : "") + kind + "_Resume.pdf";
  }

  global.ResumePDF = { render, fileName, toModel, makeCleaner };
})(typeof window !== "undefined" ? window : globalThis);
export const ResumePDF = globalThis.ResumePDF;
