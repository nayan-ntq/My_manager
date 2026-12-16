import React, { useEffect, useState, useCallback, useMemo } from "react";
import { ChevronDown, ChevronRight, Sprout, Pencil, Plus, Send, Check } from "lucide-react";
import MathText from "./MathText";
import { ConceptSheet, NewConceptSheet } from "./ConceptSheet";
import { toast } from "./Toast";
import * as school from "../lib/school";

const cmp = (a, b) => (a.chapter_number || "").localeCompare(b.chapter_number || "", undefined, { numeric: true }) || a.name.localeCompare(b.name, undefined, { numeric: true });
const ST = { unsorted: { l: "Unsorted", c: "#9c9488" }, proposed: { l: "Waiting approval", c: "#D9A441" }, approved: { l: "Approved", c: "#2FA88F" } };

function QuestionRow({ x, skillOptions, canAttach, onPick, extras, nameOf, onExtra }) {
  return (
    <div style={{ borderTop: "1px solid #F1ECE3", padding: "8px 0" }}>
      <div className="card-sub mono">{x.code}{x.status === "pending" ? " - pending" : ""}</div>
      <div style={{ fontSize: 13, maxHeight: 56, overflow: "hidden" }}><MathText text={x.question} /></div>
      {canAttach && (
        <>
          <select className="input" style={{ padding: "6px 8px", fontSize: 12.5, marginTop: 6 }} value={x.concept_id || ""} onChange={(e) => onPick(x, e.target.value)}>
            <option value="">{x.concept_id ? "Keep this skill" : "Choose a skill..."}</option>
            {skillOptions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            {x.concept_id && <option value="__none">Remove skill</option>}
          </select>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center", marginTop: 6 }}>
            {extras.map((id) => (
              <span key={id} className="chip-btn" style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                {nameOf(id)}
                <button type="button" onClick={() => onExtra(x, id, false)} style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", padding: 0 }}>x</button>
              </span>
            ))}
            <select className="input" style={{ width: "auto", padding: "5px 8px", fontSize: 12 }} value="" onChange={(e) => e.target.value && onExtra(x, e.target.value, true)}>
              <option value="">+ Also covers...</option>
              {skillOptions.filter((s) => s.id !== x.concept_id && !extras.includes(s.id)).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>
        </>
      )}
    </div>
  );
}

export default function ConceptMapView({ grade, subject, questions, canSeed, canAttach, canApprove, onChanged }) {
  const [map, setMap] = useState(null);
  const [open, setOpen] = useState({});
  const [busy, setBusy] = useState(false);
  const [shownLoose, setShownLoose] = useState(20);
  const [sheet, setSheet] = useState(null);
  const [newFor, setNewFor] = useState(null);

  const load = useCallback(async (quiet) => {
    if (!quiet) setMap(null);
    try { setMap(await school.fetchConceptMap(grade.id, subject.id)); }
    catch (err) { toast(err.message || "Couldn't load the map", "error"); setMap({ concepts: [], links: [], extras: [] }); }
  }, [grade.id, subject.id]);
  useEffect(() => { load(); }, [load]);

  const m = useMemo(() => {
    const concepts = map?.concepts || [], links = map?.links || [], extras = map?.extras || [];
    const byId = Object.fromEntries(concepts.map((c) => [c.id, c]));
    const kids = {}, parentsOf = {};
    for (const l of links) {
      if (l.link_type !== "contains") continue;
      (kids[l.parent_id] = kids[l.parent_id] || []).push(l.child_id);
      (parentsOf[l.child_id] = parentsOf[l.child_id] || []).push(l.parent_id);
    }
    const live = questions.filter((x) => x.status !== "archived");
    const liveById = Object.fromEntries(live.map((x) => [x.id, x]));
    const qBy = {}, extrasOf = {};
    for (const x of live) if (x.concept_id) (qBy[x.concept_id] = qBy[x.concept_id] || []).push(x);
    for (const e of extras) {
      const x = liveById[e.question_id];
      if (!x) continue;
      (extrasOf[x.id] = extrasOf[x.id] || []).push(e.concept_id);
      if (x.concept_id !== e.concept_id) (qBy[e.concept_id] = qBy[e.concept_id] || []).push(x);
    }
    const descend = (id, seen = new Set()) => {
      for (const k of kids[id] || []) if (!seen.has(k)) { seen.add(k); descend(k, seen); }
      return seen;
    };
    const skills = concepts.filter((c) => c.kind === "skill");
    const skillOptions = skills.map((s) => {
      const p = byId[(parentsOf[s.id] || [])[0]];
      return { id: s.id, label: `${p ? `${p.chapter_number ? `Ch ${p.chapter_number}` : p.name} - ` : ""}${s.name}` };
    }).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
    return {
      byId, kids, qBy, extrasOf, descend, skills, skillOptions,
      topics: concepts.filter((c) => c.kind === "topic").sort(cmp),
      unsorted: concepts.filter((c) => c.kind !== "topic" && !parentsOf[c.id]).sort(cmp),
      loose: live.filter((x) => !x.concept_id),
      attached: live.filter((x) => x.concept_id).length, total: live.length,
    };
  }, [map, questions]);

  const act = async (fn, ok) => {
    try { await fn(); await load(true); await onChanged(); toast(ok); return true; }
    catch (err) { toast(err.message || "Couldn't save", "error"); return false; }
  };
  const seed = async () => {
    setBusy(true);
    try {
      const r = await school.seedConceptMap(grade.id, subject.id);
      await load(true); await onChanged();
      toast(`Map updated: ${r.topics} new chapter${r.topics === 1 ? "" : "s"}, ${r.skills} new skill${r.skills === 1 ? "" : "s"}, ${r.attached} question${r.attached === 1 ? "" : "s"} linked`);
    } catch (err) { toast(err.message || "Couldn't build the map", "error"); }
    finally { setBusy(false); }
  };
  const pick = (x, value) => {
    if (!value) return;
    act(() => school.setQuestionConcept(grade.id, subject.id, [x.id], value === "__none" ? null : value), value === "__none" ? "Skill removed" : "Skill attached");
  };
  const setExtra = (x, id, on) => act(() => school.setQuestionExtra(x.id, id, on), on ? "Skill added" : "Removed");
  const toggle = (id) => setOpen({ ...open, [id]: !open[id] });
  const rowProps = (x) => ({ x, skillOptions: m.skillOptions, canAttach, onPick: pick, extras: m.extrasOf[x.id] || [], nameOf: (id) => m.byId[id]?.name || "?", onExtra: setExtra });

  if (!map) return <div className="card-sub">Loading the map...</div>;

  const badge = (c) => c.kind === "topic" ? null : <span className="badge-mini" style={{ color: ST[c.status].c, background: `${ST[c.status].c}15` }}>{ST[c.status].l}</span>;

  const node = (c, depth) => {
    const isOpen = !!open[c.id];
    const children = (m.kids[c.id] || []).map((id) => m.byId[id]).filter(Boolean).sort(cmp);
    const qs = m.qBy[c.id] || [];
    return (
      <div key={c.id} style={{ borderTop: "1px solid #F1ECE3", padding: "6px 0", marginLeft: depth ? 12 : 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button type="button" className="marks-row" style={{ flex: 1, background: "none", border: "none", cursor: "pointer", textAlign: "left", fontFamily: "inherit", padding: "4px 0" }} onClick={() => toggle(c.id)}>
            <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 13.5, fontWeight: 600 }}>
              {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}{c.name}
              {c.kind === "subtopic" && <span className="badge-mini">subtopic</span>}
            </span>
            <span style={{ display: "flex", gap: 4, alignItems: "center" }}>{badge(c)}<span className="badge-mini">{qs.length} q</span></span>
          </button>
          <button type="button" className="chip-btn" style={{ padding: "4px 8px" }} onClick={() => setSheet(c.id)}><Pencil size={11} /></button>
        </div>
        {isOpen && (
          <div style={{ paddingLeft: 17 }}>
            {children.map((ch) => node(ch, depth + 1))}
            {canAttach && c.kind === "subtopic" && <button type="button" className="chip-btn" style={{ margin: "6px 0" }} onClick={() => setNewFor({ parent: c.id })}><Plus size={11} /> Add here</button>}
            {c.kind === "skill" && qs.length === 0 && <div className="card-sub">No questions attached yet.</div>}
            {qs.slice(0, 15).map((x) => <QuestionRow key={x.id} {...rowProps(x)} />)}
            {qs.length > 15 && <div className="card-sub">and {qs.length - 15} more (see the Questions list)</div>}
          </div>
        )}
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
        {canSeed && <div className="card-sub" style={{ marginTop: 6 }}>Safe to run again. It adds what is new and keeps your edits.</div>}
      </div>

      {m.topics.length === 0 && m.unsorted.length === 0 && (
        <div className="card"><div className="card-sub">{canSeed ? "The map is empty. Tap Build the map to create it from your Syllabus chapters and the concepts in the question bank." : "The map has not been built yet."}</div></div>
      )}

      {m.topics.map((t) => {
        const desc = [...m.descend(t.id)].map((id) => m.byId[id]).filter(Boolean);
        const skills = desc.filter((d) => d.kind === "skill");
        const qIds = new Set();
        for (const s of skills) for (const x of m.qBy[s.id] || []) qIds.add(x.id);
        const fresh = desc.filter((d) => d.status === "unsorted").length;
        const waiting = desc.filter((d) => d.status === "proposed").length;
        const isOpen = !!open[t.id];
        const children = (m.kids[t.id] || []).map((id) => m.byId[id]).filter(Boolean).sort(cmp);
        return (
          <div className="card" key={t.id}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button type="button" className="marks-row" style={{ flex: 1, background: "none", border: "none", cursor: "pointer", textAlign: "left", fontFamily: "inherit" }} onClick={() => toggle(t.id)}>
                <span style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 700, fontSize: 14, flexWrap: "wrap" }}>
                  {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  {t.chapter_number ? `Ch ${t.chapter_number}: ` : ""}{t.name}
                  {t.status === "proposed" && <span className="badge-mini" style={{ color: "#D9A441", background: "#D9A44115" }}>not in Syllabus</span>}
                  {waiting > 0 && <span className="badge-mini" style={{ color: "#D9A441", background: "#D9A44115" }}>{waiting} waiting approval</span>}
                </span>
                <span className="card-sub">{skills.length} skill{skills.length === 1 ? "" : "s"} - {qIds.size} q</span>
              </button>
              <button type="button" className="chip-btn" style={{ padding: "4px 8px" }} onClick={() => setSheet(t.id)}><Pencil size={11} /></button>
            </div>
            {isOpen && (
              <div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "8px 0" }}>
                  {canAttach && <button type="button" className="chip-btn" onClick={() => setNewFor({ parent: t.id })}><Plus size={11} /> Add skill or subtopic</button>}
                  {canAttach && fresh > 0 && <button type="button" className="chip-btn" onClick={() => act(() => school.submitChapter(t.id), "Submitted for approval")}><Send size={11} /> Submit chapter ({fresh})</button>}
                  {canApprove && fresh + waiting > 0 && <button type="button" className="chip-btn" style={{ background: "#2FA88F", color: "#fff", borderColor: "transparent" }} onClick={() => act(() => school.reviewChapter(t.id, true), "Chapter approved")}><Check size={11} /> Approve chapter</button>}
                  {canApprove && waiting > 0 && <button type="button" className="chip-btn" onClick={() => act(() => school.reviewChapter(t.id, false), "Sent back")}>Send back</button>}
                </div>
                {children.length === 0 ? <div className="card-sub">Nothing under this chapter yet.</div> : children.map((ch) => node(ch, 0))}
              </div>
            )}
          </div>
        );
      })}

      {m.unsorted.length > 0 && (
        <div className="card">
          <button type="button" className="marks-row" style={{ width: "100%", background: "none", border: "none", cursor: "pointer", textAlign: "left", fontFamily: "inherit" }} onClick={() => toggle("_unsorted")}>
            <span style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 700, fontSize: 14 }}>
              {open._unsorted ? <ChevronDown size={14} /> : <ChevronRight size={14} />} Unsorted
            </span>
            <span className="card-sub">{m.unsorted.length} - not under a chapter yet</span>
          </button>
          {open._unsorted && m.unsorted.map((c) => node(c, 0))}
        </div>
      )}

      {m.loose.length > 0 && (
        <div className="card">
          <div className="card-title">Questions without a skill ({m.loose.length})</div>
          {canAttach ? <div className="card-sub" style={{ marginBottom: 4 }}>Pick a skill for each one. Questions that have a concept written are linked automatically when you refresh the map.</div> : null}
          {m.loose.slice(0, shownLoose).map((x) => <QuestionRow key={x.id} {...rowProps(x)} />)}
          {m.loose.length > shownLoose && <button type="button" className="btn btn-ghost" style={{ width: "100%", marginTop: 8 }} onClick={() => setShownLoose(shownLoose + 20)}>Show more ({m.loose.length - shownLoose} left)</button>}
        </div>
      )}

      {sheet && m.byId[sheet] && (
        <ConceptSheet map={map} id={sheet} qCount={(m.qBy[sheet] || []).length} canEdit={canAttach} onAct={act} onClose={() => setSheet(null)} />
      )}
      {newFor && <NewConceptSheet map={map} parent={newFor.parent} grade={grade} subject={subject} onAct={act} onClose={() => setNewFor(null)} />}
    </div>
  );
}
