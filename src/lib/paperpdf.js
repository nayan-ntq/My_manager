import katex from "katex";
import * as school from "./school";
import { QTYPES } from "./qbank";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function mathHtml(text) {
  const src = String(text ?? "");
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let out = "", last = 0, m;
  while ((m = re.exec(src))) {
    out += esc(src.slice(last, m.index)).replace(/\n/g, "<br>");
    const display = m[1] !== undefined;
    try { out += katex.renderToString(display ? m[1] : m[2], { displayMode: display, throwOnError: false, output: "html" }); }
    catch (e) { out += esc(m[0]); }
    last = m.index + m[0].length;
  }
  return out + esc(src.slice(last)).replace(/\n/g, "<br>");
}

async function dataUrl(path) {
  const url = await school.questionImageUrl(path);
  if (!url) return null;
  try {
    const blob = await (await fetch(url)).blob();
    return await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(null); r.readAsDataURL(blob); });
  } catch (e) { return null; }
}

/** mode: "paper" (questions only) or "key" (answers and solutions only). Returns a PDF blob. */
export async function makePaperPdf({ paper, grade, subject, items, qById, mode }) {
  const { default: html2canvas } = await import("html2canvas");
  const { jsPDF } = await import("jspdf");
  const list = items.map((i) => ({ ...i, q: qById[i.question_id] })).filter((i) => i.q);
  if (!list.length) throw new Error("There are no questions in this paper yet");
  const total = list.reduce((n, i) => n + Number(i.q.marks || 0), 0);

  const imgs = {};
  const wanted = [];
  for (const i of list) {
    if (mode === "paper" && i.q.q_image) wanted.push(i.q.q_image);
    if (mode === "key" && i.q.s_image) wanted.push(i.q.s_image);
  }
  await Promise.all(wanted.map((p) => dataUrl(p).then((d) => { imgs[p] = d; })));
  const img = (p) => (p && imgs[p] ? `<img src="${imgs[p]}" style="max-width:100%;max-height:260px;margin-top:6px;display:block">` : "");

  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:720px;background:#fff;color:#111;font-family:Inter,Arial,sans-serif;font-size:14px;line-height:1.55";
  document.body.appendChild(host);
  try {
    const blocks = [];
    const add = (html, newPage = false) => {
      const d = document.createElement("div");
      d.style.cssText = "padding:2px 6px 10px;background:#fff";
      d.innerHTML = html;
      host.appendChild(d);
      blocks.push({ el: d, newPage });
    };

    const meta = [`Grade ${grade.name}`, subject.name, paper.duration_min ? `Time: ${paper.duration_min} minutes` : null, `Maximum marks: ${total}`].filter(Boolean).join("  |  ");
    add(`<div style="border-bottom:2px solid #F2790C;padding-bottom:8px"><div style="font-size:22px;font-weight:700">${esc(paper.title)}${mode === "key" ? " - Answer key and solutions" : ""}</div>
      <div style="font-size:12.5px;color:#555;margin-top:2px">${esc(meta)}</div>
      ${mode === "paper" && paper.instructions ? `<div style="font-size:13px;margin-top:8px;white-space:pre-wrap"><b>Instructions:</b> ${esc(paper.instructions)}</div>` : ""}</div>`);

    const sections = [...new Set(list.map((i) => i.section || ""))];
    let n = 0;
    for (const sec of sections) {
      const rows = list.filter((i) => (i.section || "") === sec);
      const secMarks = rows.reduce((s, i) => s + Number(i.q.marks || 0), 0);
      rows.forEach((it, idx) => {
        n++;
        const q = it.q, opts = q.options || [];
        const heading = idx === 0 && sec ? `<div style="font-weight:800;font-size:15px;margin:6px 0 8px;color:#F2790C">${esc(sec)} <span style="font-weight:500;color:#555;font-size:12.5px">(${rows.length} question${rows.length === 1 ? "" : "s"}, ${secMarks} marks)</span></div>` : "";
        if (mode === "paper") {
          add(`${heading}<div style="display:flex;justify-content:space-between;gap:12px"><div style="flex:1"><b>Q${n}.</b> ${mathHtml(q.question)}</div><div style="white-space:nowrap">[${q.marks}]</div></div>
            ${img(q.q_image)}${opts.map((o, k) => `<div style="margin:3px 0 0 22px">(${"ABCD"[k]}) ${mathHtml(o)}</div>`).join("")}`);
        } else {
          const letter = (q.answer || "").toLowerCase();
          const ans = opts.length && "abcd".includes(letter) && letter.length === 1
            ? `${letter.toUpperCase()}${opts["abcd".indexOf(letter)] ? ` - ${mathHtml(opts["abcd".indexOf(letter)])}` : ""}` : mathHtml(q.answer || "-");
          add(`${heading}<div><b>Q${n}.</b> <span style="color:#777;font-size:12px">${esc(q.code)} - ${esc(QTYPES[q.q_type] || q.q_type)} - ${q.marks} mark${Number(q.marks) === 1 ? "" : "s"}</span></div>
            <div style="margin-top:2px"><b>Answer:</b> ${ans}</div>${q.solution ? `<div style="margin-top:2px"><b>Solution:</b> ${mathHtml(q.solution)}</div>` : ""}${img(q.s_image)}`);
        }
      });
    }

    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const pdf = new jsPDF({ unit: "mm", format: "a4" });
    const W = 210, H = 297, M = 12, imgW = W - 2 * M;
    let y = M;
    for (const b of blocks) {
      const canvas = await html2canvas(b.el, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
      let w = imgW, h = (canvas.height / canvas.width) * imgW;
      if (h > H - 2 * M) { h = H - 2 * M; w = (canvas.width / canvas.height) * h; }
      if (y + h > H - M && y > M) { pdf.addPage(); y = M; }
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", M, y, w, h);
      y += h + 1;
    }
    return pdf.output("blob");
  } finally { host.remove(); }
}

export async function sharePdf(blob, name, title) {
  const file = new File([blob], name, { type: "application/pdf" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title }); return "shared"; }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return "downloaded";
}
