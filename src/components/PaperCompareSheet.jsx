import React, { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { Segmented } from "./Shared";
import { QTYPES, DIFFS } from "../lib/qbank";
import { paperStats, patternGap } from "../lib/paperbuild";
import * as school from "../lib/school";

const chapText = (k) => (k === "none" ? "No chapter" : (() => { const [n, nm] = k.split("|"); return `${n ? `Ch ${n}` : ""}${n && nm ? ": " : ""}${nm}`; })());

function useItems(id) {
  const [items, setItems] = useState(null);
  useEffect(() => {
    if (!id) { setItems([]); return; }
    setItems(null);
    school.fetchPaperItems(id).then((r) => setItems(r.map((x) => ({ question_id: x.question_id, section: x.section_label || "" })))).catch(() => setItems([]));
  }, [id]);
  return items;
}

export default function PaperCompareSheet({ papers, patterns, questions, onClose }) {
  const [mode, setMode] = useState("pattern");
  const [aId, setAId] = useState(papers[0]?.id || "");
  const [bId, setBId] = useState(papers[1]?.id || "");
  const [patId, setPatId] = useState("");
  const itemsA = useItems(aId);
  const itemsB = useItems(mode === "paper" ? bId : "");
  const qById = useMemo(() => Object.fromEntries(questions.map((q) => [q.id, q])), [questions]);
  const paperA = papers.find((p) => p.id === aId);
  const pat = patterns.find((p) => p.id === (patId || paperA?.pattern_id));
  const sel = (value, set, list, label, none) => (
    <select className="input" value={value} onChange={(e) => set(e.target.value)}>
      {none && <option value="">{none}</option>}
      {list.map((p) => <option key={p.id} value={p.id}>{label(p)}</option>)}
    </select>
  );

  const dist = (title, a, b, keyText) => {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b || {})])].sort();
    return (
      <div style={{ marginTop: 10 }}>
        <div className="card-title" style={{ marginBottom: 4 }}>{title}</div>
        {keys.map((k) => {
          const x = a[k] || 0, y = b ? b[k] || 0 : null;
          return (
            <div className="marks-row" key={k}>
              <span style={{ fontSize: 13 }}>{keyText(k)}</span>
              <span style={{ fontSize: 13, fontWeight: 700, color: y !== null && x !== y ? "#E8556B" : undefined }}>{x}{y !== null ? ` | ${y}` : ""}</span>
            </div>
          );
        })}
      </div>
    );
  };

  let body = null;
  if (mode === "pattern") {
    const g = itemsA && pat ? patternGap(pat.rows || [], itemsA, qById) : null;
    body = (
      <>
        {sel(aId, setAId, papers, (p) => p.title, null)}
        <div style={{ height: 8 }} />
        {sel(patId, setPatId, patterns, (p) => `${p.name} (${p.paper_type})`, paperA?.pattern_id ? "The paper's own pattern" : "Choose a pattern...")}
        {!pat ? <div className="card-sub" style={{ marginTop: 10 }}>Choose a pattern to compare against.</div> : !g ? <div className="card-sub" style={{ marginTop: 10 }}>Loading...</div> : (
          <div style={{ marginTop: 10 }}>
            {g.rows.map((r) => {
              const ok = r.have === r.need && !r.wrongType && !r.wrongMarks && !r.offChapter;
              const dOk = ["easy", "medium", "hard"].every((d) => !r.want[d] || r.diff[d] >= r.want[d]);
              return (
                <div className="card" key={r.label} style={{ marginBottom: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <b>{r.label}</b>
                    <span className="badge-mini" style={{ color: ok && dOk ? "#2FA88F" : "#E8556B", background: ok && dOk ? "#2FA88F15" : "#E8556B15" }}>{r.have}/{r.need} questions</span>
                  </div>
                  {r.wrongType > 0 && <div className="planner-field">{r.wrongType} not of the required type</div>}
                  {r.wrongMarks > 0 && <div className="planner-field">{r.wrongMarks} with different marks</div>}
                  {r.offChapter > 0 && <div className="planner-field">{r.offChapter} outside the chosen chapters</div>}
                  {(r.want.easy || r.want.medium || r.want.hard) ? <div className="planner-field">Difficulty (have / wanted): easy {r.diff.easy}/{r.want.easy}, medium {r.diff.medium}/{r.want.medium}, hard {r.diff.hard}/{r.want.hard}</div> : null}
                  {ok && dOk && <div className="card-sub">Matches the pattern.</div>}
                </div>
              );
            })}
            {g.stray > 0 && <div className="card-sub">{g.stray} question{g.stray === 1 ? " is" : "s are"} in a part that is not in the pattern.</div>}
          </div>
        )}
      </>
    );
  } else {
    const sa = itemsA ? paperStats(itemsA, qById) : null;
    const sb = itemsB ? paperStats(itemsB, qById) : null;
    const both = sa && sb ? [...sa.ids].filter((id) => sb.ids.has(id)).length : 0;
    body = (
      <>
        <div className="row-2">{sel(aId, setAId, papers, (p) => p.title, null)}{sel(bId, setBId, papers, (p) => p.title, "Choose...")}</div>
        {!sa || (bId && !sb) ? <div className="card-sub" style={{ marginTop: 10 }}>Loading...</div> : !sb ? <div className="card-sub" style={{ marginTop: 10 }}>Choose a second paper.</div> : (
          <>
            <div className="stat-grid" style={{ marginTop: 10 }}>
              <div className="stat-card"><div className="stat-num">{sa.count} | {sb.count}</div><div className="stat-label">Questions</div></div>
              <div className="stat-card"><div className="stat-num">{sa.marks} | {sb.marks}</div><div className="stat-label">Marks</div></div>
            </div>
            <div className="card-sub">{both} question{both === 1 ? " is" : "s are"} in both papers. Numbers show first paper | second paper; a red number means they differ.</div>
            {dist("By type", sa.type, sb.type, (k) => QTYPES[k] || k)}
            {dist("By difficulty", sa.diff, sb.diff, (k) => DIFFS[k] || k)}
            {dist("By chapter", sa.chapter, sb.chapter, chapText)}
          </>
        )}
      </>
    );
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 className="sheet-title">Compare</h2>
          <button type="button" className="btn btn-icon" onClick={onClose}><X size={16} /></button>
        </div>
        <Segmented options={[{ value: "pattern", label: "Paper vs pattern" }, { value: "paper", label: "Paper vs paper" }]} value={mode} onChange={setMode} />
        {papers.length === 0 ? <div className="card-sub">Make a paper first.</div> : body}
        <div className="sheet-actions"><button type="button" className="btn btn-ghost" onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}
