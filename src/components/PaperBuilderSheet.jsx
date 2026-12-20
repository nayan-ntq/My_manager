import React, { useEffect, useMemo, useState } from "react";
import { X, ArrowUp, ArrowDown, Plus, Wand2 } from "lucide-react";
import QuestionPicker from "./QuestionPicker";
import QuestionPreview from "./QuestionPreview";
import { toast } from "./Toast";
import { autofill } from "../lib/paperbuild";
import * as school from "../lib/school";

export default function PaperBuilderSheet({ paper, grade, subject, questions, patterns, canEdit, onClose, onChanged }) {
  const [head, setHead] = useState({ title: paper.title, duration: paper.duration_min ?? "", instructions: paper.instructions || "", patternId: paper.pattern_id || "" });
  const [status, setStatus] = useState(paper.status);
  const [items, setItems] = useState(null);
  const [label, setLabel] = useState("");
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const qById = useMemo(() => Object.fromEntries(questions.map((q) => [q.id, q])), [questions]);
  const pattern = patterns.find((p) => p.id === head.patternId) || null;
  const editable = canEdit && status === "draft";

  const reload = () => school.fetchPaperItems(paper.id).then((rows) => setItems(rows.map((r) => ({ question_id: r.question_id, section: r.section_label || "" })))).catch((e) => { toast(e.message || "Couldn't load", "error"); setItems([]); });
  useEffect(() => { reload(); }, [paper.id]);

  const persist = async (next) => {
    const before = items;
    setItems(next);
    try { await school.setPaperItems(paper.id, next.map((i) => ({ question_id: i.question_id, section: i.section }))); onChanged(); return true; }
    catch (e) { toast(e.message || "Couldn't save", "error"); setItems(before); return false; }
  };
  const saveHead = async () => {
    try {
      await school.updatePaper(paper.id, { title: head.title.trim() || paper.title, duration_min: head.duration === "" ? null : Number(head.duration), instructions: head.instructions.trim() || null, pattern_id: head.patternId || null });
      onChanged(); toast("Details saved");
    } catch (e) { toast(e.message || "Couldn't save", "error"); }
  };
  const setFinal = async (final) => {
    try { await school.updatePaper(paper.id, { status: final ? "final" : "draft" }); setStatus(final ? "final" : "draft"); onChanged(); toast(final ? "Marked final" : "Reopened"); }
    catch (e) { toast(e.message || "Couldn't update", "error"); }
  };
  const fill = async () => {
    if (!pattern) return;
    if (items.length && !window.confirm("Replace the current questions with a new selection from the pattern?")) return;
    setBusy(true);
    try {
      const [usage, plan] = await Promise.all([school.fetchQuestionUsage(grade.id, subject.id), school.fetchGradePlan(grade.id, subject.id).catch(() => [])]);
      const planCodes = new Set();
      for (const l of plan) for (const it of [...(l.classwork_items || []), ...(l.homework_items || [])]) if (it?.text) planCodes.add(it.text);
      const r = autofill(pattern.rows || [], questions, usage, planCodes);
      if (await persist(r.items)) {
        const bits = [`${r.items.length} questions picked`];
        if (r.gaps.length) bits.push(`short: ${r.gaps.map((g) => `${g.label} ${g.got}/${g.need}`).join(", ")}`);
        if (r.offMarks) bits.push(`${r.offMarks} with different marks`);
        toast(bits.join(". "), r.gaps.length ? "error" : "success");
      }
    } finally { setBusy(false); }
  };
  const addFromBank = async (qs) => {
    const have = new Set(items.map((i) => i.question_id));
    const sec = label.trim() || (pattern?.rows?.[0]?.label) || "Part A";
    setPicking(false);
    await persist([...items, ...qs.filter((q) => !have.has(q.id)).map((q) => ({ question_id: q.id, section: sec }))]);
  };
  const move = (i, d) => {
    const sec = items[i].section;
    let j = i + d;
    while (j >= 0 && j < items.length && items[j].section !== sec) j += d;
    if (j < 0 || j >= items.length) return;
    const n = [...items]; [n[i], n[j]] = [n[j], n[i]];
    persist(n);
  };
  const setSection = (i, v) => persist(items.map((it, j) => (j === i ? { ...it, section: v } : it)));
  const remove = (i) => persist(items.filter((_, j) => j !== i));

  if (!items) return <div className="overlay"><div className="sheet"><div className="card-sub">Loading...</div></div></div>;

  const sections = [...new Set(items.map((i) => i.section))];
  const marksOf = (list) => list.reduce((n, i) => n + Number(qById[i.question_id]?.marks || 0), 0);
  const labels = [...new Set([...(pattern?.rows || []).map((r) => r.label), ...sections.filter(Boolean)])];

  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} style={{ maxHeight: "94vh" }}>
        <div className="sheet-head">
          <h2 className="sheet-title">{paper.kind === "worksheet" ? "Worksheet" : "Exam paper"}</h2>
          <button type="button" className="btn btn-icon" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="card-sub" style={{ marginBottom: 6 }}>Grade {grade.name} - {subject.name} - {status === "final" ? "Final" : "Draft"}</div>

        <div className="field-label" style={{ marginTop: 0 }}>Title</div>
        <input className="input" disabled={!editable} value={head.title} onChange={(e) => setHead({ ...head, title: e.target.value })} />
        <div className="row-2">
          <div><div className="field-label">Duration (min)</div><input type="number" min="0" className="input" disabled={!editable} value={head.duration} onChange={(e) => setHead({ ...head, duration: e.target.value })} /></div>
          <div>
            <div className="field-label">Pattern</div>
            <select className="input" disabled={!editable} value={head.patternId} onChange={(e) => setHead({ ...head, patternId: e.target.value })}>
              <option value="">None (manual)</option>
              {patterns.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        </div>
        <div className="field-label">Instructions</div>
        <textarea className="input textarea" disabled={!editable} value={head.instructions} onChange={(e) => setHead({ ...head, instructions: e.target.value })} />
        {editable && <button type="button" className="btn btn-ghost" style={{ marginTop: 8 }} onClick={saveHead}>Save details</button>}

        <div className="card" style={{ marginTop: 14, background: "#FAF8F5" }}>
          <div style={{ fontWeight: 700, fontSize: 14 }}>{items.length} question{items.length === 1 ? "" : "s"} - {marksOf(items)} marks</div>
          {pattern && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 6 }}>
              {(pattern.rows || []).map((r) => {
                const have = items.filter((i) => i.section === r.label).length;
                const ok = have === Number(r.count);
                return <span key={r.label} className="badge-mini" style={{ color: ok ? "#2FA88F" : "#E8556B", background: ok ? "#2FA88F15" : "#E8556B15" }}>{r.label} {have}/{r.count}</span>;
              })}
            </div>
          )}
          {editable && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10, alignItems: "center" }}>
              {pattern && <button type="button" className="btn btn-primary" style={{ padding: "8px 12px" }} disabled={busy} onClick={fill}><Wand2 size={13} /> {busy ? "Picking..." : "Fill from pattern"}</button>}
              <input className="input" list="pb-labels" placeholder="Add to part..." style={{ width: 130, padding: "8px 10px" }} value={label} onChange={(e) => setLabel(e.target.value)} />
              <datalist id="pb-labels">{labels.map((l) => <option key={l} value={l} />)}</datalist>
              <button type="button" className="btn btn-ghost" style={{ padding: "8px 12px" }} onClick={() => setPicking(true)}><Plus size={13} /> From question bank</button>
            </div>
          )}
        </div>

        {items.length === 0 ? <div className="card-sub">No questions yet. {editable ? "Fill from a pattern, or add them from the question bank." : ""}</div> : sections.map((sec) => {
          const rows = items.map((it, i) => ({ it, i })).filter(({ it }) => it.section === sec);
          return (
            <div key={sec || "_none"} style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 800, fontSize: 13, color: "#F2790C", margin: "8px 0 4px" }}>{sec || "Questions"} - {rows.length} question{rows.length === 1 ? "" : "s"}, {marksOf(rows.map((r) => r.it))} marks</div>
              {rows.map(({ it, i }, n) => {
                const q = qById[it.question_id];
                return (
                  <div key={it.question_id} style={{ borderTop: "1px solid #F1ECE3", paddingTop: 6, marginTop: 6 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                      <span className="mono" style={{ fontWeight: 800, fontSize: 12.5 }}>Q{n + 1}. {q?.code || "Unavailable"}</span>
                      {editable && (
                        <span style={{ display: "flex", gap: 4 }}>
                          <button type="button" className="btn btn-icon" onClick={() => move(i, -1)}><ArrowUp size={12} /></button>
                          <button type="button" className="btn btn-icon" onClick={() => move(i, 1)}><ArrowDown size={12} /></button>
                          <button type="button" className="btn btn-icon" onClick={() => remove(i)}><X size={12} /></button>
                        </span>
                      )}
                    </div>
                    {q ? <QuestionPreview q={q} /> : <div className="card-sub">This question is no longer visible to you.</div>}
                    {editable && (
                      <input className="input" list="pb-labels" style={{ padding: "5px 8px", fontSize: 12, marginBottom: 6 }} defaultValue={it.section}
                        onBlur={(e) => e.target.value.trim() !== it.section && setSection(i, e.target.value.trim())} placeholder="Part" />
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}

        <div className="sheet-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
          {canEdit && status === "draft" && <button type="button" className="btn btn-primary" disabled={items.length === 0} onClick={() => setFinal(true)}>Mark final</button>}
          {canEdit && status === "final" && <button type="button" className="btn btn-ghost" onClick={() => setFinal(false)}>Reopen</button>}
        </div>
      </div>

      {picking && (
        <QuestionPicker gradeId={grade.id} subjectId={subject.id} usedHere={new Set(items.map((i) => qById[i.question_id]?.code).filter(Boolean))}
          onAdd={addFromBank} onClose={() => setPicking(false)} />
      )}
    </div>
  );
}
