import React, { useEffect, useState, useCallback } from "react";
import { Plus } from "lucide-react";
import { Segmented } from "./Shared";
import ConfirmDelete from "./ConfirmDelete";
import PatternEditSheet from "./PatternEditSheet";
import PaperBuilderSheet from "./PaperBuilderSheet";
import PaperCompareSheet from "./PaperCompareSheet";
import { toast } from "./Toast";
import { QTYPES } from "../lib/qbank";
import { rowTotals } from "../lib/paperbuild";
import * as school from "../lib/school";

const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true });
const gradeLabel = (n) => (/^\d+$/.test(n) ? `Grade ${n}` : n);

export default function PapersPanel({ userId, schoolId, role, gradeId, classes, testTypes }) {
  const isAdmin = role === "school_admin" || role === "super_admin";
  const isManager = isAdmin || role === "coordinator";
  const [structure, setStructure] = useState(null);
  const [incharges, setIncharges] = useState([]);
  const [pairKey, setPairKey] = useState("");
  const [tab, setTab] = useState("papers");
  const [questions, setQuestions] = useState([]);
  const [patterns, setPatterns] = useState([]);
  const [papers, setPapers] = useState(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: "", kind: "exam", patternId: "" });
  const [editPattern, setEditPattern] = useState(null);
  const [openPaper, setOpenPaper] = useState(null);
  const [compare, setCompare] = useState(false);

  useEffect(() => {
    Promise.all([school.fetchStructure(schoolId), school.fetchIncharges(schoolId)])
      .then(([s, i]) => { setStructure(s); setIncharges(i); })
      .catch((e) => toast(e.message || "Couldn't load", "error"));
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
  const canPattern = canManage || isIncharge;

  const load = useCallback(async () => {
    if (!gid || !sid) { setPapers([]); return; }
    try {
      const [q, pt, pp] = await Promise.all([school.fetchQuestions(gid, sid), school.fetchPatterns(gid, sid), school.fetchPapers(gid, sid)]);
      setQuestions(q); setPatterns(pt); setPapers(pp);
    } catch (e) { toast(e.message || "Couldn't load", "error"); setPapers([]); }
  }, [gid, sid]);
  useEffect(() => { setPapers(null); load(); }, [load]);

  if (!structure) return <div className="card-sub">Loading...</div>;
  if (!pair) return <div className="card"><div className="card-sub">No grade and subject to show yet.</div></div>;

  const types = [...new Set([...(testTypes || []).map((t) => t.name), "Worksheet", "Practice test"])];
  const chapters = [...new Set(questions.filter((x) => x.status !== "archived").map((x) => ((x.chapter_number || x.chapter) ? `${x.chapter_number || ""}|${x.chapter || ""}` : "")).filter(Boolean))].sort(byName)
    .map((k) => { const [n, nm] = k.split("|"); return { key: k, label: `${n ? `Ch ${n}` : ""}${n && nm ? ": " : ""}${nm}` }; });

  const create = async () => {
    if (!form.title.trim()) return toast("Enter a title", "error");
    const kind = canPattern ? form.kind : "worksheet";
    const pat = patterns.find((p) => p.id === form.patternId);
    try {
      const row = await school.createPaper({
        school_id: schoolId, grade_id: gid, subject_id: sid, title: form.title.trim(), kind, pattern_id: pat?.id || null,
        paper_type: pat?.paper_type || (kind === "worksheet" ? "Worksheet" : null), duration_min: pat?.duration_min || null, instructions: pat?.instructions || null,
      });
      setCreating(false); setForm({ title: "", kind: "exam", patternId: "" });
      await load(); setOpenPaper(row);
    } catch (e) { toast(e.message || "Couldn't create", "error"); }
  };
  const removePaper = async (id) => {
    try { await school.deletePaper(id); await load(); toast("Deleted"); } catch (e) { toast(e.message || "Couldn't delete", "error"); }
  };
  const removePattern = async (id) => {
    try { await school.deletePattern(id); await load(); toast("Pattern deleted"); } catch (e) { toast(e.message || "Couldn't delete", "error"); }
  };

  return (
    <div>
      <div className="card">
        <div className="field-label" style={{ marginTop: 0 }}>Grade and subject</div>
        <select className="input" value={pair.key} onChange={(e) => setPairKey(e.target.value)}>
          {pairs.map((p) => <option key={p.key} value={p.key}>{gradeLabel(p.grade.name)} - {p.subject.name}</option>)}
        </select>
        <div style={{ marginTop: 10 }}>
          <Segmented options={[{ value: "papers", label: "Papers" }, { value: "patterns", label: "Patterns" }]} value={tab} onChange={setTab} />
          {(papers || []).length > 0 && <button type="button" className="chip-btn" style={{ marginTop: 8 }} onClick={() => setCompare(true)}>Compare papers and patterns</button>}
        </div>
      </div>

      {tab === "papers" && (
        <>
          <div className="card">
            {!creating ? (
              <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={14} /> New {canPattern ? "paper or worksheet" : "worksheet"}</button>
            ) : (
              <>
                <div className="field-label" style={{ marginTop: 0 }}>Title</div>
                <input className="input" autoFocus placeholder="e.g. IA-1 Mathematics" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
                {canPattern && (
                  <>
                    <div className="field-label">Kind</div>
                    <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                      <option value="exam">Exam paper</option><option value="worksheet">Worksheet</option>
                    </select>
                  </>
                )}
                <div className="field-label">Pattern (optional)</div>
                <select className="input" value={form.patternId} onChange={(e) => setForm({ ...form, patternId: e.target.value })}>
                  <option value="">None, I will pick the questions</option>
                  {patterns.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.paper_type})</option>)}
                </select>
                <div className="sheet-actions">
                  <button type="button" className="btn btn-ghost" onClick={() => setCreating(false)}>Cancel</button>
                  <button type="button" className="btn btn-primary" onClick={create}>Create</button>
                </div>
              </>
            )}
          </div>
          {papers === null ? <div className="card-sub">Loading...</div> : papers.length === 0 ? (
            <div className="card"><div className="card-sub">No papers yet.</div></div>
          ) : papers.map((p) => {
            const n = p.paper_items?.[0]?.count ?? 0;
            const mine = p.created_by === userId;
            return (
              <div className="card" key={p.id}>
                <div className="card-title-row">
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{p.title} <span className="badge-mini">{p.kind === "worksheet" ? "Worksheet" : "Exam"}</span></div>
                    <div className="card-sub">{p.paper_type || ""}{p.paper_type ? " - " : ""}{n} question{n === 1 ? "" : "s"}{p.duration_min ? ` - ${p.duration_min} min` : ""}</div>
                  </div>
                  <span className="badge-mini" style={p.status === "final" ? { color: "#2FA88F", background: "#2FA88F15" } : { color: "#9c9488", background: "#9c948815" }}>{p.status === "final" ? "Final" : "Draft"}</span>
                </div>
                <div className="task-actions">
                  <button type="button" className="btn btn-skip" onClick={() => setOpenPaper(p)}>Open</button>
                  {(mine || canManage) && <ConfirmDelete onConfirm={() => removePaper(p.id)} size={13} />}
                </div>
              </div>
            );
          })}
        </>
      )}

      {tab === "patterns" && (
        <>
          {canPattern && <div className="card"><button type="button" className="btn btn-primary" onClick={() => setEditPattern("new")}><Plus size={14} /> New pattern</button></div>}
          {patterns.length === 0 ? <div className="card"><div className="card-sub">{canPattern ? "No patterns yet. Make one for each exam or paper type." : "No patterns yet. The incharge or coordinator makes them."}</div></div> : patterns.map((p) => {
            const t = rowTotals(p.rows);
            return (
              <div className="card" key={p.id}>
                <div className="card-title-row">
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{p.name} <span className="badge-mini">{p.paper_type}</span></div>
                    <div className="card-sub">{t.count} questions, {t.marks} marks{p.duration_min ? `, ${p.duration_min} min` : ""}</div>
                  </div>
                </div>
                {(p.rows || []).map((r) => (
                  <div key={r.label} className="planner-field">
                    <span className="planner-label">{r.label}:</span> {r.count} x {r.marks} mark{Number(r.marks) === 1 ? "" : "s"}, {r.q_type ? QTYPES[r.q_type] : "any type"}
                    {(r.easy || r.medium || r.hard) ? ` (${r.easy || 0} easy, ${r.medium || 0} medium, ${r.hard || 0} hard)` : ""}
                    {(r.chapters || []).length ? `, ${r.chapters.length} chapter${r.chapters.length === 1 ? "" : "s"}` : ""}
                  </div>
                ))}
                {canPattern && (
                  <div className="task-actions">
                    <button type="button" className="btn btn-skip" onClick={() => setEditPattern(p)}>Edit</button>
                    <ConfirmDelete onConfirm={() => removePattern(p.id)} size={13} />
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}

      {editPattern && (
        <PatternEditSheet pattern={editPattern === "new" ? null : editPattern} grade={pair.grade} subject={pair.subject} schoolId={schoolId}
          chapters={chapters} types={types} onClose={() => setEditPattern(null)} onSaved={async () => { setEditPattern(null); await load(); }} />
      )}
      {compare && <PaperCompareSheet papers={papers || []} patterns={patterns} questions={questions} onClose={() => setCompare(false)} />}
      {openPaper && (
        <PaperBuilderSheet key={openPaper.id} paper={openPaper} grade={pair.grade} subject={pair.subject} questions={questions} patterns={patterns}
          canEdit={openPaper.created_by === userId || canManage} onClose={() => setOpenPaper(null)} onChanged={load} />
      )}
    </div>
  );
}
