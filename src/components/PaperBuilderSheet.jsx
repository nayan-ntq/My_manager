import React, { useEffect, useMemo, useState } from "react";
import { X, ArrowUp, ArrowDown, Plus, Wand2, Lock, Unlock, Repeat, Download } from "lucide-react";
import QuestionPicker from "./QuestionPicker";
import QuestionPreview from "./QuestionPreview";
import MathText from "./MathText";
import { toast } from "./Toast";
import { autofill, chapKey } from "../lib/paperbuild";
import * as school from "../lib/school";

export default function PaperBuilderSheet({
  paper,
  grade,
  subject,
  questions,
  patterns,
  canEdit,
  onClose,
  onChanged,
}) {
  const [head, setHead] = useState({
    title: paper.title,
    duration: paper.duration_min ?? "",
    instructions: paper.instructions || "",
    patternId: paper.pattern_id || "",
  });
  const [status, setStatus] = useState(paper.status);
  const [items, setItems] = useState(null);
  const [label, setLabel] = useState("");
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(null);
  const [swap, setSwap] = useState(null);
  const [useMap, setUseMap] = useState({});
  const [planCodes, setPlanCodes] = useState(new Set());

  const qById = useMemo(() => Object.fromEntries(questions.map((q) => [q.id, q])), [questions]);
  const pattern = patterns.find((p) => p.id === head.patternId) || null;
  const editable = canEdit && status === "draft";

  const reload = () =>
    school
      .fetchPaperItems(paper.id)
      .then((rows) =>
        setItems(
          rows.map((r) => ({
            question_id: r.question_id,
            section: r.section_label || "",
            locked: !!r.locked,
          }))
        )
      )
      .catch((e) => {
        toast(e.message || "Couldn't load", "error");
        setItems([]);
      });

  useEffect(() => {
    reload();
    Promise.all([
      school.fetchQuestionUsage(grade.id, subject.id),
      school.fetchGradePlan(grade.id, subject.id).catch(() => []),
    ]).then(([u, pl]) => {
      setUseMap(Object.fromEntries(u.map((r) => [r.question_id, r.uses])));
      const c = new Set();
      for (const l of pl) {
        for (const it of [...(l.classwork_items || []), ...(l.homework_items || [])]) {
          if (it?.text) c.add(String(it.text).trim());
        }
      }
      setPlanCodes(c);
    });
  }, [paper.id]);

  const persist = async (next) => {
    const before = items;
    setItems(next);
    try {
      await school.setPaperItems(
        paper.id,
        next.map((i) => ({
          question_id: i.question_id,
          section: i.section,
          locked: !!i.locked,
        }))
      );
      onChanged();
      return true;
    } catch (e) {
      toast(e.message || "Couldn't save", "error");
      setItems(before);
      return false;
    }
  };

  const saveHead = async () => {
    try {
      await school.updatePaper(paper.id, {
        title: head.title.trim() || paper.title,
        duration_min: head.duration === "" ? null : Number(head.duration),
        instructions: head.instructions.trim() || null,
        pattern_id: head.patternId || null,
      });
      onChanged();
      toast("Details saved");
    } catch (e) {
      toast(e.message || "Couldn't save", "error");
    }
  };

  const setFinal = async (final) => {
    try {
      await school.updatePaper(paper.id, { status: final ? "final" : "draft" });
      setStatus(final ? "final" : "draft");
      onChanged();
      toast(final ? "Marked final" : "Reopened");
    } catch (e) {
      toast(e.message || "Couldn't update", "error");
    }
  };

  const fill = async () => {
    if (!pattern) return;
    const locked = items.filter((i) => i.locked);
    if (
      items.length - locked.length > 0 &&
      !window.confirm(
        `Replace the ${items.length - locked.length} unlocked question${
          items.length - locked.length === 1 ? "" : "s"
        } with a new selection?`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const usage = Object.entries(useMap).map(([question_id, uses]) => ({
        question_id,
        uses,
      }));
      const r = autofill(pattern.rows || [], questions, usage, planCodes, locked);
      if (await persist(r.items)) {
        const bits = [`${r.items.length} questions in the paper`];
        if (r.gaps.length) {
          bits.push(`short: ${r.gaps.map((g) => `${g.label} ${g.got}/${g.need}`).join(", ")}`);
        }
        if (r.offMarks) bits.push(`${r.offMarks} with different marks`);
        toast(bits.join(". "), r.gaps.length ? "error" : "success");
      }
    } finally {
      setBusy(false);
    }
  };

  const addFromBank = async (qs) => {
    const have = new Set(items.map((i) => i.question_id));
    const sec = label.trim() || pattern?.rows?.[0]?.label || "Part A";
    setPicking(false);
    await persist([
      ...items,
      ...qs
        .filter((q) => !have.has(q.id))
        .map((q) => ({ question_id: q.id, section: sec, locked: false })),
    ]);
  };

  const move = (i, d) => {
    const sec = items[i].section;
    let j = i + d;
    while (j >= 0 && j < items.length && items[j].section !== sec) j += d;
    if (j < 0 || j >= items.length) return;
    const n = [...items];
    [n[i], n[j]] = [n[j], n[i]];
    persist(n);
  };

  const setSection = (i, v) =>
    persist(items.map((it, j) => (j === i ? { ...it, section: v } : it)));
  const remove = (i) => persist(items.filter((_, j) => j !== i));
  const toggleLock = (i) =>
    persist(items.map((it, j) => (j === i ? { ...it, locked: !it.locked } : it)));

  const candidates = (i) => {
    const cur = qById[items[i].question_id];
    const row = pattern?.rows?.find((r) => r.label === items[i].section);
    const inPaper = new Set(items.map((x) => x.question_id));
    return questions
      .filter(
        (x) =>
          x.status === "approved" &&
          !inPaper.has(x.id) &&
          (row
            ? (!row.q_type || x.q_type === row.q_type) &&
              (!(row.chapters || []).length || row.chapters.includes(chapKey(x)))
            : !cur || x.q_type === cur.q_type)
      )
      .map((x) => ({
        x,
        s:
          (cur && Number(x.marks) !== Number(cur.marks) ? 1000 : 0) +
          (cur && x.difficulty !== cur.difficulty ? 50 : 0) +
          (cur && chapKey(x) !== chapKey(cur) ? 20 : 0) +
          (useMap[x.id] || 0) * 10 +
          (planCodes.has(x.code) ? 5 : 0) +
          Math.random(),
      }))
      .sort((a, b) => a.s - b.s)
      .slice(0, 5)
      .
