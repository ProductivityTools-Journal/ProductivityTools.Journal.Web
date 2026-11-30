export function normalizeCharForSearch(ch) {
  const lower = ch.toLowerCase();
  if (lower === "ł") return "l";
  const decomposed = lower.normalize("NFD");
  for (let i = 0; i < decomposed.length; i++) {
    const code = decomposed.charCodeAt(i);
    if (code < 0x0300 || code > 0x036f) {
      return decomposed[i];
    }
  }
  return lower;
}

export function normalizeForSearch(str) {
  if (!str) return "";
  const input = String(str);
  let out = "";
  for (let i = 0; i < input.length; i++) {
    out += normalizeCharForSearch(input[i]);
  }
  return out;
}

export function tokenizeSearchQuery(query) {
  if (!query) return [];
  const rawTokens = String(query)
    .trim()
    .split(/\s+/)
    .map((t) => normalizeForSearch(t))
    .filter(Boolean);

  const unique = [];
  const seen = new Set();
  for (const token of rawTokens) {
    if (!seen.has(token)) {
      seen.add(token);
      unique.push(token);
      if (unique.length >= 10) break;
    }
  }
  return unique;
}

export function findMatchRanges(text, queryOrTokens) {
  if (!text) return [];
  const tokens = Array.isArray(queryOrTokens)
    ? queryOrTokens.filter(Boolean)
    : tokenizeSearchQuery(queryOrTokens);
  if (tokens.length === 0) return [];

  const normalized = normalizeForSearch(text);
  const rawRanges = [];

  for (const token of tokens) {
    let pos = 0;
    while (pos < normalized.length) {
      const idx = normalized.indexOf(token, pos);
      if (idx === -1) break;
      rawRanges.push([idx, idx + token.length]);
      pos = idx + token.length;
    }
  }

  if (rawRanges.length === 0) return [];

  rawRanges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged = [rawRanges[0]];
  for (let i = 1; i < rawRanges.length; i++) {
    const [start, end] = rawRanges[i];
    const last = merged[merged.length - 1];
    if (start <= last[1]) {
      if (end > last[1]) last[1] = end;
    } else {
      merged.push([start, end]);
    }
  }

  return merged;
}

export function buildHighlightedSegments(text, queryOrTokens) {
  if (!text) return [];
  const str = String(text);
  const ranges = findMatchRanges(str, queryOrTokens);
  if (ranges.length === 0) {
    return [{ text: str, highlighted: false }];
  }

  const segments = [];
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start > cursor) {
      segments.push({ text: str.slice(cursor, start), highlighted: false });
    }
    segments.push({ text: str.slice(start, end), highlighted: true });
    cursor = end;
  }
  if (cursor < str.length) {
    segments.push({ text: str.slice(cursor), highlighted: false });
  }
  return segments;
}

export function splitTitleAndBody(fullText, subject) {
  let firstLine = "";
  let restBody = "";

  if (fullText && String(fullText).trim()) {
    const lines = String(fullText).replace(/\r\n/g, "\n").split("\n");
    const firstIdx = lines.findIndex((l) => l.trim() !== "");
    if (firstIdx >= 0) {
      firstLine = lines[firstIdx].trim();
      restBody = lines
        .slice(firstIdx + 1)
        .join("\n")
        .trim();
    }
  }

  const cleanSubject =
    subject && String(subject).trim() && String(subject).trim().toLowerCase() !== "page"
      ? String(subject).trim()
      : "";

  let title = firstLine;
  if (
    !title ||
    title.toLowerCase() === "page" ||
    title.toLowerCase() === "title"
  ) {
    title = cleanSubject || firstLine || "Notatka bez tytułu";
  }

  return { title, bodyText: restBody };
}

export function buildSnippetAndMatchCount(fullText, bodyText, subject, queryOrTokens) {
  const tokens = Array.isArray(queryOrTokens)
    ? queryOrTokens.filter(Boolean)
    : tokenizeSearchQuery(queryOrTokens);

  const searchableCombined =
    fullText && String(fullText).trim() ? String(fullText) : String(subject || "");

  const normalizedCombined = normalizeForSearch(searchableCombined);
  let totalMatches = 0;
  for (const token of tokens) {
    let pos = 0;
    while (pos < normalizedCombined.length) {
      const idx = normalizedCombined.indexOf(token, pos);
      if (idx === -1) break;
      totalMatches += 1;
      pos = idx + token.length;
    }
  }

  let source = bodyText && String(bodyText).trim() ? String(bodyText) : searchableCombined;
  let collapsed = source.replace(/\s+/g, " ").trim();
  let normalizedSource = normalizeForSearch(collapsed);

  let bestIdx = -1;
  let bestLen = 0;
  for (const token of tokens) {
    const idx = normalizedSource.indexOf(token);
    if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) {
      bestIdx = idx;
      bestLen = token.length;
    }
  }

  if (bestIdx === -1 && bodyText && fullText) {
    collapsed = String(fullText).replace(/\s+/g, " ").trim();
    normalizedSource = normalizeForSearch(collapsed);
    for (const token of tokens) {
      const idx = normalizedSource.indexOf(token);
      if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) {
        bestIdx = idx;
        bestLen = token.length;
      }
    }
  }

  if (!collapsed) {
    return { snippet: "", matchCount: Math.max(totalMatches, 1) };
  }

  const windowRadius = 115;
  if (bestIdx === -1) {
    const head =
      collapsed.length <= 240 ? collapsed : `${collapsed.slice(0, 240).trimEnd()}…`;
    return { snippet: head, matchCount: Math.max(totalMatches, 1) };
  }

  let start = Math.max(0, bestIdx - windowRadius);
  let end = Math.min(collapsed.length, bestIdx + bestLen + windowRadius);

  if (start > 0) {
    const nextSpace = collapsed.indexOf(" ", start);
    if (nextSpace > start && nextSpace - start <= 20 && nextSpace < bestIdx) {
      start = nextSpace + 1;
    }
  }

  if (end < collapsed.length) {
    const prevSpace = collapsed.lastIndexOf(" ", end - 1);
    if (prevSpace > bestIdx + bestLen && end - prevSpace <= 20) {
      end = prevSpace;
    }
  }

  const prefix = start > 0 ? "…" : "";
  const suffix = end < collapsed.length ? "…" : "";
  const snippet = `${prefix}${collapsed.slice(start, end).trim()}${suffix}`;

  return { snippet, matchCount: Math.max(totalMatches, 1) };
}
