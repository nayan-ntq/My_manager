export const QTYPES = { mcq: "MCQ", short: "Short answer", long: "Long answer", case: "Case-based", fill: "Fill in the blank", truefalse: "True / False" };
export const DIFFS = { easy: "Easy", medium: "Medium", hard: "Hard" };

/** Same rule as the database: lower case, spaces collapsed. Used to spot duplicates. */
export const normKey = (s) => String(s || "").replace(/\s+/g, " ").trim().toLowerCase();

const TYPE_ALIASES = {
  mcq: "mcq", "multiple choice": "mcq", short: "short", "short answer": "short", sa: "short",
  long: "long", "long answer": "long", la: "long", case: "case", "case based": "case", "case-based": "case",
  fill: "fill", "fill in the blank": "fill", "fill in the blanks": "fill",
  truefalse: "truefalse", "true/false": "truefalse", "true false": "truefalse", tf: "truefalse",
};
const DIFF_ALIASES = { easy: "easy", e: "easy", medium: "medium", m: "medium", med: "medium", hard: "hard", h: "hard", difficult: "hard" };
const HEADER_ALIASES = {
  question_text: "question", text: "question", type: "type", question_type: "type", chapter_no: "chapter_number",
  chapter_num: "chapter_number", level: "difficulty", mark: "marks",
};

/** Reads CSV text into rows of cells. Handles quotes, "" escapes, commas and new lines inside quotes. */
export function parseCsvText(text) {
  const s = String(text || "").replace(/^\uFEFF/, "");
  const firstLine = s.split(/\r?\n/)[0] || "";
  const delim = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ";" : ",";
  const rows = [];
  let row = [], cur = "", inQ = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQ) {
      if (ch === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
      else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === delim) { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cur); cur = ""; rows.push(row); row = [];
    } else cur += ch;
  }
  if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** Turns CSV text into question rows ready for the database, plus a list of problems. */
export function parseQuestions(text) {
  const cells = parseCsvText(text);
  if (cells.length < 2) return { rows: [], errors: [{ line: 1, msg: "The file has no question rows" }] };
  const headers = cells[0].map((h) => {
    const k = h.trim().toLowerCase().replace(/[\s-]+/g, "_");
    return HEADER_ALIASES[k] || k;
  });
  if (!headers.includes("question")) return { rows: [], errors: [{ line: 1, msg: 'The first row must include a "question" column' }] };

  const rows = [], errors = [];
  cells.slice(1).forEach((c, idx) => {
    const line = idx + 2;
    const get = (k) => {
      const i = headers.indexOf(k);
      return i >= 0 ? (c[i] || "").trim() : "";
    };
    const question = get("question");
    if (!question) { errors.push({ line, msg: "Empty question" }); return; }

    const type = TYPE_ALIASES[get("type").toLowerCase().replace(/_/g, " ")] || (get("type") ? null : "short");
    if (!type) { errors.push({ line, msg: `Unknown type "${get("type")}"` }); return; }
    const difficulty = get("difficulty") ? DIFF_ALIASES[get("difficulty").toLowerCase()] : "medium";
    if (!difficulty) { errors.push({ line, msg: `Unknown difficulty "${get("difficulty")}"` }); return; }
    const marks = get("marks") === "" ? 1 : Number(get("marks"));
    if (!(marks > 0)) { errors.push({ line, msg: `Marks must be a number above 0 (found "${get("marks")}")` }); return; }

    let options = [];
    let answer = get("answer");
    if (type === "mcq") {
      options = ["option_a", "option_b", "option_c", "option_d"].map(get);
      while (options.length && !options[options.length - 1]) options.pop();
      if (options.length < 2 || options.some((o) => !o)) { errors.push({ line, msg: "An MCQ needs at least two options, filled in order (option_a, option_b ...)" }); return; }
      const letter = answer.replace(/[()\s.]/g, "").replace(/^option/i, "").toLowerCase();
      const byLetter = "abcd".indexOf(letter.slice(0, 1));
      const byText = options.findIndex((o) => normKey(o) === normKey(answer));
      const pick = letter.length === 1 && byLetter >= 0 && byLetter < options.length ? byLetter : byText;
      if (pick < 0) { errors.push({ line, msg: "The MCQ answer must be a, b, c or d" }); return; }
      answer = "abcd"[pick];
    } else if (type === "truefalse") {
      const a = answer.toLowerCase();
      if (a === "true" || a === "t") answer = "True";
      else if (a === "false" || a === "f") answer = "False";
      else { errors.push({ line, msg: "A true/false answer must be True or False" }); return; }
    }

    rows.push({
      line, chapter_number: get("chapter_number"), chapter: get("chapter"), concept: get("concept"),
      type, marks, difficulty, question, options, answer, solution: get("solution"), source: get("source"),
      tags: get("tags").split(/[;|]/).map((t) => t.trim()).filter(Boolean),
    });
  });
  return { rows, errors };
}

const q = (v) => (/[",\n\r]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
export function templateCsv() {
  const head = ["chapter_number", "chapter", "concept", "type", "marks", "difficulty", "question", "option_a", "option_b", "option_c", "option_d", "answer", "solution", "source", "tags"];
  const rows = [
    ["8", "Rational Numbers", "Addition of rational numbers", "mcq", "1", "easy", "What is $\\frac{1}{2}+\\frac{1}{4}$?", "$\\frac{1}{4}$", "$\\frac{3}{4}$", "$\\frac{2}{6}$", "1", "b", "$\\frac{1}{2}+\\frac{1}{4}=\\frac{2}{4}+\\frac{1}{4}=\\frac{3}{4}$", "Ex 8.1", "fractions;add"],
    ["8", "Rational Numbers", "Additive inverse", "short", "2", "medium", "State the additive inverse of $-\\frac{5}{7}$.", "", "", "", "", "$\\frac{5}{7}$", "The additive inverse of $a$ is $-a$, so it is $\\frac{5}{7}$.", "Ex 8.1 Q3", ""],
  ];
  return "\uFEFF" + [head, ...rows].map((r) => r.map(q).join(",")).join("\r\n");
}
export function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([templateCsv()], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = "question_bank_template.csv";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
