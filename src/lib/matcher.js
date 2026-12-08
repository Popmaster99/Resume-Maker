(function (root) {
  "use strict";

  var TOP_KEYWORDS = 15;
  var MAX_CHARS = 30000;
  var MIN_TERMS = 8;

  var COSINE_FLOOR = 0.03;
  var COSINE_CEILING = 0.55;

  var LOW_BELOW = 40;
  var HIGH_ABOVE = 70;

  var STOP_WORDS = toSet((
    "a about above after again against all also am an and any are as at be because been before being " +
    "below between both but by can could did do does doing down during each few for from further had has " +
    "have having he her here hers him his how i if in into is it its itself just me more most my no nor not " +
    "now of off on once only or other our ours out over own same she should so some such than that the their " +
    "theirs them then there these they this those through to too under until up us very was we were what " +
    "when where which while who whom why will with would you your yours yourself " +
    "ability able across apply bonus candidate candidates company etc excellent experience experienced " +
    "good great help helps include includes including job join like looking must need needs new opportunity " +
    "plus position preferred related relevant required requirement requirements responsibilities " +
    "responsibility responsible role roles skill skills strong team teams understanding knowledge use used " +
    "using well work working year years within ensure highly proven"
  ).split(" "));

  var TECH_REWRITES = [
    [/c\+\+/g, " cpp "],
    [/c#/g, " csharp "],
    [/f#/g, " fsharp "],
    [/\.net\b/g, " dotnet "],
    [/\b([a-z0-9]+)\.js\b/g, " $1js "],
    [/\bend[\s-]to[\s-]end\b/g, " endtoend "],
    [/\b(front|back)[\s-]end\b/g, " $1end "],
    [/\bci\s*\/\s*cd\b/g, " cicd "],
    [/\bui\s*\/\s*ux\b/g, " ui ux "]
  ];

  var DISPLAY_NAMES = { cpp: "C++", csharp: "C#", fsharp: "F#", dotnet: ".NET", cicd: "CI/CD" };

  function toSet(list) {
    var set = Object.create(null);
    for (var i = 0; i < list.length; i++) set[list[i]] = true;
    return set;
  }

  function normalize(text) {
    var out = String(text || "").slice(0, MAX_CHARS).toLowerCase();
    out = out.replace(/[‘’']/g, "");
    for (var i = 0; i < TECH_REWRITES.length; i++) out = out.replace(TECH_REWRITES[i][0], TECH_REWRITES[i][1]);
    return out;
  }

  function tokenize(text) {
    var words = normalize(text).match(/[a-z0-9]+/g) || [];
    var tokens = [];
    for (var i = 0; i < words.length; i++) {
      var word = words[i];
      if (word.length < 2) continue;
      if (/^[0-9]+$/.test(word)) continue;
      if (STOP_WORDS[word]) continue;
      tokens.push({ stem: stem(word), word: word });
    }
    return tokens;
  }

  var STEP2 = {
    ational: "ate", tional: "tion", enci: "ence", anci: "ance", izer: "ize", bli: "ble", alli: "al",
    entli: "ent", eli: "e", ousli: "ous", ization: "ize", ation: "ate", ator: "ate", alism: "al",
    iveness: "ive", fulness: "ful", ousness: "ous", aliti: "al", iviti: "ive", biliti: "ble", logi: "log"
  };
  var STEP3 = { icate: "ic", ative: "", alize: "al", iciti: "ic", ical: "ic", ful: "", ness: "" };

  var c = "[^aeiou]", v = "[aeiouy]";
  var C = c + "[^aeiouy]*", V = v + "[aeiou]*";
  var RE_MGR0 = new RegExp("^(" + C + ")?" + V + C);
  var RE_MEQ1 = new RegExp("^(" + C + ")?" + V + C + "(" + V + ")?$");
  var RE_MGR1 = new RegExp("^(" + C + ")?" + V + C + V + C);
  var RE_HAS_VOWEL = new RegExp("^(" + C + ")?" + v);
  var RE_CVC = new RegExp("^" + C + v + "[^aeiouwxy]$");
  var RE_DOUBLE = /([^aeiouylsz])\1$/;

  function stem(w) {
    if (w.length < 3 || /[0-9]/.test(w)) return w;

    var firstChar = w.charAt(0);
    if (firstChar === "y") w = "Y" + w.slice(1);

    var m, base;

    if (/^(.+?)(ss|i)es$/.test(w)) w = w.replace(/^(.+?)(ss|i)es$/, "$1$2");
    else if (/^(.+?)([^s])s$/.test(w)) w = w.replace(/^(.+?)([^s])s$/, "$1$2");

    if ((m = /^(.+?)eed$/.exec(w))) {
      if (RE_MGR0.test(m[1])) w = m[1].slice(0, -1);
    } else if ((m = /^(.+?)(ed|ing)$/.exec(w)) && RE_HAS_VOWEL.test(m[1])) {
      w = m[1];
      if (/(at|bl|iz)$/.test(w)) w += "e";
      else if (RE_DOUBLE.test(w)) w = w.slice(0, -1);
      else if (RE_CVC.test(w)) w += "e";
    }

    if ((m = /^(.+?)y$/.exec(w)) && RE_HAS_VOWEL.test(m[1])) w = m[1] + "i";

    if ((m = /^(.+?)(ational|tional|enci|anci|izer|bli|alli|entli|eli|ousli|ization|ation|ator|alism|iveness|fulness|ousness|aliti|iviti|biliti|logi)$/.exec(w)) &&
        RE_MGR0.test(m[1])) {
      w = m[1] + STEP2[m[2]];
    }

    if ((m = /^(.+?)(icate|ative|alize|iciti|ical|ful|ness)$/.exec(w)) && RE_MGR0.test(m[1])) {
      w = m[1] + STEP3[m[2]];
    }

    if ((m = /^(.+?)(al|ance|ence|er|ic|able|ible|ant|ement|ment|ent|ou|ism|ate|iti|ous|ive|ize)$/.exec(w))) {
      if (RE_MGR1.test(m[1])) w = m[1];
    } else if ((m = /^(.+?)(s|t)(ion)$/.exec(w))) {
      base = m[1] + m[2];
      if (RE_MGR1.test(base)) w = base;
    }

    if ((m = /^(.+?)e$/.exec(w))) {
      if (RE_MGR1.test(m[1]) || (RE_MEQ1.test(m[1]) && !RE_CVC.test(m[1]))) w = m[1];
    }
    if (/ll$/.test(w) && RE_MGR1.test(w)) w = w.slice(0, -1);

    if (firstChar === "y") w = "y" + w.slice(1);
    return w;
  }

  function splitPassages(text) {
    return String(text || "")
      .slice(0, MAX_CHARS)
      .split(/[\n\r]+|(?<=[.!?;])\s+|[•●▪‣]/)
      .map(function (part) { return part.trim(); })
      .filter(function (part) { return part.length > 0; });
  }

  function countTerms(tokens) {
    var counts = Object.create(null);
    for (var i = 0; i < tokens.length; i++) counts[tokens[i].stem] = (counts[tokens[i].stem] || 0) + 1;
    return counts;
  }

  function buildIdf(passageTokens) {
    var docFreq = Object.create(null);
    passageTokens.forEach(function (tokens) {
      var seen = Object.create(null);
      tokens.forEach(function (t) {
        if (!seen[t.stem]) { seen[t.stem] = true; docFreq[t.stem] = (docFreq[t.stem] || 0) + 1; }
      });
    });
    var n = passageTokens.length;
    var idf = Object.create(null);
    Object.keys(docFreq).forEach(function (term) {
      idf[term] = Math.log((n + 1) / (docFreq[term] + 1)) + 1;
    });
    return idf;
  }

  function tfidfVector(counts, idf) {
    var vector = Object.create(null);
    Object.keys(counts).forEach(function (term) {
      vector[term] = (1 + Math.log(counts[term])) * (idf[term] || 1);
    });
    return vector;
  }

  function cosineSimilarity(a, b) {
    var dot = 0, normA = 0, normB = 0, term;
    for (term in a) normA += a[term] * a[term];
    for (term in b) {
      normB += b[term] * b[term];
      if (a[term]) dot += a[term] * b[term];
    }
    if (normA === 0 || normB === 0) return 0;
    return dot / (Math.sqrt(normA) * Math.sqrt(normB));
  }

  function toScore(cosine) {
    var t = (cosine - COSINE_FLOOR) / (COSINE_CEILING - COSINE_FLOOR);
    t = Math.max(0, Math.min(1, t));
    var eased = t * t * (3 - 2 * t) * 0.35 + t * 0.65;
    return Math.round(eased * 100);
  }

  function bandFor(score) {
    if (score < LOW_BELOW) return "low";
    if (score > HIGH_ABOVE) return "high";
    return "mid";
  }

  function displayName(word) {
    if (DISPLAY_NAMES[word]) return DISPLAY_NAMES[word];
    if (/^[a-z0-9]{2,}js$/.test(word) && word !== "javascript" && word.length > 4) return word.slice(0, -2) + ".js";
    return word;
  }

  function extractKeywords(jobPassageTokens, jobCounts, resumeCounts) {
    var idf = buildIdf(jobPassageTokens);

    var forms = Object.create(null), firstSeen = Object.create(null), order = 0;
    jobPassageTokens.forEach(function (tokens) {
      tokens.forEach(function (t) {
        var f = forms[t.stem] || (forms[t.stem] = Object.create(null));
        f[t.word] = (f[t.word] || 0) + 1;
        if (firstSeen[t.stem] === undefined) firstSeen[t.stem] = order++;
      });
    });

    var ranked = Object.keys(jobCounts).map(function (term) {
      return { stem: term, weight: (1 + Math.log(jobCounts[term])) * idf[term] };
    });

    ranked.sort(function (x, y) {
      return (y.weight - x.weight) || (firstSeen[x.stem] - firstSeen[y.stem]);
    });

    return ranked.slice(0, TOP_KEYWORDS).map(function (item) {
      var best = Object.keys(forms[item.stem]).sort(function (p, q) {
        return (forms[item.stem][q] - forms[item.stem][p]) || (p < q ? -1 : 1);
      })[0];
      var count = resumeCounts[item.stem] || 0;
      return { term: displayName(best), stem: item.stem, found: count > 0, count: count, weight: round(item.weight, 3) };
    });
  }

  function round(n, places) {
    var p = Math.pow(10, places);
    return Math.round(n * p) / p;
  }

  function verdictFor(score, coverage, keywordTotal) {
    var band = bandFor(score);
    var strongCoverage = keywordTotal === 0 || coverage >= 0.8;
    var okCoverage = coverage >= 0.5;

    if (band === "high") {
      return strongCoverage
        ? "Strong match. Your resume covers the key requirements."
        : "Good match, add a few more keywords.";
    }
    if (band === "mid") {
      return okCoverage
        ? "Decent match. Work the missing keywords into your experience."
        : "Partial match. Tailor your summary and skills to this role.";
    }
    return okCoverage
      ? "Low overall match. Rewrite your bullets in the job's own wording."
      : "Low match. This role asks for skills your resume doesn't show yet.";
  }

  var RANGE_RE = /(?:front|back)[\s-]end|end[\s-]to[\s-]end|ci\s*\/\s*cd|c\+\+|c#|f#|\.net\b|[a-z0-9]+\.js\b|[a-z0-9]+/gi;

  function rangeToken(raw) {
    var w = raw.toLowerCase();
    if (w === "c++") return "cpp";
    if (w === "c#") return "csharp";
    if (w === "f#") return "fsharp";
    if (w === ".net") return "dotnet";
    if (/^(front|back)[\s-]end$/.test(w)) return w.replace(/[\s-]/, "");
    if (/^end[\s-]to[\s-]end$/.test(w)) return "endtoend";
    if (/^ci\s*\/\s*cd$/.test(w)) return "cicd";
    if (/\.js$/.test(w)) return w.replace(".", "");
    return w;
  }

  function matchRanges(text, stemSet) {
    var ranges = [], m;
    RANGE_RE.lastIndex = 0;
    while ((m = RANGE_RE.exec(String(text || "")))) {
      var word = rangeToken(m[0]);
      if (word.length < 2 || STOP_WORDS[word]) continue;
      if (stemSet[stem(word)]) ranges.push([m.index, m.index + m[0].length]);
    }
    return ranges;
  }

  var MAX_TIPS = 3;

  function tips(sections, jobText, analysis) {
    if (!analysis || !analysis.ok) return [];
    var found = [];
    var keywordStems = Object.create(null);
    analysis.keywords.forEach(function (k) { keywordStems[k.stem] = true; });

    function keywordHits(text) {
      var seen = Object.create(null), n = 0;
      tokenize(text).forEach(function (t) {
        if (keywordStems[t.stem] && !seen[t.stem]) { seen[t.stem] = true; n++; }
      });
      return n;
    }
    function examples(list) {
      return list.slice(0, 3).map(function (k) { return k.term; }).join(", ");
    }
    var suggest = examples(analysis.missing.length ? analysis.missing : analysis.keywords);

    var summary = String(sections.summary || "").trim();
    var bullets = (sections.bullets || []).filter(function (b) { return String(b).trim(); });
    var skills = sections.skills || [];

    if (!summary) {
      found.push({ id: "summary-empty", text: "Your summary is empty. Add two or three lines that mention skills the job asks for, such as " + suggest + "." });
    } else if (keywordHits(summary) === 0) {
      found.push({ id: "summary-keywords", text: "Your summary doesn't mention any of the job's top keywords. Work in a couple that apply to you, such as " + suggest + "." });
    }

    if (!bullets.length) {
      found.push({ id: "no-bullets", text: "Your experience has no bullet points yet. Describe what you achieved in each role." });
    } else {
      var withNumbers = bullets.filter(function (b) { return /\d/.test(b); }).length;
      if (withNumbers === 0) {
        found.push({ id: "no-numbers", text: "No numbers found in your experience bullets. Add results like percentages, revenue, time saved or team size." });
      } else if (bullets.length >= 4 && withNumbers / bullets.length < 0.25) {
        found.push({ id: "few-numbers", text: "Only " + withNumbers + " of " + bullets.length + " experience bullets include a number. Quantify more of your results." });
      }
    }

    var firstLine = String(jobText || "").split(/[\n\r]+/).map(function (l) { return l.trim(); }).filter(Boolean)[0] || "";
    var looksLikeTitle = firstLine && firstLine.split(/\s+/).length <= 6 && !/[.:,;!?]/.test(firstLine);
    if (looksLikeTitle) {
      var titleStems = tokenize(firstLine).map(function (t) { return t.stem; });
      var headline = String(sections.title || "").trim();
      var headlineStems = Object.create(null);
      tokenize(headline).forEach(function (t) { headlineStems[t.stem] = true; });
      var overlap = titleStems.some(function (st) { return headlineStems[st]; });
      if (titleStems.length && !overlap) {
        found.push({
          id: "headline",
          text: headline
            ? "Your headline (“" + headline + "”) doesn't echo the job title “" + firstLine + "”. Mirror it if it honestly fits."
            : "Add a headline that echoes the job title “" + firstLine + "” if it honestly fits."
        });
      }
    }

    if (analysis.missing.length && skills.length && keywordHits(skills.join("\n")) === 0) {
      found.push({ id: "skills-keywords", text: "None of the job's top keywords appear in your Skills list. Add the ones you genuinely have, such as " + suggest + "." });
    } else if (skills.length < 5) {
      found.push({ id: "skills-short", text: "Your Skills list is short (" + skills.length + "). Aim for 8 to 12 skills relevant to this role." });
    }

    var weak = bullets.filter(function (b) {
      return /^\s*(responsible for|worked on|helped|assisted|involved in|duties included|tasked with)\b/i.test(b);
    });
    if (weak.length) {
      found.push({ id: "weak-verbs", text: weak.length + " experience " + (weak.length === 1 ? "bullet starts" : "bullets start") + " with a weak phrase like \u201cresponsible for\u201d. Lead with a strong verb such as built, led or reduced." });
    }

    if (bullets.length >= 3) {
      var inBullets = keywordHits(bullets.join("\n"));
      if (inBullets < 3) {
        found.push({ id: "bullet-keywords", text: "Your experience bullets use only " + inBullets + " of the job's top keywords. Weave more into your achievements, where they're true." });
      }
    }

    var summaryWords = summary ? summary.split(/\s+/).length : 0;
    if (summaryWords > 70) {
      found.push({ id: "summary-long", text: "Your summary is long (" + summaryWords + " words). Aim for two to four lines." });
    } else if (summary && summaryWords < 12) {
      found.push({ id: "summary-short", text: "Your summary is very short (" + summaryWords + " words). Use two to four lines to show your focus." });
    }

    if (analysis.missing.length) {
      found.push({ id: "missing", text: "Missing from your resume: " + examples(analysis.missing) + ". Add them where they truthfully apply." });
    }

    if (analysis.keywords.length && analysis.coverage < 0.5) {
      found.push({ id: "coverage", text: "Only " + analysis.matched.length + " of " + analysis.keywords.length + " top keywords appear in your resume. Use the job's wording where it's true." });
    }

    return found.slice(0, MAX_TIPS);
  }

  function analyze(resumeText, jobText) {
    var resumePassages = splitPassages(resumeText).map(tokenize).filter(hasTokens);
    var jobPassages = splitPassages(jobText).map(tokenize).filter(hasTokens);

    var resumeTokens = flatten(resumePassages);
    var jobTokens = flatten(jobPassages);

    if (resumeTokens.length < MIN_TERMS) {
      return fail("empty-resume", "Your resume is nearly empty. Fill in the builder first (or load the sample data), then analyze.");
    }
    if (jobTokens.length < MIN_TERMS) {
      return fail("short-job", "That job description is too short to compare. Paste the full posting, or at least a few lines.");
    }

    var resumeCounts = countTerms(resumeTokens);
    var jobCounts = countTerms(jobTokens);
    var idf = buildIdf(resumePassages.concat(jobPassages));
    var resumeVector = tfidfVector(resumeCounts, idf);
    var jobVector = tfidfVector(jobCounts, idf);

    var cosine = cosineSimilarity(resumeVector, jobVector);
    var score = toScore(cosine);

    var keywords = extractKeywords(jobPassages, jobCounts, resumeCounts);
    var matched = keywords.filter(function (k) { return k.found; });
    var missing = keywords.filter(function (k) { return !k.found; });
    var coverage = keywords.length ? matched.length / keywords.length : 0;

    return {
      ok: true,
      score: score,
      band: bandFor(score),
      verdict: verdictFor(score, coverage, keywords.length),
      cosine: round(cosine, 4),
      coverage: round(coverage, 4),
      keywords: keywords,
      matched: matched,
      missing: missing,
      stats: { resumeTerms: resumeTokens.length, jobTerms: jobTokens.length, passages: resumePassages.length + jobPassages.length }
    };
  }

  function hasTokens(tokens) { return tokens.length > 0; }
  function flatten(lists) { return [].concat.apply([], lists); }
  function fail(code, message) { return { ok: false, error: { code: code, message: message } }; }

  var api = {
    analyze: analyze,
    tokenize: tokenize,
    matchRanges: matchRanges,
    tips: tips,
    stem: stem,
    toScore: toScore,
    bandFor: bandFor,
    cosineSimilarity: cosineSimilarity,
    LOW_BELOW: LOW_BELOW,
    HIGH_ABOVE: HIGH_ABOVE
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ResumeMatcher = api;
})(typeof window !== "undefined" ? window : this);
export const ResumeMatcher = globalThis.ResumeMatcher;
