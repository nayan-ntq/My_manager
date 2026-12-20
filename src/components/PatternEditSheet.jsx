import React, { useState } from "react";
import { X, Plus } from "lucide-react";
import ConfirmDelete from "./ConfirmDelete";
import { toast } from "./Toast";
import { QTYPES } from "../lib/qbank";
import { DEFAULT_ROW, rowTotals } from "../lib/paperbuild";
import * as school from "../lib/school";

const active = { background: "#F2790C", color: "#fff", borderColor: "transparent" };

export default function PatternEditSheet({ pattern, grade, subject, schoolId, chapters, types, onClose, onSaved }) {
  const x = pattern;
  const [name, setName] = useState(x?.name || "");
  const [ptype, setPtype] = useState(x?.paper_type || types[0] || "");
  const [dur, setDur] = useState(x?.duration_min ?? "");
  const [ins, setIns] = useState(x?.instructions || "");
  const [rows, setRows] = useState(x?.rows?.length ? x.rows : [{ ...DEFAULT_ROW }]);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const upd = (i, patch) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const toggleCh = (i, key) => { const cur = rows[i].chapters || []; upd(i, { chapters: cur.includes(key) ? cur.filter((c) => c !== key) : [...cur, key] }); };
  const t = rowTotals(rows);

  const save = async () => {
    setErr(null);
    const fail = (m) => { setErr(m); return; };
    if (!name.trim()) return fail("Enter a name for the pattern");
    if (!ptype.trim()) return fail("Enter the exam or paper type");
    if (!rows.length) return fail("Add at least one row");
    const labels = rows.map((r) => (r.label || "").trim().toLowerCase());
    if (labels.some((l) => !l)) return fail("Every row needs a name, like Part A");
    if (new Set(labels).size !== labels.length) return fail("Two rows have the same name");
    for (const r of rows) {
      if (!(Number(r.count) > 0)) return fail(`"${r.label}": the number of questions must be above 0`);
      if (!(Number(r.marks) > 0)) return fail(`"${r.label}": marks each must be above 0`);
      if ((Number(r.easy) || 0) + (Number(r.medium) || 0) + (Number(r.hard) || 0) > Number(r.count)) return fail(`"${r.label}": easy + medium + hard is more than the number of questions`);
    }
    setBusy(true);
    try {
      await school.savePattern({
        id: x?.id, school_id: schoolId, grade_id: grade.id, subject_id: subject.id, name: name.trim(), paper_type: ptype.trim(),
        duration_min: dur === "" ? null : Number(dur), instructions: ins.trim() || null,
        rows: rows.map((r) => ({ label: r.label.trim(), q_type: r.q_type || "", count: Number(r.count), marks: Number(r.marks),
          easy: Number(r.easy) || 0, medium: Number(r.medium) || 0, hard: Number(r.hard) || 0, chapters: r.chapters || [] })),
      });
      toast("Pattern saved");
      onSaved();
    } catch (e) { setErr(e.message || "Couldn't save"); }
    finally { setBusy(false); }
  };

  const num = (v, f, w) => <input type="number" min="0" className="input" style={{ padding: "7px 8px", width: w }} value={v} onChange={(e) => f(e.target.value)} />;

  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 className="sheet-title">{x ? "Edit pattern" : "New pattern"}</h2>
          <button type="button" className="btn btn-icon" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="card-sub" style={{ marginBottom: 6 }}>Grade {grade.name} - {subject.name}</div>
        <div className="field-label">Name</div>
        <input className="input" placeholder="e.g. IA-1 pattern" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="row-2">
          <div>
            <div className="field-label">Exam or paper type</div>
            <input className="input" list="pp-types" value={ptype} onChange={(e) => setPtype(e.target.value)} />
            <datalist id="pp-types">{types.map((tp) => <option key={tp} value={tp} />)}</datalist>
          </div>
          <div><div className="field-label">Duration (minutes)</div><input type="number" min="0" className="input" value={dur} onChange={(e) => setDur(e.target.value)} /></div>
        </div>
        <div className="field-label">Instructions (optional)</div>
        <textarea className="input textarea" value={ins} onChange={(e) => setIns(e.target.value)} />

        <div className="field-label">Rows</div>
        {rows.map((r, i) => (
          <div key={i} className="exercise-block" style={{ marginBottom: 8 }}>
            <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
              <input className="input" placeholder="Row name, e.g. Part A" value={r.label} onChange={(e) => upd(i, { label: e.target.value })} />
              {rows.length > 1 && <button type="button" className="btn btn-icon" onClick={() => setRows(rows.filter((_, j) => j !== i))}><X size={13} /></button>}
            </div>
            <div className="row-2">
              <select className="input" value={r.q_type || ""} onChange={(e) => upd(i, { q_type: e.target.value })}>
                <option value="">Any type</option>
                {Object.entries(QTYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 6, flexWrap: "wrap" }}>
              <span className="card-sub">Questions</span>{num(r.count, (v) => upd(i, { count: v }), 62)}
              <span className="card-sub">Marks each</span>{num(r.marks, (v) => upd(i, { marks: v }), 62)}
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 6, flexWrap: "wrap" }}>
              <span className="card-sub">Easy</span>{num(r.easy, (v) => upd(i, { easy: v }), 54)}
              <span className="card-sub">Medium</span>{num(r.medium, (v) => upd(i, { medium: v }), 54)}
              <span className="card-sub">Hard</span>{num(r.hard, (v) => upd(i, { hard: v }), 54)}
            </div>
            {chapters.length > 0 && (
              <>
                <div className="card-sub" style={{ margin: "8px 0 4px" }}>Chapters (none chosen means all)</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                  {chapters.map((c) => <button key={c.key} type="button" className="chip-btn" style={(r.chapters || []).includes(c.key) ? active : undefined} onClick={() => toggleCh(i, c.key)}>{c.label}</button>)}
                </div>
              </>
            )}
          </div>
        ))}
        <button type="button" className="chip-btn" onClick={() => setRows([...rows, { ...DEFAULT_ROW, label: `Part ${String.fromCharCode(65 + rows.length)}` }])}><Plus size={12} /> Add row</button>
        <div className="card-sub" style={{ marginTop: 8 }}>Total: {t.count} questions, {t.marks} marks. Easy, medium and hard counts are optional; any left over are picked from any difficulty.</div>
        {err && <div className="auth-error">{err}</div>}
        <div className="sheet-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>{busy ? "Saving..." : "Save pattern"}</button>
        </div>
      </div>
    </div>
  );
}
