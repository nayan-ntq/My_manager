export const DEFAULT_ROW = { label: "Part A", q_type: "", count: 5, marks: 1, easy: 0, medium: 0, hard: 0, chapters: [] };

export function rowTotals(rows) {
  const r = rows || [];
  return { count: r.reduce((n, x) => n + (Number(x.count) || 0), 0), marks: r.reduce((n, x) => n + (Number(x.count) || 0) * (Number(x.marks) || 0), 0) };
}

const shuffle = (a) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
};

/** Picks approved questions to fill every pattern row. Prefers matching marks, then questions
 *  not used before in papers or the plan. Never uses a question twice in one paper. */
export function autofill(rows, questions, usage, planCodes) {
  const use = Object.fromEntries((usage || []).map((u) => [u.question_id, u.uses]));
  const chosen = new Set();
  const items = [], gaps = [];
  let offMarks = 0;
  for (const row of rows) {
    const need = Number(row.count) || 0;
    const pool = questions.filter((x) => x.status === "approved"
      && (!row.q_type || x.q_type === row.q_type)
      && (!(row.chapters || []).length || row.chapters.includes(`${x.chapter_number || ""}|${x.chapter || ""}`)));
    const rank = (x) => (row.marks && Number(x.marks) !== Number(row.marks) ? 1000 : 0) + (use[x.id] || 0) * 10 + (planCodes.has(x.code) ? 5 : 0);
    const take = (list, n) => {
      const got = shuffle(list.filter((x) => !chosen.has(x.id))).sort((a, b) => rank(a) - rank(b)).slice(0, n);
      got.forEach((x) => chosen.add(x.id));
      return got;
    };
    let got = [];
    for (const d of ["easy", "medium", "hard"]) {
      const n = Math.min(Number(row[d]) || 0, need - got.length);
      if (n > 0) got = got.concat(take(pool.filter((x) => x.difficulty === d), n));
    }
    if (got.length < need) got = got.concat(take(pool, need - got.length));
    offMarks += got.filter((x) => row.marks && Number(x.marks) !== Number(row.marks)).length;
    items.push(...got.map((x) => ({ question_id: x.id, section: row.label })));
    if (got.length < need) gaps.push({ label: row.label, need, got: got.length });
  }
  return { items, gaps, offMarks };
}
