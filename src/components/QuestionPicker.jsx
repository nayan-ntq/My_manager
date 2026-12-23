import React, { useEffect, useMemo, useState } from "react";
import { X, Check } from "lucide-react";
import MathText from "./MathText";
import { toast } from "./Toast";
import { QTYPES, DIFFS, qRef, qCompare } from "../lib/qbank";
import * as school from "../lib/school";

const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true });

export default function QuestionPicker({ gradeId, subjectId, usedHere, onAdd, onClose }) {
  const [qs, setQs] = useState(null);
  const [map, setMap] = useState({ concepts: [], extras: [] });
  const [plan, setPlan] = useState([]);
  const [f, setF] = useState({ q: "", chapter: "", skill: "", type: "", diff: "", fresh: false });
  const [sel, setSel] = useState([]);
  const [shown, setShown] = useState(30);

  useEffect(() => {
    Promise.all([school.fetchQuestions(gradeId, subjectId), school.fetchConceptMap(gradeId, subjectId), school.fetchGradePlan(gradeId, subjectId)])
      .then(([q, m, p]) => { setQs(q.filter((x) => x.status === "approved")); setMap(m); setPlan(p); })
      .catch((e) => { toast(e.message || "Couldn't load the bank", "error"); setQs([]); });
  }, [gradeId, subjectId]);

  const usedAnywhere = useMemo(() => {
    const s = new Set();
    for (const l of plan) for (const it of [...(l.classwork_items || []), ...(l.homework_items || [])]) if (it?.text) s.add(it.text);
    return s;
  }, [plan]);
  const extraBy = useMemo(() => {
    const o = {};
    for (const e of map.extras || []) (o[e.question_id] = o[e.question_id] || []).push(e.concept_id);
    return o;
  }, [map]);

  if (!qs) return <div className="overlay" style={{ zIndex: 60 }}><div className="sheet"><div className="card-sub">Loading the bank...</div></div></div>;

  const chapters = [...new Set(qs.map((x) => ((x.chapter_number || x.chapter) ? `${x.chapter_number || ""}|${x.chapter || ""}` : "")).filter(Boolean))].sort(byName);
  const skills = (map.concepts || []).filter((c) => c.kind === "skill").sort((a, b) => a.name.localeCompare(b.name));
  const needle = f.q.trim().toLowerCase();
  const list = qs.filter((x) =>
    (!f.chapter || `${x.chapter_number || ""}|${x.chapter || ""}` === f.chapter) &&
    (!f.skill || x.concept_id === f.skill || (extraBy[x.id] || []).includes(f.skill)) &&
    (!f.type || x.q_type === f.type) && (!f.diff || x.difficulty === f.diff) &&
    (!f.fresh || !usedAnywhere.has(x.code)) &&
    (!needle || [x.question, x.code, x.concept, x.source].some((v) => (v || "").toLowerCase().includes(needle))));
  list.sort(qCompare);
  const set = (k, v) => { setF({ ...f, [k]: v }); setShown(30); };
  const toggle = (id) => setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  const chosen = qs.filter((x) => sel.includes(x.id));

  return (
    <div className="overlay" onClick={onClose} style={{ zIndex: 60 }}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 className="sheet-title">From the question bank</h2>
          <button type="button" className="btn btn-icon" onClick={onClose}><X size={16} /></button>
        </div>
        <input className="input" placeholder="Search..." value={f.q} onChange={(e) => set("q", e.target.value)} />
        <div className="cwhw-filter-row" style={{ marginTop: 8 }}>
          <select className="input" value={f.chapter} onChange={(e) => set("chapter", e.target.value)}>
            <option value="">All chapters</option>
            {chapters.map((c) => { const [n, nm] = c.split("|"); return <option key={c} value={c}>{n ? `Ch ${n}` : ""}{n && nm ? ": " : ""}{nm}</option>; })}
          </select>
          <select className="input" value={f.skill} onChange={(e) => set("skill", e.target.value)}>
            <option value="">All skills</option>
            {skills.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div className="cwhw-filter-row" style={{ marginBottom: 6 }}>
          <select className="input" value={f.type} onChange={(e) => set("type", e.target.value)}>
            <option value="">All types</option>
            {Object.entries(QTYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select className="input" value={f.diff} onChange={(e) => set("diff", e.target.value)}>
            <option value="">Any difficulty</option>
            {Object.entries(DIFFS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
          <input type="checkbox" checked={f.fresh} onChange={(e) => set("fresh", e.target.checked)} /> Not used in any lecture yet
        </label>
        <div className="card-sub" style={{ margin: "8px 0" }}>{list.length} question{list.length === 1 ? "" : "s"} - {sel.length} chosen</div>

        {list.slice(0, shown).map((x) => {
          const on = sel.includes(x.id);
          const here = usedHere.has(x.code);
          return (
            <button key={x.id} type="button" disabled={here} onClick={() => toggle(x.id)}
              style={{ display: "block", width: "100%", textAlign: "left", fontFamily: "inherit", cursor: here ? "default" : "pointer", opacity: here ? 0.5 : 1,
                background: on ? "#F2790C12" : "#fff", border: `1.5px solid ${on ? "#F2790C" : "#ECE6DE"}`, borderRadius: 10, padding: 8, marginBottom: 6 }}>
              <div className="card-sub mono" style={{ display: "flex", justifyContent: "space-between" }}>
                <span>{qRef(x) || x.code} - {QTYPES[x.q_type]} - {x.marks}m - {DIFFS[x.difficulty]}</span>
                {on ? <Check size={14} color="#F2790C" /> : here ? <span>in this plan</span> : usedAnywhere.has(x.code) ? <span>used</span> : null}
              </div>
                  {x.concept && <div className="card-sub" style={{ marginTop: 2 }}>Skill: {x.concept}</div>}
              <div style={{ fontSize: 13, maxHeight: 54, overflow: "hidden" }}><MathText text={x.question} /></div>
            </button>
          );
        })}
        {list.length > shown && <button type="button" className="btn btn-ghost" style={{ width: "100%" }} onClick={() => setShown(shown + 30)}>Show more ({list.length - shown} left)</button>}
        {list.length === 0 && <div className="card-sub">No approved questions match.</div>}

        <div className="sheet-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={sel.length === 0} onClick={() => onAdd(chosen)}>Add {sel.length || ""}</button>
        </div>
      </div>
    </div>
  );
}
