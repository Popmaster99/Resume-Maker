export const sameText = (a, b) =>
  String(a).replace(/\s+/g, " ").trim().toLowerCase() ===
  String(b).replace(/\s+/g, " ").trim().toLowerCase();

const wordKey = (word) => word.toLowerCase().replace(/[^\p{L}\p{N}%+#]/gu, "");

export const wordLines = (text) =>
  String(text || "")
    .split("\n")
    .map((line) => line.trim().replace(/^[-•*]\s+/, ""))
    .filter(Boolean)
    .map((line) => line.split(/\s+/));

function diffFlags(a, b) {
  const n = a.length;
  const m = b.length;
  const aChanged = new Array(n).fill(true);
  const bChanged = new Array(m).fill(true);
  if (n * m > 1500000) return { aChanged, bChanged };
  const x = a.map(wordKey);
  const y = b.map(wordKey);
  const table = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i][j] = x[i] === y[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      aChanged[i] = bChanged[j] = false;
      i++;
      j++;
    } else if (table[i + 1][j] >= table[i][j + 1]) i++;
    else j++;
  }
  return { aChanged, bChanged };
}

function toTokenLines(lines, flags) {
  let index = 0;
  return lines.map((words) => words.map((word) => ({ text: word, changed: flags[index++] })));
}

/** Returns both sides as arrays of token lines, each token { text, changed }. */
export function diffText(original, tailored) {
  const a = wordLines(original);
  const b = wordLines(tailored);
  const { aChanged, bChanged } = diffFlags(a.flat(), b.flat());
  return { left: toTokenLines(a, aChanged), right: toTokenLines(b, bChanged) };
}
