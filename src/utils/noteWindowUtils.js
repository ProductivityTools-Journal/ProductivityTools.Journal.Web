export const NOTE_UPDATES_CHANNEL = "pt-journal-note-updates";
export const NOTE_UPDATES_STORAGE_KEY = "journal.noteUpdateEvent";

const WINDOW_INSTANCE_ID = `win-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
let eventSeq = 0;
let sharedBroadcastChannel = null;

function getSharedBroadcastChannel() {
  if (typeof BroadcastChannel === "undefined") {
    return null;
  }
  if (!sharedBroadcastChannel) {
    try {
      sharedBroadcastChannel = new BroadcastChannel(NOTE_UPDATES_CHANNEL);
    } catch {
      return null;
    }
  }
  return sharedBroadcastChannel;
}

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
  if (!message || typeof message !== "object") {
    return;
  }

  const payload = {
    ...message,
    eventId: `${WINDOW_INSTANCE_ID}-${Date.now()}-${++eventSeq}`,
    sourceWindowId: WINDOW_INSTANCE_ID,
    timestamp: Date.now(),
  };

  try {
    const channel = getSharedBroadcastChannel();
    if (channel) {
      channel.postMessage(payload);
    }
  } catch {
    // Non-fatal: fall through to localStorage storage event
  }

  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(NOTE_UPDATES_STORAGE_KEY, JSON.stringify(payload));
    }
  } catch {
    // Non-fatal in private browsing / storage quota scenarios
  }
}

export function subscribeNoteUpdates(onMessage) {
  if (typeof onMessage !== "function") {
    return () => {};
  }

  const seenEventIds = new Set();

  const handleIncoming = (msg) => {
    if (!msg || typeof msg !== "object") {
      return;
    }
    if (msg.sourceWindowId && msg.sourceWindowId === WINDOW_INSTANCE_ID) {
      return;
    }
    if (msg.eventId) {
      if (seenEventIds.has(msg.eventId)) {
        return;
      }
      seenEventIds.add(msg.eventId);
      if (seenEventIds.size > 100) {
        const firstKey = seenEventIds.values().next().value;
        seenEventIds.delete(firstKey);
      }
    }
    onMessage(msg);
  };

  let listenerChannel = null;
  if (typeof BroadcastChannel !== "undefined") {
    try {
      listenerChannel = new BroadcastChannel(NOTE_UPDATES_CHANNEL);
      listenerChannel.onmessage = (event) => {
        handleIncoming(event?.data);
      };
    } catch {
      listenerChannel = null;
    }
  }

  const handleStorage = (event) => {
    if (event.key !== NOTE_UPDATES_STORAGE_KEY || !event.newValue) {
      return;
    }
    try {
      handleIncoming(JSON.parse(event.newValue));
    } catch {
      // Ignore malformed storage values
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
  }

  return () => {
    if (listenerChannel) {
      try {
        listenerChannel.close();
      } catch {
        // ignore
      }
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
    }
  };
}
