import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import MathText from "./MathText";
import ImageEditSheet from "./ImageEditSheet";
import { toast } from "./Toast";
import { QTYPES, DIFFS, REF_KINDS } from "../lib/qbank";
import * as school from "../lib/school";
import * as db from "../lib/db";

function ImageField({ label, img, setImg }) {
  const fileRef = useRef(null);
  const [editor, setEditor] = useState(null);
  useEffect(() => {
    if (img.path && !img.url && !img.removed) {
      school.questionImageUrl(img.path).then((u) => u && setImg((p) => ({ ...p, url: u })));
    }
  }, [img.path]);
  const shown = !img.removed && img.url;
  return (
    <div>
      <div className="field-label">{label}</div>
      {shown && <img src={img.url} alt="" style={{ maxWidth: "100%", maxHeight: 200, borderRadius: 8, border: "1px solid #ECE6DE", marginBottom: 6 }} />}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button type="button" className="chip-btn" onClick={() => fileRef.current?.click()}>{shown ? "Replace photo" : "Add photo"}</button>
        {shown && <button type="button" className="chip-btn" onClick={() => setEditor(img.blob || img.url)}>Edit image</button>}
        {shown && <button type="button" className="chip-btn" onClick={() => setImg({ path: img.path, blob: null, url: null, removed: true })}>Remove</button>}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) setEditor(f);
        }}
      />
      {editor && (
        <ImageEditSheet
          source={editor}
          onClose={() => setEditor(null)}
          onDone={(blob) => {
            setImg({ path: img.path, blob, url: URL.createObjectURL(blob), removed: false });
            setEditor(null);
          }}
        />
      )}
    </div>
  );
}

