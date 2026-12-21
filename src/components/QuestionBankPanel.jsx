import React, { useEffect, useState, useCallback, useRef } from "react";
import { Upload, Download, X, Check, ChevronDown, ChevronRight, Plus, Pencil } from "lucide-react";
import QuestionImage from "./QuestionImage";
import QuestionEditSheet from "./QuestionEditSheet";
import ConceptMapView from "./ConceptMapView";
import { Segmented } from "./Shared";
import MathText from "./MathText";
import ConfirmDelete from "./ConfirmDelete";
import { toast } from "./Toast";
import { QTYPES, DIFFS, normKey, parseQuestions, downloadTemplate } from "../lib/qbank";
import * as school from "../lib/school";

const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true });
const gradeLabel = (n) => (/^\d+$/.test(n) ? `Grade ${n}` : n);
const DIFF_COLOR = { easy: "#2FA88F", medium: "#D9A441", hard: "#E8556B" };
const STATUS_STYLE = { pending: { l: "Pending", c: "#D9A441" }, approved: { l: "Approved", c: "#2FA88F" }, archived: { l: "Archived", c: "#9c9488" } };

function UploadSheet({ parsed, existingKeys, busy, onConfirm, onClose, willBePending }) {
  const seen = new Set();
  const rows = parsed.rows.map((r) => {
    const k = normKey(r.question);
    const dup = existingKeys.has(k) || seen.has(k);
    seen.add(k);
    return { ...r, dup };
  });
  const ready = rows.filter((r) => !r.dup);
  const dups = rows.length - ready.length;
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 className="sheet-title">Check before importing</h2>
          <button type="button" className="btn btn-icon" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="card-sub" style={{ marginBottom: 8 }}>Nothing is saved until you confirm.</div>
        <div className="stat-grid">
          <div className="stat-card"><div className="stat-num" style={{ color: "#2FA88F" }}>{ready.length}</div><div className="stat-label">Ready to import</div></div>
          <div className="stat-card"><div className="stat-num" style={{ color: "#D9A441" }}>{dups}</div><div className="stat-label">Duplicates (skipped)</div></div>
        </div>
        {parsed.errors.length > 0 && (
          <div className="auth-error" style={{ marginTop: 0, marginBottom: 10 }}>
            <b>{parsed.errors.length} row{parsed.errors.length === 1 ? "" : "s"} with problems (not imported):</b>
            {parsed.errors.slice(0, 15).map((e, i) => <div key={i}>Line {e.line}: {e.msg}</div>)}
            {parsed.errors.length > 15 && <div>and {parsed.errors.length - 15} more</div>}
          </div>
        )}
        {willBePending && <div className="autofill-hint" style={{ marginTop: 0 }}>These will wait as Pending until the coordinator approves them.</div>}
        <div className="field-label">First questions, as they will look</div>
        {ready.slice(0, 5).map((r) => (
          <div key={r.line} style={{ borderBottom: "1px solid #F1ECE3", padding: "8px 0", fontSize: 13 }}>
            <div className="card-sub">Line {r.line} - {QTYPES[r.type]} - {r.marks} mark{r.marks === 1 ? "" : "s"} - {DIFFS[r.difficulty]}{r.chapter ? ` - ${r.chapter}` : ""}</div>
            <MathText text={r.question} />
          </div>
        ))}
        {ready.length === 0 && <div className="card-sub">Nothing new to import.</div>}
        <div className="sheet-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={busy || ready.length === 0} onClick={() => onConfirm(ready)}>
            {busy ? "Importing..." : `Import ${ready.length}`}
          </button>
        </div>
      </div>
    </div>
  );
}

