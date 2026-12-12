import React, { useEffect, useState, useCallback, useMemo } from "react";
import { ChevronDown, ChevronRight, Sprout } from "lucide-react";
import MathText from "./MathText";
import { toast } from "./Toast";
import * as school from "../lib/school";

const cmp = (a, b) => (a.chapter_number || "").localeCompare(b.chapter_number || "", undefined, { numeric: true }) || a.name.localeCompare(b.name, undefined, { numeric: true });

function QuestionRow({ x, skillOptions, canAttach, onPick }) {
  return (
    <div style={{ borderTop: "1px solid #F1ECE3", padding: "8px 0" }}>
      <div className="card-sub mono">{x.code}{x.status === "pending" ? " - pending" : ""}</div>
      <div style={{ fontSize: 13, maxHeight: 56, overflow: "hidden" }}><MathText text={x.question} /></div>
      {canAttach && (
        <select className="input" style={{ padding: "6px 8px", fontSize: 12.5, marginTop: 6 }} value={x.concept_id || ""} onChange={(e) => onPick(x, e.target.value)}>
          <option value="">{x.concept_id ? "Keep this skill" : "Choose a skill..."}</option>
          {skillOptions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          {x.concept_id && <option value="__none">Remove skill</option>}
        </select>
      )}
    </div>
  );
}

export default function ConceptMapView({ grade, subject, questions, canSeed, canAttach, onChanged }) {
  const [map, setMap] = useState(null);
  const [open, setOpen] = useState({});
  const [busy, setBusy] = useState(false);
  const [shownLoose, setShownLoose] = useState(20);

  const load = useCallback(async () => {
    setMap(null);
    try { setMap(await school.fetchConceptMap(grade.id, subject.id)); }
    catch (err) { toast(err.message || "Couldn't load the map", "error"); setMap({ concepts: [], links: [] }); }
  }, [grade.id, subject.id]);
  useEffect(() => { load(); }, [load]);

  const m = useMemo(() => {
    const concepts = map?.concepts || [], links = map?.links || [];
    const byId = Object.fromEntries(concepts.map((c) => [c.id, c]));
    const kids = {}, parentOf = {};
    for (const l of links) {
      if (l.link_type !== "contains") continue;
      (kids[l.parent_id] = kids[l.parent_id] || []).push(l.child_id);
      (parentOf[l.child_id] = parentOf[l.child_id] || []).push(l.parent_id);
    }
    const live = questions.filter((x) => x.status !== "archived");
    const qBy = {};
    for (const x of live) if (x.concept_id) (qBy[x.concept_id] = qBy[x.concept_id] || []).push(x);
    const topics = concepts.filter((c) => c.kind === "topic").sort(cmp);
    const skills = concepts.filter((c) => c.kind === "skill");
    const skillOptions = skills.map((s) => {
      const p = byId[(parentOf[s.id] || [])[0]];
      return { id: s.id, label: `${p ? `${p.chapter_number ? `Ch ${p.chapter_number}` : p.name} - ` : ""}${s.name}` };
    }).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
    return {
      byId, kids, qBy, topics, skills, skillOptions,
      unsorted: skills.filter((s) => !parentOf[s.id]).sort(cmp),
      loose: live.filter((x) => !x.concept_id),
      attached: live.filter((x) => x.concept_id).length, total: live.length,
    };
  }, [map, questions]);

  const seed = async () => {
    setBusy(true);
    try {
      const r = await school.seedConceptMap(grade.id, subject.id);
      await load(); await onChanged();
      toast(`Map updated: ${r.topics} new chapter${r.topics === 1 ? "" : "s"}, ${r.skills} new skill${r.skills === 1 ? "" : "s"}, ${r.attached} question${r.attached === 1 ? "" : "s"} linked`);
    } catch (err) { toast(err.message || "Couldn't build the map", "error"); }
    finally { setBusy(false); }
  };
  const pick = async (x, value) => {
    if (!value) return;
    try {
      await school.setQuestionConcept(grade.id, subject.id, [x.id], value === "__none" ? null : value);
      await onChanged();
      toast(value === "__none" ? "Skill removed" : "Skill attached");
    } catch (err) { toast(err.message || "Couldn't save", "error"); }
  };
  const toggle = (id) => setOpen({ ...open, [id]: !open[id] });

  if (!map) return <div className="card-sub">Loading the map...</div>;

  const skillRow = (s) => {
    const qs = m.qBy[s.id] || [];
    const isOpen = !!open[s.id];
    return (
      <div key={s.id} style={{ borderTop: "1px solid #F1ECE3", padding: "6px 0" }}>
        <button type="button" className="marks-row" style={{ width: "100%", background: "none", border: "none", cursor: "pointer", textAlign: "left", fontFamily: "inherit", padding: "4px 0" }} onClick={() => toggle(s.id)}>
          <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 13.5, fontWeight: 600 }}>
            {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}{s.name}
          </span>
          <span className="badge-mini">{qs.length} question{qs.length === 1 ? "" : "s"}</span>
        </button>
        {isOpen && (qs.length === 0 ? <div className="card-sub" style={{ paddingLeft: 17 }}>No questions attached yet.</div> : (
          <div style={{ paddingLeft: 17 }}>
            {qs.slice(0, 15).map((x) => <QuestionRow key={x.id} x={x} skillOptions={m.skillOptions} canAttach={canAttach} onPick={pick} />)}
            {qs.length > 15 && <div className="card-sub">and {qs.length - 15} more (see the Questions list)</div>}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div>
      <div className="card">
        <div className="stat-grid" style={{ marginBottom: 8 }}>
          <div className="stat-card"><div className="stat-num">{m.topics.length}</div><div className="stat-label">Chapters</div></div>
          <div className="stat-card"><div className="stat-num">{m.skills.length}</div><div className="stat-label">Skills</div></div>
        </div>
        <div className="card-sub">{m.attached} of {m.total} questions are linked to a skill.</div>
        {canSeed && (
          <button type="button" className="btn btn-primary" style={{ marginTop: 10 }} disabled={busy} onClick={seed}>
            <Sprout size={14} /> {busy ? "Building..." : m.topics.length || m.skills.length ? "Refresh from syllabus and bank" : "Build the map"}
          </button>
        )}
        {canSeed && <div className="card-sub" style={{ marginTop: 6 }}>Safe to run again. It only adds what is new and never changes your existing links.</div>}
      </div>

      {m.topics.length === 0 && m.unsorted.length === 0 && (
        <div className="card"><div className="card-sub">{canSeed ? "The map is empty. Tap Build the map to create it from your Syllabus chapters and the concepts in the question bank." : "The map has not been built yet."}</div></div>
      )}

      {m.topics.map((t) => {
        const ids = m.kids[t.id] || [];
        const skills = ids.map((id) => m.byId[id]).filter((c) => c && c.kind === "skill").sort(cmp);
        const qCount = skills.reduce((n, s) => n + (m.qBy[s.id] || []).length, 0);
        const isOpen = !!open[t.id];
        return (
          <div className="card" key={t.id}>
            <button type="button" className="marks-row" style={{ width: "100%", background: "none", border: "none", cursor: "pointer", textAlign: "left", fontFamily: "inherit" }} onClick={() => toggle(t.id)}>
              <span style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 700, fontSize: 14 }}>
                {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                {t.chapter_number ? `Ch ${t.chapter_number}: ` : ""}{t.name}
                {t.status === "proposed" && <span className="badge-mini" style={{ color: "#D9A441", background: "#D9A44115" }}>not in Syllabus</span>}
              </span>
              <span className="card-sub">{skills.length} skill{skills.length === 1 ? "" : "s"} - {qCount} q</span>
            </button>
            {isOpen && (skills.length === 0 ? <div className="card-sub">No skills under this chapter yet.</div> : skills.map(skillRow))}
          </div>
        );
      })}

      {m.unsorted.length > 0 && (
        <div className="card">
          <button type="button" className="marks-row" style={{ width: "100%", background: "none", border: "none", cursor: "pointer", textAlign: "left", fontFamily: "inherit" }} onClick={() => toggle("_unsorted")}>
            <span style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 700, fontSize: 14 }}>
              {open._unsorted ? <ChevronDown size={14} /> : <ChevronRight size={14} />} Unsorted skills
            </span>
            <span className="card-sub">{m.unsorted.length} - no chapter yet</span>
          </button>
          {open._unsorted && m.unsorted.map(skillRow)}
        </div>
      )}

      {m.loose.length > 0 && (
        <div className="card">
          <div className="card-title">Questions without a skill ({m.loose.length})</div>
          {canAttach ? <div className="card-sub" style={{ marginBottom: 4 }}>Pick a skill for each one. Questions that have a concept written are linked automatically when you refresh the map.</div> : null}
          {m.loose.slice(0, shownLoose).map((x) => <QuestionRow key={x.id} x={x} skillOptions={m.skillOptions} canAttach={canAttach} onPick={pick} />)}
          {m.loose.length > shownLoose && <button type="button" className="btn btn-ghost" style={{ width: "100%", marginTop: 8 }} onClick={() => setShownLoose(shownLoose + 20)}>Show more ({m.loose.length - shownLoose} left)</button>}
        </div>
      )}
    </div>
  );
}