export default function QuestionEditSheet({ question, grade, subject, schoolId, onClose, onSaved }) {
  const x = question;
  const [form, setForm] = useState({
    chapter_number: x?.chapter_number || "",
    chapter: x?.chapter || "",
    concept: x?.concept || "",
    type: x?.q_type || "short",
    marks: x?.marks ?? 1,
    difficulty: x?.difficulty || "medium",
    question: x?.question || "",
    options: [0, 1, 2, 3].map((i) => (x?.options || [])[i] || ""),
    answer: x?.answer || "",
    solution: x?.solution || "",
    source: x?.source || "",
    tags: (x?.tags || []).join("; "),
    ref_kind: x?.ref_kind || "exercise",
    ref_name: x?.ref_name || "",
    q_no: x?.q_no ?? "",
    sub_part: x?.sub_part || "",
  });
  const [qImg, setQImg] = useState({ path: x?.q_image || null, blob: null, url: null, removed: false });
  const [sImg, setSImg] = useState({ path: x?.s_image || null, blob: null, url: null, removed: false });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const [err, setErr] = useState(null);
  const [syl, setSyl] = useState([]);
  const [skills, setSkills] = useState([]);
  const [manualChap, setManualChap] = useState(false);

  useEffect(() => {
    db.fetchSyllabus(schoolId, grade.name, subject.name)
      .then((r) => setSyl(r.filter((c) => c.kind === "syllabus")))
      .catch(() => setSyl([]));
    school
      .fetchConceptMap(grade.id, subject.id)
      .then(({ concepts, links }) => {
        const byId = Object.fromEntries(concepts.map((c) => [c.id, c]));
        setSkills(
          concepts
            .filter((c) => c.kind === "skill")
            .map((c) => {
              const l = links.find((k) => k.child_id === c.id && k.link_type === "contains");
              return { name: c.name, chapter_number: l ? byId[l.parent_id]?.chapter_number || "" : "" };
            })
        );
      })
      .catch(() => setSkills([]));
  }, [grade.id, subject.id]);

  const chapKey = `${form.chapter_number}|${form.chapter}`;
  const inSyl = syl.some((c) => `${c.chapter_number || ""}|${c.chapter_name}` === chapKey);
  const showManual = manualChap || syl.length === 0 || (chapKey !== "|" && !inSyl);
  const sameCh = form.chapter_number ? skills.filter((s) => s.chapter_number === form.chapter_number) : [];
  const skillNames = [...new Set((sameCh.length ? sameCh : skills).map((s) => s.name))].sort();

  const pickChapter = (v) => {
    if (v === "__other") {
      setManualChap(true);
      return;
    }
    setManualChap(false);
    const c = syl.find((s) => `${s.chapter_number || ""}|${s.chapter_name}` === v);
    setForm((f) => ({ ...f, chapter_number: c?.chapter_number || "", chapter: c?.chapter_name || "" }));
  };

  const fail = (m) => { setErr(m); toast(m, "error"); };
  const save = async () => {
    setErr(null);
    const q = form.question.trim();
    if (!q) return fail("Enter the question", "error");
    let options = [];
    let answer = form.answer.trim();
    if (form.type === "mcq") {
      options = form.options.map((o) => o.trim());
      while (options.length && !options[options.length - 1]) options.pop();
      if (options.length < 2 || options.some((o) => !o)) return fail("An MCQ needs at least two options, filled in order", "error");
      if (!"abcd".slice(0, options.length).includes(answer.toLowerCase()) || !answer) return fail("Choose the correct option", "error");
      answer = answer.toLowerCase();
    } else if (form.type === "truefalse" && !["True", "False"].includes(answer)) {
      return fail("Choose True or False", "error");
    }
    if (!(Number(form.marks) > 0)) return fail("Marks must be above 0", "error");

    setBusy(true);
    setErr(null);
    const id = x?.id || crypto.randomUUID();
    const uploaded = [];
    const drop = [];
    try {
      const commit = async (img, kind, old) => {
        if (img.blob) {
          const p = await school.uploadQuestionImage(schoolId, id, kind, img.blob);
          uploaded.push(p);
          if (old) drop.push(old);
          return p;
        }
        if (img.removed) {
          if (old) drop.push(old);
          return null;
        }
        return old || null;
      };
      const qPath = await commit(qImg, "q", x?.q_image);
      const sPath = await commit(sImg, "s", x?.s_image);
      await school.saveQuestion(x ? x.id : id, grade.id, subject.id, {
        chapter_number: form.chapter_number,
        chapter: form.chapter,
        concept: form.concept,
        type: form.type,
        marks: Number(form.marks),
        difficulty: form.difficulty,
        question: q,
        options,
        answer,
        solution: form.solution,
        source: form.source,
        tags: form.tags
          .split(/[;,]/)
          .map((t) => t.trim())
          .filter(Boolean),
        q_image: qPath,
        s_image: sPath,
      });
      school.removeQuestionImages(drop).catch(() => {});
      try {
        await school.setQuestionRef(x ? x.id : id, { kind: form.ref_kind, name: form.ref_name, qno: form.q_no, sub: form.sub_part });
      } catch (e) { toast("Saved, but the textbook reference was not saved: " + e.message, "error"); }
      toast(x ? "Question updated" : "Question added");
      onSaved();
    } catch (err) {
      school.removeQuestionImages(uploaded).catch(() => {});
      setErr(err.message || "Couldn't save");
      toast(err.message || "Couldn't save", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 className="sheet-title">{x ? `Edit ${x.code}` : "Add a question"}</h2>
          <button type="button" className="btn btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="card-sub" style={{ marginBottom: 6 }}>
          Grade {grade.name} - {subject.name}. Formulas go between dollar signs, like $\frac{"{3}{4}"}$.
        </div>

        <div className="field-label">Chapter (from the Syllabus)</div>
        <select
          className="input"
          value={inSyl ? chapKey : showManual && (manualChap || chapKey !== "|") ? "__other" : ""}
          onChange={(e) => pickChapter(e.target.value)}
        >
          <option value="">Choose a chapter...</option>
          {syl.map((c) => {
            const k = `${c.chapter_number || ""}|${c.chapter_name}`;
            return (
              <option key={c.id} value={k}>
                {c.chapter_number ? `Ch ${c.chapter_number}: ` : ""}
                {c.chapter_name}
              </option>
            );
          })}
          <option value="__other">Other (type it)</option>
        </select>
        {syl.length === 0 && <div className="card-sub">No chapters in the Syllabus for this grade and subject yet, so type the chapter below.</div>}
        {showManual && (
          <div className="row-2" style={{ marginTop: 8 }}>
            <div>
              <div className="field-label" style={{ marginTop: 0 }}>Chapter no.</div>
              <input className="input" value={form.chapter_number} onChange={(e) => set("chapter_number", e.target.value)} />
            </div>
            <div>
              <div className="field-label" style={{ marginTop: 0 }}>Chapter name</div>
              <input className="input" value={form.chapter} onChange={(e) => set("chapter", e.target.value)} />
            </div>
          </div>
        )}

        <div className="field-label">Concept / skill</div>
        <input
          className="input"
          list="qe-skills"
          placeholder="Pick a suggestion or type a new one"
          value={form.concept}
          onChange={(e) => set("concept", e.target.value)}
        />
        <datalist id="qe-skills">
          {skillNames.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>

                <div className="field-label">Textbook position</div>
        <div className="row-2">
          <select className="input" value={form.ref_kind} onChange={(e) => set("ref_kind", e.target.value)}>
            {Object.entries(REF_KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <input className="input" placeholder="Ex 3.1, W/S 2" value={form.ref_name} onChange={(e) => set("ref_name", e.target.value)} />
        </div>
        <div className="row-2" style={{ marginTop: 8 }}>
          <input type="number" min="1" className="input" placeholder="Question no." value={form.q_no} onChange={(e) => set("q_no", e.target.value)} />
          <input className="input" placeholder="Sub-part (a, or a-ii)" value={form.sub_part} onChange={(e) => set("sub_part", e.target.value)} />
        </div>

        <div className="row-2">
          <div>
            <div className="field-label">Source (optional)</div>
            <select className="input" value={form.type} onChange={(e) => set("type", e.target.value)}>
              {Object.entries(QTYPES).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
         <div>
            <div className="field-label">Marks</div>
            <input type="number" min="0" step="0.5" className="input" value={form.marks} onChange={(e) => set("marks", e.target.value)} />
          </div>
        </div>

        <div className="field-label">Difficulty</div>
        <select className="input" value={form.difficulty} onChange={(e) => set("difficulty", e.target.value)}>
          {Object.entries(DIFFS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>

        <div className="field-label">Question</div>
        <textarea className="input textarea" style={{ minHeight: 90 }} value={form.question} onChange={(e) => set("question", e.target.value)} />
        {form.question.includes("$") && (
          <div style={{ background: "#FAF8F5", borderRadius: 8, padding: 8, marginTop: 6, fontSize: 13.5 }}>
            <MathText text={form.question} />
          </div>
        )}
        <ImageField label="Question image (optional)" img={qImg} setImg={setQImg} />

        {form.type === "mcq" && (
          <>
            <div className="field-label">Options</div>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 6 }}>
                <b style={{ width: 16 }}>{"ABCD"[i]}</b>
                <input
                  className="input"
                  value={form.options[i]}
                  onChange={(e) => set("options", form.options.map((o, j) => (j === i ? e.target.value : o)))}
                />
              </div>
            ))}
          </>
        )}

        <div className="field-label">Answer</div>
        {form.type === "mcq" ? (
          <select className="input" value={form.answer} onChange={(e) => set("answer", e.target.value)}>
            <option value="">Choose...</option>
            {[0, 1, 2, 3].map((i) => (
              <option key={i} value={"abcd"[i]}>
                {"ABCD"[i]}
              </option>
            ))}
          </select>
        ) : form.type === "truefalse" ? (
          <select className="input" value={form.answer} onChange={(e) => set("answer", e.target.value)}>
            <option value="">Choose...</option>
            <option value="True">True</option>
            <option value="False">False</option>
          </select>
        ) : (
          <input className="input" value={form.answer} onChange={(e) => set("answer", e.target.value)} />
        )}

        <div className="field-label">Solution (teachers only)</div>
        <textarea className="input textarea" style={{ minHeight: 80 }} value={form.solution} onChange={(e) => set("solution", e.target.value)} />
        {form.solution.includes("$") && (
          <div style={{ background: "#FAF8F5", borderRadius: 8, padding: 8, marginTop: 6, fontSize: 13.5 }}>
            <MathText text={form.solution} />
          </div>
        )}
        <ImageField label="Solution image (optional)" img={sImg} setImg={setSImg} />

        <div className="row-2">
          <div>
            <div className="field-label">Source (optional)</div>
            <input className="input" value={form.source} onChange={(e) => set("source", e.target.value)} />
          </div>
          <div>
            <div className="field-label">Tags (semicolon-separated)</div>
            <input className="input" value={form.tags} onChange={(e) => set("tags", e.target.value)} />
          </div>
        </div>

        {err && <div className="auth-error">{err}</div>}
        <div className="sheet-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
            {busy ? "Saving..." : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