function QuestionCard({ x, canManage, canEdit, isAdmin, onStatus, onDelete, onEdit, usage }) {
  const [open, setOpen] = useState(false);
  const st = STATUS_STYLE[x.status];
  const opts = x.options || [];
  return (
    <div className="card">
      <div className="card-title-row">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
          <span className="mono" style={{ fontWeight: 800, fontSize: 12.5 }}>{x.code}</span>
          <span className="badge-mini">{QTYPES[x.q_type]}</span>
          <span className="badge-mini">{x.marks} mark{Number(x.marks) === 1 ? "" : "s"}</span>
          <span className="badge-mini" style={{ color: DIFF_COLOR[x.difficulty], background: `${DIFF_COLOR[x.difficulty]}15` }}>{DIFFS[x.difficulty]}</span>
          {canManage && <span className="badge-mini" style={{ color: st.c, background: `${st.c}15` }}>{st.l}</span>}
          {usage && <span className="badge-mini" style={{ color: usage.any ? "#5B7FDB" : "#9c9488", background: usage.any ? "#5B7FDB15" : "#9c948815" }}>
            {usage.any ? `${[usage.inPlan ? "In plan" : null, usage.papers ? `${usage.papers} paper${usage.papers === 1 ? "" : "s"}` : null].filter(Boolean).join(", ")}${usage.last ? `, last ${new Date(usage.last).toLocaleDateString([], { day: "numeric", month: "short" })}` : ""}` : "Never used"}
          </span>}
          {canEdit && <button type="button" className="chip-btn" style={{ padding: "3px 9px" }} onClick={() => onEdit(x)}><Pencil size={11} /> Edit</button>}
        </div>
      </div>
      {(x.chapter || x.chapter_number || x.concept) && (
        <div className="card-sub" style={{ marginBottom: 6 }}>
          {x.chapter_number ? `Ch ${x.chapter_number}` : ""}{x.chapter ? `${x.chapter_number ? ": " : ""}${x.chapter}` : ""}{x.concept ? ` - ${x.concept}` : ""}
        </div>
      )}
      <div style={{ fontSize: 14, lineHeight: 1.55 }}><MathText text={x.question} /></div>
      {x.q_image && <QuestionImage path={x.q_image} />}
      {opts.length > 0 && (
        <div style={{ marginTop: 6 }}>
          {opts.map((o, i) => (
            <div key={i} style={{ fontSize: 13.5, padding: "2px 0", display: "flex", gap: 6 }}>
              <b>{"ABCD"[i]}.</b><MathText text={o} />
            </div>
          ))}
        </div>
      )}
      {(x.tags || []).length > 0 && <div className="card-sub" style={{ marginTop: 6 }}>{x.tags.map((t) => `#${t}`).join("  ")}</div>}
      <button type="button" className="expand-toggle" onClick={() => setOpen(!open)}>
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />} Answer and solution
      </button>
      {open && (
        <div style={{ background: "#FAF8F5", border: "1px solid #ECE6DE", borderRadius: 10, padding: 10, marginTop: 4, fontSize: 13.5 }}>
          <div><b>Answer:</b> {opts.length > 0 && x.answer && "abcd".includes(x.answer.toLowerCase()) ? <>{x.answer.toUpperCase()}{opts["abcd".indexOf(x.answer)] ? <> - <MathText text={opts["abcd".indexOf(x.answer)]} /></> : null}</> : <MathText text={x.answer || "-"} />}</div>
          {x.solution && <div style={{ marginTop: 6 }}><b>Solution:</b> <MathText text={x.solution} /></div>}
          {x.s_image && <QuestionImage path={x.s_image} />}
          {x.source && <div className="card-sub" style={{ marginTop: 6 }}>Source: {x.source}</div>}
        </div>
      )}
      {canManage && (
        <div className="task-actions">
          {x.status === "pending" && <button type="button" className="btn btn-done" onClick={() => onStatus([x.id], "approved")}><Check size={13} /> Approve</button>}
          {x.status !== "archived" && <button type="button" className="btn btn-skip" onClick={() => onStatus([x.id], "archived")}>Archive</button>}
          {x.status === "archived" && <button type="button" className="btn btn-skip" onClick={() => onStatus([x.id], "approved")}>Restore</button>}
          {isAdmin && <ConfirmDelete onConfirm={() => onDelete(x.id)} size={13} />}
        </div>
      )}
    </div>
  );
}

