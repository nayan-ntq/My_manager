import React, { useState } from "react";
import { X } from "lucide-react";
import ConfirmDelete from "./ConfirmDelete";
import * as school from "../lib/school";

const KIND = { topic: "Chapter", subtopic: "Subtopic", skill: "Skill" };
const LT = { related: "Related to", needs_first: "Needs first" };
const label = (c) => `${c.kind === "topic" && c.chapter_number ? `Ch ${c.chapter_number}: ` : ""}${c.name}${c.kind === "subtopic" ? " (subtopic)" : c.kind === "skill" ? " (skill)" : ""}`;
const byLabel = (a, b) => label(a).localeCompare(label(b), undefined, { numeric: true });

export function ConceptSheet({ map, id, qCount, canEdit, onAct, onClose }) {
  const c = map.concepts.find((x) => x.id === id);
  const [name, setName] = useState(c ? c.name : "");
  const [parent, setParent] = useState("");
  const [lt, setLt] = useState("related");
  const [other, setOther] = useState("");
  const [target, setTarget] = useState("");
  if (!c) return null;

  const by = Object.fromEntries(map.concepts.map((x) => [x.id, x]));
  const parents = map.links.filter((l) => l.child_id === c.id && l.link_type === "contains");
  const side = map.links.filter((l) => l.link_type !== "contains" && (l.parent_id === c.id || l.child_id === c.id));
  const parentChoices = c.kind === "topic" ? [] : map.concepts.filter((x) => x.id !== c.id && x.kind !== "skill" && !parents.some((l) => l.parent_id === x.id)).sort(byLabel);
  const mergeChoices = map.concepts.filter((x) => x.id !== c.id && x.kind === c.kind).sort(byLabel);
  const otherChoices = map.concepts.filter((x) => x.id !== c.id).sort(byLabel);
  const canDelete = canEdit && qCount === 0 && (c.kind !== "topic" || c.status === "proposed");

  const merge = async () => {
    const t = by[target];
    if (!t) return;
    if (!window.confirm(`Merge "${c.name}" into "${t.name}"? Its questions and links move there, and "${c.name}" disappears.`)) return;
    if (await onAct(() => school.mergeConcepts(t.id, c.id), "Merged")) onClose();
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 className="sheet-title">{KIND[c.kind]}</h2>
          <button type="button" className="btn btn-icon" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="card-sub" style={{ marginBottom: 6 }}>{label(c)} - {qCount} question{qCount === 1 ? "" : "s"} - {c.status}</div>
        {!canEdit && <div className="autofill-hint" style={{ marginTop: 0 }}>You can view this. Only the planning incharge, coordinator or admin can change it.</div>}
        {canEdit && c.status === "approved" && c.kind !== "topic" && <div className="card-sub">This is approved. Only the coordinator or admin can change it.</div>}

        {canEdit && c.kind !== "topic" && (
          <>
            <div className="field-label">Name</div>
            <div className="row-2">
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
              <button type="button" className="btn btn-ghost" style={{ flex: "0 0 auto" }} onClick={() => onAct(() => school.renameConcept(c.id, name), "Renamed")}>Save</button>
            </div>
          </>
        )}
        {c.kind === "topic" && <div className="card-sub" style={{ marginTop: 6 }}>Chapter names come from the Syllabus.</div>}

        {c.kind !== "topic" && (
          <>
            <div className="field-label">Sits under</div>
            {parents.length === 0 ? <div className="card-sub">Nothing yet (it is in Unsorted).</div> : parents.map((l) => (
              <div className="marks-row" key={l.id}>
                <span style={{ fontSize: 13.5 }}>{by[l.parent_id] ? label(by[l.parent_id]) : "?"}</span>
                {canEdit && <button type="button" className="chip-btn" onClick={() => onAct(() => school.removeConceptLink(l.id), "Removed")}>Remove</button>}
              </div>
            ))}
            {canEdit && (
              <div className="row-2" style={{ marginTop: 6 }}>
                <select className="input" value={parent} onChange={(e) => setParent(e.target.value)}>
                  <option value="">Add under...</option>
                  {parentChoices.map((x) => <option key={x.id} value={x.id}>{label(x)}</option>)}
                </select>
                <button type="button" className="btn btn-ghost" style={{ flex: "0 0 auto" }} disabled={!parent}
                  onClick={async () => { if (await onAct(() => school.addConceptLink(parent, c.id, "contains"), "Added")) setParent(""); }}>Add</button>
              </div>
            )}
          </>
        )}

        <div className="field-label">Related and needs-first links</div>
        {side.length === 0 ? <div className="card-sub">None yet.</div> : side.map((l) => {
          const out = l.parent_id === c.id;
          const o = by[out ? l.child_id : l.parent_id];
          const text = l.link_type === "related" ? "Related to" : out ? "Needs first:" : "Needed first by";
          return (
            <div className="marks-row" key={l.id}>
              <span style={{ fontSize: 13.5 }}>{text} {o ? label(o) : "?"}</span>
              {canEdit && <button type="button" className="chip-btn" onClick={() => onAct(() => school.removeConceptLink(l.id), "Removed")}>Remove</button>}
            </div>
          );
        })}
        {canEdit && (
          <>
            <div className="row-2" style={{ marginTop: 6 }}>
              <select className="input" value={lt} onChange={(e) => setLt(e.target.value)}>
                {Object.entries(LT).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <select className="input" value={other} onChange={(e) => setOther(e.target.value)}>
                <option value="">Choose...</option>
                {otherChoices.map((x) => <option key={x.id} value={x.id}>{label(x)}</option>)}
              </select>
            </div>
            <button type="button" className="btn btn-ghost" style={{ marginTop: 6 }} disabled={!other}
              onClick={async () => {
                // "Needs first": this item needs the chosen one first, so the chosen one is the parent end
                const ok = lt === "needs_first"
                  ? await onAct(() => school.addConceptLink(other, c.id, "needs_first"), "Link added")
                  : await onAct(() => school.addConceptLink(c.id, other, "related"), "Link added");
                if (ok) setOther("");
              }}>Add link</button>
          </>
        )}

        {canEdit && (
          <>
            <div className="field-label">Merge into another {KIND[c.kind].toLowerCase()}</div>
            <div className="card-sub" style={{ marginBottom: 6 }}>For duplicates. This one disappears and everything moves to the one you choose.</div>
            <div className="row-2">
              <select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">Choose the one to keep...</option>
                {mergeChoices.map((x) => <option key={x.id} value={x.id}>{label(x)}</option>)}
              </select>
              <button type="button" className="btn btn-ghost" style={{ flex: "0 0 auto" }} disabled={!target} onClick={merge}>Merge</button>
            </div>
          </>
        )}

        <div className="sheet-actions">
          {canDelete && <ConfirmDelete onConfirm={async () => { if (await onAct(() => school.deleteConcept(c.id), "Deleted")) onClose(); }} size={14} />}
          <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

export function NewConceptSheet({ map, parent, grade, subject, onAct, onClose }) {
  const [kind, setKind] = useState("skill");
  const [name, setName] = useState("");
  const p = map.concepts.find((x) => x.id === parent);
  const add = async () => {
    if (!name.trim()) return;
    if (await onAct(() => school.createConcept(grade.id, subject.id, kind, name, parent || null), "Added")) onClose();
  };
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 className="sheet-title">Add to the map</h2>
          <button type="button" className="btn btn-icon" onClick={onClose}><X size={16} /></button>
        </div>
        {p && <div className="card-sub" style={{ marginBottom: 6 }}>Under {label(p)}</div>}
        <div className="field-label">What is it?</div>
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="skill">Skill (something a student can do)</option>
          <option value="subtopic">Subtopic (a group of skills)</option>
        </select>
        <div className="field-label">Name</div>
        <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <div className="sheet-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={!name.trim()} onClick={add}>Add</button>
        </div>
      </div>
    </div>
  );
}
