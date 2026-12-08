(function (root) {
  "use strict";

  var MODEL_ID = "Xenova/all-MiniLM-L6-v2";
  var LIBRARY_URL = "https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2";

  var IMPORT_TIMEOUT_MS = 30000;
  var STALL_MS = 60000;
  var EXPECTED_DOWNLOAD_BYTES = 23 * 1024 * 1024;
  var BATCH_SIZE = 8;

  var JOB_CHUNK_WORDS = 120;
  var MAX_SECTION_WORDS = 200;
  var MIN_SECTION_WORDS = 3;

  var COSINE_FLOOR = 0.15;
  var COSINE_CEILING = 0.65;

  var GROUP_WEIGHTS = { summary: 0.2, experience: 0.4, skills: 0.25, projects: 0.15 };

  var LOW_BELOW = 40;
  var HIGH_ABOVE = 70;

  var loading = null;
  var listeners = [];

  function emit(info) {
    listeners.slice().forEach(function (fn) { try { fn(info); } catch (e) {} });
  }

  function withTimeout(promise, ms, message) {
    var timer;
    var timeout = new Promise(function (resolve, reject) {
      timer = setTimeout(function () { reject(new Error(message)); }, ms);
    });
    return Promise.race([promise, timeout]).then(
      function (value) { clearTimeout(timer); return value; },
      function (error) { clearTimeout(timer); throw error; }
    );
  }

  function createProgressTracker() {
    var files = {};
    var best = 0;
    return function track(event) {
      if (!event || !event.file) return null;
      if (event.status === "progress" && event.total > 0) {
        files[event.file] = { loaded: event.loaded, total: event.total };
      } else if (event.status === "done" && files[event.file]) {
        files[event.file].loaded = files[event.file].total;
      } else {
        return null;
      }
      var loaded = 0, total = 0;
      Object.keys(files).forEach(function (name) { loaded += files[name].loaded; total += files[name].total; });
      total = Math.max(total, EXPECTED_DOWNLOAD_BYTES);
      best = Math.max(best, Math.min(99, (loaded / total) * 100));
      return { percent: best, loaded: Math.min(loaded, total), total: total };
    };
  }

  function nextTick() { return new Promise(function (resolve) { setTimeout(resolve, 0); }); }

  function load(options) {
    options = options || {};
    if (options.onProgress) listeners.push(options.onProgress);
    if (!loading) {
      loading = run(options).then(
        function (embed) { listeners = []; return embed; },
        function (error) { loading = null; listeners = []; throw error; }
      );
    }
    return loading;
  }

  function run(options) {
    var importer = options.importer || function (url) { return import(url); };
    var stallMs = options.stallMs || STALL_MS;

    emit({ phase: "library", percent: null });

    return withTimeout(
      Promise.resolve().then(function () { return importer(LIBRARY_URL); }),
      options.importTimeoutMs || IMPORT_TIMEOUT_MS,
      "Couldn't reach the library CDN"
    ).then(function (lib) {
      if (!lib || typeof lib.pipeline !== "function") throw new Error("The library didn't load correctly");
      if (lib.env) lib.env.allowLocalModels = false;

      var track = createProgressTracker();
      var stallTimer, rejectStall;
      var stalled = new Promise(function (resolve, reject) { rejectStall = reject; });
      function arm() {
        clearTimeout(stallTimer);
        stallTimer = setTimeout(function () { rejectStall(new Error("The model download stalled")); }, stallMs);
      }
      arm();

      var creating = lib.pipeline("feature-extraction", MODEL_ID, {
        progress_callback: function (event) {
          arm();
          var p = track(event);
          if (p) emit({ phase: "download", percent: p.percent, loaded: p.loaded, total: p.total });
        }
      });

      return Promise.race([creating, stalled]).then(
        function (extractor) { clearTimeout(stallTimer); return extractor; },
        function (error) { clearTimeout(stallTimer); throw error; }
      );
    }).then(function (extractor) {
      emit({ phase: "ready", percent: 100 });
      return makeEmbedder(extractor);
    });
  }

  function makeEmbedder(extractor) {
    return function embed(texts) {
      var out = [];
      var index = 0;
      function nextBatch() {
        if (index >= texts.length) return Promise.resolve(out);
        var batch = texts.slice(index, index + BATCH_SIZE);
        index += BATCH_SIZE;
        return extractor(batch, { pooling: "mean", normalize: true }).then(function (tensor) {
          tensor.tolist().forEach(function (row) { out.push(row); });
          return nextTick().then(nextBatch);
        });
      }
      return nextBatch();
    };
  }

  function wordCount(text) { return text.split(/\s+/).filter(Boolean).length; }

  function clipWords(text, max) {
    var words = text.split(/\s+/).filter(Boolean);
    return words.length > max ? words.slice(0, max).join(" ") : words.join(" ");
  }

  function chunkJob(jobText) {
    var lines = String(jobText || "")
      .split(/[\n\r]+/)
      .map(function (line) { return line.replace(/^[\s\-*•●▪>]+/, "").trim(); })
      .filter(Boolean);

    var chunks = [], current = [], size = 0;
    function flush() {
      if (current.length) chunks.push(current.join(". ").replace(/\.\s*\./g, "."));
      current = []; size = 0;
    }
    lines.forEach(function (line) {
      var pieces = [];
      if (wordCount(line) > JOB_CHUNK_WORDS * 1.5) {
        var words = line.split(/\s+/);
        for (var i = 0; i < words.length; i += JOB_CHUNK_WORDS) pieces.push(words.slice(i, i + JOB_CHUNK_WORDS).join(" "));
      } else {
        pieces.push(line);
      }
      pieces.forEach(function (piece) {
        var n = wordCount(piece);
        if (size && size + n > JOB_CHUNK_WORDS) flush();
        current.push(piece.replace(/[.\s]+$/, ""));
        size += n;
      });
    });
    flush();
    return chunks.filter(function (chunk) { return wordCount(chunk) >= MIN_SECTION_WORDS; });
  }

  function lineList(text) {
    return String(text || "").split(/[\n\r]+/).map(function (s) { return s.trim().replace(/[.\s]+$/, ""); }).filter(Boolean);
  }

  function buildSections(resume) {
    resume = resume || {};
    var sections = [];
    function add(group, label, parts, minWords) {
      var text = clipWords(parts.filter(function (p) { return p && String(p).trim(); }).join(". "), MAX_SECTION_WORDS);
      if (wordCount(text) >= (minWords || MIN_SECTION_WORDS)) sections.push({ group: group, label: label, text: text });
    }

    add("summary", "Summary", [resume.title, resume.summary]);

    (resume.experience || []).forEach(function (e, i) {
      var who = [e.role, e.company].filter(Boolean).join(" · ");
      add("experience", "Experience: " + (who || "entry " + (i + 1)), [e.role && e.company ? e.role + " at " + e.company : e.role || e.company].concat(lineList(e.bullets)));
    });

    var skills = (resume.skills || []).filter(Boolean);
    if (skills.length) add("skills", "Skills", [skills.join(", ")], 1);

    (resume.projects || []).forEach(function (p, i) {
      add("projects", "Project: " + (p.name || "entry " + (i + 1)), [p.name, p.description]);
    });

    return sections;
  }

  var CACHE_LIMIT = 400;

  function createCache() { return new Map(); }

  function embedAll(embed, texts, cache) {
    var missing = [];
    texts.forEach(function (t) { if (!cache.has(t) && missing.indexOf(t) < 0) missing.push(t); });
    var work = missing.length ? Promise.resolve(embed(missing)) : Promise.resolve([]);
    return work.then(function (vectors) {
      if (vectors.length !== missing.length) throw new Error("The model returned an unexpected result");
      if (cache.size > CACHE_LIMIT) cache.clear();
      missing.forEach(function (t, i) { cache.set(t, vectors[i]); });
      return texts.map(function (t) { return cache.get(t); });
    });
  }

  function cosine(a, b) {
    var dot = 0, na = 0, nb = 0;
    for (var i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
    return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
  }

  function toScore(similarity) {
    var t = (similarity - COSINE_FLOOR) / (COSINE_CEILING - COSINE_FLOOR);
    return Math.round(Math.max(0, Math.min(1, t)) * 100);
  }

  function bandFor(score) {
    if (root.ResumeMatcher && root.ResumeMatcher.bandFor) return root.ResumeMatcher.bandFor(score);
    return score < LOW_BELOW ? "low" : score > HIGH_ABOVE ? "high" : "mid";
  }

  function preview(text) {
    var clean = String(text || "").replace(/\s+/g, " ").trim();
    return clean.length > 90 ? clean.slice(0, 87).replace(/\s+\S*$/, "") + "…" : clean;
  }

  function fail(code, message) { return { ok: false, error: { code: code, message: message } }; }

  function analyze(embed, resume, jobText, cache) {
    cache = cache || createCache();
    var sections = buildSections(resume);
    var chunks = chunkJob(jobText);
    if (!sections.length) return Promise.resolve(fail("empty-resume", "Your resume is nearly empty. Add a summary, experience or skills first."));
    if (!chunks.length) return Promise.resolve(fail("short-job", "That job description is too short to compare."));

    var texts = chunks.concat(sections.map(function (s) { return s.text; }));
    return embedAll(embed, texts, cache).then(function (vectors) {
      var jobVectors = vectors.slice(0, chunks.length);
      var sectionVectors = vectors.slice(chunks.length);

      var scored = sections.map(function (section, i) {
        var best = -1, bestIndex = 0;
        jobVectors.forEach(function (jv, j) {
          var sim = cosine(sectionVectors[i], jv);
          if (sim > best) { best = sim; bestIndex = j; }
        });
        return {
          group: section.group,
          label: section.label,
          similarity: Math.round(best * 10000) / 10000,
          score: toScore(best),
          closest: preview(chunks[bestIndex])
        };
      });

      var groups = Object.keys(GROUP_WEIGHTS).map(function (name) {
        var items = scored.filter(function (s) { return s.group === name; });
        if (!items.length) return null;
        var mean = items.reduce(function (sum, s) { return sum + s.score; }, 0) / items.length;
        return { group: name, score: Math.round(mean), weight: GROUP_WEIGHTS[name] };
      }).filter(Boolean);

      var weightSum = groups.reduce(function (sum, g) { return sum + g.weight; }, 0);
      var overall = Math.round(groups.reduce(function (sum, g) { return sum + g.score * g.weight; }, 0) / weightSum);

      return { ok: true, score: overall, band: bandFor(overall), sections: scored, groups: groups, chunks: chunks.length, model: MODEL_ID };
    });
  }

  function explain(keywordScore, semanticScore) {
    var diff = semanticScore - keywordScore;
    if (diff >= 12) return "Semantic is higher: your resume says similar things in different words, which exact keyword matching can't see.";
    if (diff <= -12) return "Keywords are higher: many exact words match, but the overall meaning of your sections sits further from the posting.";
    return "Both methods roughly agree on how well your resume fits.";
  }

  var api = {
    load: load,
    analyze: analyze,
    explain: explain,
    createCache: createCache,
    chunkJob: chunkJob,
    buildSections: buildSections,
    cosine: cosine,
    toScore: toScore,
    MODEL_ID: MODEL_ID,
    LIBRARY_URL: LIBRARY_URL,
    _reset: function () { loading = null; listeners = []; }
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ResumeSemantic = api;
})(typeof window !== "undefined" ? window : this);
export const ResumeSemantic = globalThis.ResumeSemantic;