export default function QuestionBankPanel({ userId, schoolId, role, gradeId, classes }) {
  const isAdmin = role === "school_admin" || role === "super_admin";
  const isManager = isAdmin || role === "coordinator";
  const [structure, setStructure] = useState(null);
  const [incharges, setIncharges] = useState([]);
  const [pairKey, setPairKey] = useState("");
  const [questions, setQuestions] = useState(null);
  const [f, setF] = useState({ q: "", chapter: "", type: "", diff: "", marks: "", status: "", tag: "" });
  const [shown, setShown] = useState(30);
  const [parsed, setParsed] = useState(null);
  const [editing, setEditing] = useState(null); // a question, or "new"
  const [view, setView] = useState("list"); // list | map
  const [usage, setUsage] = useState({});
  const [planCodes, setPlanCodes] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const [s, inc] = await Promise.all([school.fetchStructure(schoolId), school.fetchIncharges(schoolId)]);
        setStructure(s); setIncharges(inc);
      } catch (err) { toast(err.message || "Couldn't load", "error"); }
    })();
  }, [schoolId]);

  const pairs = [];
  if (structure) {
    const seen = new Set();
    const g = (id) => structure.grades.find((x) => x.id === id);
    const s = (id) => structure.subjects.find((x) => x.id === id);
    const add = (grade, subject) => {
      if (!grade || !subject) return;
      const key = `${grade.id}|${subject.id}`;
      if (!seen.has(key)) { seen.add(key); pairs.push({ key, grade, subject }); }
    };
    if (isManager) {
      for (const ss of structure.sectionSubjects) {
        const sec = structure.sections.find((x) => x.id === ss.section_id);
        const gr = sec && g(sec.grade_id);
        if (gr && (role !== "coordinator" || !gradeId || gr.id === gradeId)) add(gr, s(ss.subject_id));
      }
    }
    for (const inc of incharges.filter((i) => i.user_id === userId)) add(g(inc.grade_id), s(inc.subject_id));
    for (const c of classes || []) if (c.grade_id && c.subject_id) add(g(c.grade_id), s(c.subject_id));
    pairs.sort((a, b) => byName(a.grade.name, b.grade.name) || byName(a.subject.name, b.subject.name));
  }
  const pair = pairs.find((p) => p.key === pairKey) || pairs[0] || null;
  const gid = pair?.grade.id, sid = pair?.subject.id;
  const isIncharge = !!pair && incharges.some((i) => i.user_id === userId && i.grade_id === gid && i.subject_id === sid);
  const canManage = isManager && (role !== "coordinator" || !gradeId || gid === gradeId);
  const canUpload = canManage || isIncharge;

  const load = useCallback(async () => {
    if (!gid || !sid) { setQuestions([]); return; }
    setQuestions(null);
        try {
      setQuestions(await school.fetchQuestions(gid, sid));
      if (canUpload) {
        const [u, pl] = await Promise.all([school.fetchQuestionUsage(gid, sid), school.fetchGradePlan(gid, sid).catch(() => [])]);
        setUsage(Object.fromEntries(u.map((r) => [r.question_id, r])));
        const codes = new Set();
        for (const l of pl) for (const it of [...(l.classwork_items || []), ...(l.homework_items || [])]) if (it?.text) codes.add(String(it.text).trim());
        setPlanCodes(codes);
      }
    }
    catch (err) { toast(err.message || "Couldn't load the questions", "error"); setQuestions([]); }
  }, [gid, sid, canUpload]);
  useEffect(() => { load(); setShown(30); }, [load]);

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try { setParsed(parseQuestions(await file.text())); }
    catch (err) { toast("Couldn't read that file", "error"); }
  };
  const confirmImport = async (rows) => {
    setBusy(true);
    try {
      let inserted = 0, dup = 0; const errs = [];
      for (let i = 0; i < rows.length; i += 150) {
        const chunk = rows.slice(i, i + 150).map(({ line, ...r }) => r);
        const r = await school.importQuestions(gid, sid, chunk);
        inserted += r.inserted; dup += r.duplicates; errs.push(...(r.errors || []));
      }
      setParsed(null);
      try { await school.syncSyllabusFromBank(schoolId); } catch (e) { /* syllabus sync is best effort */ }
      await load();
      toast(`Imported ${inserted} question${inserted === 1 ? "" : "s"}${dup ? `, ${dup} duplicate${dup === 1 ? "" : "s"} skipped` : ""}${errs.length ? `, ${errs.length} failed` : ""}`, errs.length ? "error" : "success");
    } catch (err) { toast(err.message || "Import failed", "error"); }
    finally { setBusy(false); }
  };
  const setStatus = async (ids, status) => {
    try { await school.setQuestionStatus(ids, status); await load(); toast(status === "approved" ? "Approved" : status === "archived" ? "Archived" : "Updated"); }
    catch (err) { toast(err.message || "Couldn't update", "error"); }
  };
  const remove = async (id) => {
    try { await school.deleteQuestion(id); await load(); toast("Question deleted"); }
    catch (err) { toast(err.message || "Couldn't delete", "error"); }
  };

  if (!structure) return <div className="card-sub">Loading...</div>;
  if (!pair) return <div className="card"><div className="card-sub">No question banks to show yet. You see the banks of the subjects you teach, or lead as planning incharge.</div></div>;

  const all = questions || [];
  if (view === "map") {
    return (
      <div>
        <div className="card">
          <div className="field-label" style={{ marginTop: 0 }}>Question bank</div>
          <select className="input" value={pair.key} onChange={(e) => setPairKey(e.target.value)}>
            {pairs.map((p) => <option key={p.key} value={p.key}>{gradeLabel(p.grade.name)} - {p.subject.name}</option>)}
          </select>
          <div style={{ marginTop: 10 }}>
            <Segmented options={[{ value: "list", label: "Questions" }, { value: "map", label: "Skill map" }]} value={view} onChange={setView} />
          </div>
        </div>
        <ConceptMapView key={pair.key} grade={pair.grade} subject={pair.subject} questions={all} canSeed={canUpload} canAttach={canUpload} canApprove={canManage} onChanged={load} />
      </div>
    );
  }
  const chapters = [...new Set(all.map((x) => (x.chapter_number || x.chapter) ? `${x.chapter_number || ""}|${x.chapter || ""}` : "").filter(Boolean))].sort((a, b) => byName(a, b));
  const markValues = [...new Set(all.map((x) => Number(x.marks)))].sort((a, b) => a - b);
  const tagValues = [...new Set(all.flatMap((x) => x.tags || []))].sort();
  const usedInfo = (x) => { const u = usage[x.id]; const inPlan = planCodes.has(x.code); return { papers: u?.uses || 0, last: u?.last_used || null, inPlan, any: !!u || inPlan }; };
  const needle = f.q.trim().toLowerCase();
  const filtered = all.filter((x) =>
    (f.status ? x.status === f.status : x.status !== "archived") &&
    (!f.chapter || `${x.chapter_number || ""}|${x.chapter || ""}` === f.chapter) &&
    (!f.type || x.q_type === f.type) && (!f.diff || x.difficulty === f.diff) &&
    (!f.marks || Number(x.marks) === Number(f.marks)) && (!f.tag || (x.tags || []).includes(f.tag)) &&
    (!f.use || (f.use === "unused" ? !usedInfo(x).any : usedInfo(x).any)) &&
    (!needle || [x.question, x.code, x.concept, x.source, x.solution].some((v) => (v || "").toLowerCase().includes(needle)))
  );
  const pendingShown = filtered.filter((x) => x.status === "pending");
  const existingKeys = new Set(all.map((x) => x.text_key));
  const sel = (key, opts, label) => (
    <select className="input" value={f[key]} onChange={(e) => { setF({ ...f, [key]: e.target.value }); setShown(30); }}>
      <option value="">{label}</option>
      {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );

  return (
    <div>
      <div className="card">
        <div className="field-label" style={{ marginTop: 0 }}>Question bank</div>
        <select className="input" value={pair.key} onChange={(e) => { setPairKey(e.target.value); setF({ q: "", chapter: "", type: "", diff: "", marks: "", status: "", tag: "" }); }}>
          {pairs.map((p) => <option key={p.key} value={p.key}>{gradeLabel(p.grade.name)} - {p.subject.name}</option>)}
        </select>
        <div className="card-sub" style={{ marginTop: 6 }}>
          {questions === null ? "Loading..." : `${all.filter((x) => x.status !== "archived").length} questions`}
          {canUpload ? "" : ". Teachers see approved questions only."}
        </div>
        {canUpload && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
            <button type="button" className="btn btn-primary" style={{ padding: "9px 14px" }} onClick={() => fileRef.current?.click()}><Upload size={14} /> Upload CSV</button>
            <button type="button" className="btn btn-ghost" style={{ padding: "9px 14px" }} onClick={() => setEditing("new")}><Plus size={14} /> Add question</button>
            <button type="button" className="btn btn-ghost" style={{ padding: "9px 14px" }} onClick={downloadTemplate}><Download size={14} /> Template</button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: "none" }} onChange={onFile} />
          </div>
        )}
        {canUpload && !canManage && <div className="card-sub" style={{ marginTop: 6 }}>As planning incharge, your uploads wait for the coordinator's approval.</div>}
        <div style={{ marginTop: 10 }}>
          <Segmented options={[{ value: "list", label: "Questions" }, { value: "map", label: "Skill map" }]} value={view} onChange={setView} />
        </div>
      </div>

      <div className="card">
        <input className="input" placeholder="Search question, code, concept, solution..." value={f.q} onChange={(e) => { setF({ ...f, q: e.target.value }); setShown(30); }} />
        <div className="cwhw-filter-row" style={{ marginTop: 8 }}>
          {sel("chapter", chapters.map((c) => { const [n, name] = c.split("|"); return [c, `${n ? `Ch ${n}` : ""}${n && name ? ": " : ""}${name}`]; }), "All chapters")}
          {sel("type", Object.entries(QTYPES), "All types")}
        </div>
        <div className="cwhw-filter-row" style={{ marginBottom: 0 }}>
          {sel("diff", Object.entries(DIFFS), "Any difficulty")}
          {sel("marks", markValues.map((m) => [m, `${m} mark${m === 1 ? "" : "s"}`]), "Any marks")}
        </div>
        <div className="cwhw-filter-row" style={{ margin: "8px 0 0" }}>
          {tagValues.length > 0 && sel("tag", tagValues.map((t) => [t, `#${t}`]), "Any tag")}
          {(canUpload) && sel("status", [["pending", "Pending"], ["approved", "Approved"], ["archived", "Archived"]], "All except archived")}
          {canUpload && sel("use", [["unused", "Never used"], ["used", "Used"]], "Any use")}
        </div>
        <div className="card-sub" style={{ marginTop: 8 }}>{filtered.length} match{filtered.length === 1 ? "" : "es"}</div>
        {canManage && pendingShown.length > 0 && (
          <button type="button" className="btn btn-done" style={{ marginTop: 8 }} onClick={() => setStatus(pendingShown.map((x) => x.id), "approved")}>
            <Check size={13} /> Approve the {pendingShown.length} pending shown
          </button>
        )}
      </div>

      {questions === null ? <div className="card-sub">Loading...</div> : filtered.length === 0 ? (
        <div className="card"><div className="card-sub">{all.length === 0 ? (canUpload ? "No questions yet. Download the template, fill it in and upload it." : "No approved questions yet.") : "Nothing matches these filters."}</div></div>
      ) : (
        <>
          {filtered.slice(0, shown).map((x) => <QuestionCard key={x.id} x={x} canManage={canManage} canEdit={canUpload} isAdmin={isAdmin} onStatus={setStatus} onDelete={remove} onEdit={setEditing} usage={canUpload ? usedInfo(x) : null} />)}
          {filtered.length > shown && <button type="button" className="btn btn-ghost" style={{ width: "100%" }} onClick={() => setShown(shown + 30)}>Show more ({filtered.length - shown} left)</button>}
        </>
      )}

      {editing && (
        <QuestionEditSheet question={editing === "new" ? null : editing} grade={pair.grade} subject={pair.subject} schoolId={schoolId}
          onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); try { await school.syncSyllabusFromBank(schoolId); } catch (e) { /* best effort */ } await load(); }} />
      )}
      {parsed && (
        <UploadSheet parsed={parsed} existingKeys={existingKeys} busy={busy} willBePending={!canManage}
          onConfirm={confirmImport} onClose={() => !busy && setParsed(null)} />
      )}
    </div>
  );
}
