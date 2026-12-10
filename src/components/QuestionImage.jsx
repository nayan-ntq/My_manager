import React, { useEffect, useState } from "react";
import * as school from "../lib/school";

export default function QuestionImage({ path }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let on = true;
    school.questionImageUrl(path).then((u) => { if (on) setUrl(u); });
    return () => { on = false; };
  }, [path]);
  if (!url) return <div className="card-sub">Loading image...</div>;
  return <img src={url} alt="" style={{ maxWidth: "100%", borderRadius: 8, marginTop: 6, border: "1px solid #ECE6DE" }} />;
}
