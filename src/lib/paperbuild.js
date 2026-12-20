export const DEFAULT_ROW = { label: "Part A", q_type: "", count: 5, marks: 1, easy: 0, medium: 0, hard: 0, chapters: [] };

export function rowTotals(rows) {
  const r = rows || [];
  return { count: r.reduce((n, x) => n + (Number(x.count) || 0), 0), marks: r.reduce((n, x) => n + (Number(x.count) || 0) * (Number(x.marks) || 0), 0) };
}

export const chapKey = (q) => `${q.chapter_number || ""}|${q.chapter || ""}`;

const shuffle = (a) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
};

/** Fills every pattern row. Locked questions are kept and count towards their row.
 *  Prefers matching marks, then questions not used in papers or the plan. */
export function autofill(rows, questions, usage, planCodes, locked = []) {
  const use = Object.fromEntries((usage || []).map((u) => [u.question_id, u.uses]));
  const qb = Object.fromEntries(questions.map((q) => [q.id, q]));
  const chosen = new Set(locked.map((l) => l.question_id));
  const labels = new Set(rows.map((r) => r.label));
  const items = [], gaps = [];
  let offMarks = 0;
  for (const row of rows) {
    const keep = locked.filter((l) => l.section === row.label);
    items.push(...keep);
    const need = Math.max(0, (Number(row.count) || 0) - keep.length);
    const pool = questions.filter((x) => x.status === "approved"
      && (!row.q_type || x.q_type === row.q_type)
      && (!(row.chapters || []).length || row.chapters.includes(chapKey(x))));
    const rank = (x) => (row.marks && Number(x.marks) !== Number(row.marks) ? 1000 : 0) + (use[x.id] || 0) * 10 + (planCodes.has(x.code) ? 5 : 0);
    const take = (list, n) => {
      const got = shuffle(list.filter((x) => !chosen.has(x.id))).sort((a, b) => rank(a) - rank(b)).slice(0, n);
      got.forEach((x) => chosen.add(x.id));
      return got;
    };
    let got = [];
    for (const d of ["easy", "medium", "hard"]) {
      const have = keep.filter((k) => qb[k.question_id]?.difficulty === d).length;
      const n = Math.min(Math.max(0, (Number(row[d]) || 0) - have), need - got.length);
      if (n > 0) got = got.concat(take(pool.filter((x) => x.difficulty === d), n));
    }
    if (got.length < need) got = got.concat(take(pool, need - got.length));
    offMarks += got.filter((x) => row.marks && Number(x.marks) !== Number(row.marks)).length;
    items.push(...got.map((x) => ({ question_id: x.id, section: row.label, locked: false })));
    if (got.length < need) gaps.push({ label: row.label, need: Number(row.count), got: got.length + keep.length });
  }
  items.push(...locked.filter((l) => !labels.has(l.section)));
  return { items, gaps, offMarks };
}

/** Counts of a paper's questions by type, difficulty, chapter and marks. */
export function paperStats(items, qById) {
  const list = items.map((i) => qById[i.question_id]).filter(Boolean);
  const by = (f) => { const o = {}; for (const q of list) { const k = f(q); o[k] = (o[k] || 0) + 1; } return o; };
  return {
    count: list.length, marks: list.reduce((n, q) => n + Number(q.marks || 0), 0),
    type: by((q) => q.q_type), diff: by((q) => q.difficulty),
    chapter: by((q) => ((q.chapter_number || q.chapter) ? chapKey(q) : "none")),
    ids: new Set(list.map((q) => q.id)),
  };
}

/** How well each pattern row is met by the paper's questions in that part. */
export function patternGap(rows, items, qById) {
  const known = new Set(rows.map((r) => r.label));
  const out = rows.map((r) => {
    const qs = items.filter((i) => i.section === r.label).map((i) => qById[i.question_id]).filter(Boolean);
    const d = { easy: 0, medium: 0, hard: 0 };
    qs.forEach((q) => { if (d[q.difficulty] !== undefined) d[q.difficulty]++; });
    return {
      label: r.label, need: Number(r.count) || 0, have: qs.length,
      wrongType: r.q_type ? qs.filter((q) => q.q_type !== r.q_type).length : 0,
      wrongMarks: r.marks ? qs.filter((q) => Number(q.marks) !== Number(r.marks)).length : 0,
      offChapter: (r.chapters || []).length ? qs.filter((q) => !r.chapters.includes(chapKey(q))).length : 0,
      diff: d, want: { easy: Number(r.easy) || 0, medium: Number(r.medium) || 0, hard: Number(r.hard) || 0 },
    };
  });
  const stray = items.filter((i) => !known.has(i.section)).length;
  return { rows: out, stray };
}
