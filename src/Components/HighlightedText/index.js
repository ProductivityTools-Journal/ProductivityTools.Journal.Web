import React from "react";
import { buildHighlightedSegments } from "utils/searchUtils";

export default function HighlightedText({ text, query }) {
  if (!text) return null;
  if (!query || !String(query).trim()) {
    return <>{text}</>;
  }

  const segments = buildHighlightedSegments(text, query);
  return (
    <>
      {segments.map((seg, idx) =>
        seg.highlighted ? (
          <mark key={idx} className="journal-search-mark">
            {seg.text}
          </mark>
        ) : (
          <React.Fragment key={idx}>{seg.text}</React.Fragment>
        )
      )}
    </>
  );
}
