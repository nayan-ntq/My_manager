import React, { useEffect, useRef, useState } from "react";
import { X, RotateCcw, RotateCw } from "lucide-react";

function draw(img, rot, c, bright, contrast, maxDim) {
  const swap = rot % 2 === 1;
  const w = swap ? img.height : img.width, h = swap ? img.width : img.height;
  const rotated = document.createElement("canvas");
  rotated.width = w; rotated.height = h;
  const rc = rotated.getContext("2d");
  rc.translate(w / 2, h / 2); rc.rotate((rot * Math.PI) / 2);
  rc.drawImage(img, -img.width / 2, -img.height / 2);
  const sx = (w * c.l) / 100, sy = (h * c.t) / 100;
  const sw = w * (1 - (c.l + c.r) / 100), sh = h * (1 - (c.t + c.b) / 100);
  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(sw * scale)); out.height = Math.max(1, Math.round(sh * scale));
  const oc = out.getContext("2d");
  oc.fillStyle = "#fff"; oc.fillRect(0, 0, out.width, out.height);
  if ("filter" in oc) oc.filter = `brightness(${bright}%) contrast(${contrast}%)`;
  oc.drawImage(rotated, sx, sy, sw, sh, 0, 0, out.width, out.height);
  return out;
}

/** source: a File/Blob, or a URL string. onDone receives a JPEG blob. */
export default function ImageEditSheet({ source, onDone, onClose }) {
  const [img, setImg] = useState(null);
  const [err, setErr] = useState(null);
  const [rot, setRot] = useState(0);
  const [crop, setCrop] = useState({ t: 0, b: 0, l: 0, r: 0 });
  const [bright, setBright] = useState(100);
  const [contrast, setContrast] = useState(100);
  const canvasRef = useRef(null);

  useEffect(() => {
    let objUrl = null;
    const im = new Image();
    if (typeof source === "string") { im.crossOrigin = "anonymous"; im.src = source; }
    else { objUrl = URL.createObjectURL(source); im.src = objUrl; }
    im.onload = () => setImg(im);
    im.onerror = () => setErr("Couldn't open that image");
    return () => { if (objUrl) URL.revokeObjectURL(objUrl); };
  }, [source]);

  useEffect(() => {
    if (!img || !canvasRef.current) return;
    const out = draw(img, rot, crop, bright, contrast, 700);
    const cv = canvasRef.current;
    cv.width = out.width; cv.height = out.height;
    cv.getContext("2d").drawImage(out, 0, 0);
  }, [img, rot, crop, bright, contrast]);

  const done = () => draw(img, rot, crop, bright, contrast, 1400).toBlob((b) => b && onDone(b), "image/jpeg", 0.85);
  const reset = () => { setRot(0); setCrop({ t: 0, b: 0, l: 0, r: 0 }); setBright(100); setContrast(100); };
  const slider = (label, value, set, min, max, step = 1) => (
    <div style={{ marginBottom: 6 }}>
      <div className="card-sub">{label}: {value}</div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} style={{ width: "100%" }} />
    </div>
  );

  return (
    <div className="overlay" onClick={onClose} style={{ zIndex: 60 }}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 className="sheet-title">Edit image</h2>
          <button type="button" className="btn btn-icon" onClick={onClose}><X size={16} /></button>
        </div>
        {err && <div className="auth-error">{err}</div>}
        {!img && !err && <div className="card-sub">Opening...</div>}
        {img && (
          <>
            <div style={{ textAlign: "center", background: "#FAF8F5", borderRadius: 10, padding: 6 }}>
              <canvas ref={canvasRef} style={{ maxWidth: "100%", maxHeight: 320 }} />
            </div>
            <div style={{ display: "flex", gap: 6, margin: "10px 0" }}>
              <button type="button" className="chip-btn" onClick={() => setRot((rot + 3) % 4)}><RotateCcw size={13} /> Left</button>
              <button type="button" className="chip-btn" onClick={() => setRot((rot + 1) % 4)}><RotateCw size={13} /> Right</button>
              <button type="button" className="chip-btn" onClick={reset}>Reset</button>
            </div>
            <div className="field-label" style={{ marginTop: 4 }}>Crop (trim each edge, %)</div>
            {slider("Top", crop.t, (v) => setCrop({ ...crop, t: v }), 0, 45)}
            {slider("Bottom", crop.b, (v) => setCrop({ ...crop, b: v }), 0, 45)}
            {slider("Left", crop.l, (v) => setCrop({ ...crop, l: v }), 0, 45)}
            {slider("Right", crop.r, (v) => setCrop({ ...crop, r: v }), 0, 45)}
            <div className="field-label">Light</div>
            {slider("Brightness", bright, setBright, 60, 160)}
            {slider("Contrast", contrast, setContrast, 60, 180)}
          </>
        )}
        <div className="sheet-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={!img} onClick={done}>Use this image</button>
        </div>
      </div>
    </div>
  );
}
