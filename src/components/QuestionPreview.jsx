import React, { useState } from "react";
import MathText from "./MathText";
import QuestionImage from "./QuestionImage";
import { QTYPES, qRef } from "../lib/qbank";

export const CODE_RE = /^G[A-Za-z0-9]+-[A-Z]{1,3}-\d{4,}$/;

export default function QuestionPreview({ q }) {
  const [open, setOpen] = useState(false);
  if (!q) return null;
  const opts = q.options || [];
  return (
    <div style={{ background: "#fff", border: "1px solid #ECE6DE", borderRadius: 10, padding: 8, margin: "0 0 8px", fontSize: 13 }}>
      <div className="card-sub">{qRef(q) ? `${qRef(q)} - ` : ""}{QTYPES[q.q_type] || q.q_type} - {q.marks} mark{Number(q.marks) === 1 ? "" : "s"}{q.chapter ? ` - ${q.chapter}` : ""}</div>
      {q.concept && <div className="card-sub">Skill: {q.concept}</div>}
      <div><MathText text={q.question} /></div>
      {q.q_image && <QuestionImage path={q.q_image} />}
      {opts.map((o, i) => <div key={i} style={{ display: "flex", gap: 6 }}><b>{"ABCD"[i]}.</b><MathText text={o} /></div>)}
      <button type="button" className="expand-toggle" onClick={() => setOpen(!open)}>{open ? "Hide" : "Show"} answer and solution</button>
      {open && (
        <div style={{ background: "#FAF8F5", borderRadius: 8, padding: 8 }}>
          <div><b>Answer:</b> {opts.length > 0 && q.answer && "abcd".includes(q.answer.toLowerCase())
            ? <>{q.answer.toUpperCase()}{opts["abcd".indexOf(q.answer.toLowerCase())] ? <> - <MathText text={opts["abcd".indexOf(q.answer.toLowerCase())]} /></> : null}</>
            : <MathText text={q.answer || "-"} />}</div>
          {q.solution && <div style={{ marginTop: 4 }}><b>Solution:</b> <MathText text={q.solution} /></div>}
          {q.s_image && <QuestionImage path={q.s_image} />}
        </div>
      )}
    </div>
  );
}
