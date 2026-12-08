export const NOTE_UPDATES_CHANNEL = "pt-journal-note-updates";

export function isLightweightNoteRoute(pathname) {
  return /^\/note\//i.test(pathname || "");
}

export function buildNoteWindowUrl(pageId, mode = "readonly") {
  const encodedId = encodeURIComponent(pageId);
  const query = mode === "edit" ? "?mode=edit" : "";
  return `/note/${encodedId}${query}`;
}

export function openNoteInNewWindow(pageId, mode = "readonly") {
  if (pageId == null || typeof window === "undefined") {
    return null;
  }
  const path = buildNoteWindowUrl(pageId, mode);
  const origin = window.location?.origin || "";
  const url = `${origin}${path}`;
  const features = [
    "popup=yes",
    "width=900",
    "height=780",
    "menubar=no",
    "toolbar=no",
    "location=no",
    "status=no",
    "scrollbars=yes",
    "resizable=yes",
  ].join(",");
  return window.open(url, `pt-journal-note-${pageId}`, features);
}

export function broadcastNoteUpdate(message) {
  if (typeof BroadcastChannel === "undefined") {
    return;
  }
  try {
    const channel = new BroadcastChannel(NOTE_UPDATES_CHANNEL);
    channel.postMessage(message);
    channel.close();
  } catch {
    // Non-fatal in environments without BroadcastChannel support
  }
}
