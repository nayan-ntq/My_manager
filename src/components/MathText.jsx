import React from "react";
import katex from "katex";
import "katex/dist/katex.min.css";

function render(tex, display) {
  try { return katex.renderToString(tex, { displayMode: display, throwOnError: false, output: "html" }); }
  catch (e) { return null; }
}

export default function MathText({ text, style }) {
  if (!text) return null;
  const parts = [];
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ t: "text", v: text.slice(last, m.index) });
    parts.push({ t: "math", v: m[1] !== undefined ? m[1] : m[2], d: m[1] !== undefined });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ t: "text", v: text.slice(last) });
  return (
    <span style={{ whiteSpace: "pre-wrap", ...style }}>
      {parts.map((p, i) => p.t === "text"
        ? <React.Fragment key={i}>{p.v}</React.Fragment>
        : <span key={i} dangerouslySetInnerHTML={{ __html: render(p.v, p.d) || "" }} />)}
    </span>
  );
}
