import React, { act } from "react";
import { createRoot } from "react-dom/client";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mockFetchMeeting = jest.fn();
const mockGetTree = jest.fn();
const mockUpdateJournal = jest.fn();
const mockDeleteMeeting = jest.fn();
const mockNavigate = jest.fn();
const mockSetSearchParams = jest.fn();
let mockParams = { pageId: "42" };
let mockSearchParams = new URLSearchParams("");
let mockAuthState = [{ uid: "u1", email: "test@example.com" }, false];

jest.mock(
  "react-router-dom",
  () => ({
    BrowserRouter: ({ children }) => <>{children}</>,
    Routes: ({ children }) => <>{children}</>,
    Route: () => null,
    Link: ({ children, to }) => <a href={to}>{children}</a>,
    useParams: () => mockParams,
    useSearchParams: () => [mockSearchParams, mockSetSearchParams],
    useNavigate: () => mockNavigate,
    useLocation: () => ({ pathname: `/note/${mockParams.pageId}`, search: "" }),
  }),
  { virtual: true }
);

jest.mock("react-firebase-hooks/auth", () => ({
  useAuthState: () => mockAuthState,
}));

jest.mock("Session/firebase", () => ({
  auth: { currentUser: { uid: "u1" } },
  signInWithGoogle: jest.fn(),
}));

jest.mock("Session/AuthContext", () => ({
  AuthProvider: ({ children }) => <>{children}</>,
  useAuth: () => ({ user: mockAuthState[0] }),
}));

jest.mock("services/apiService", () => ({
  fetchMeeting: (...args) => mockFetchMeeting(...args),
  getTree: (...args) => mockGetTree(...args),
  updateJournal: (...args) => mockUpdateJournal(...args),
  deleteMeeting: (...args) => mockDeleteMeeting(...args),
  getPagePublicHash: jest.fn(),
}));

jest.mock("services/imageService", () => ({
  extractImageFilesFromDataTransfer: jest.fn(() => []),
  insertImageFilesIntoEditor: jest.fn(),
  getActiveUploadCount: jest.fn(() => 0),
  subscribeUploadCount: jest.fn(() => () => {}),
}));

jest.mock("services/statusService", () => ({
  __esModule: true,
  default: {
    info: jest.fn(),
    warn: jest.fn(),
    success: jest.fn(),
    error: jest.fn(),
  },
}));

jest.mock("Components/PageAnchor", () => ({
  __esModule: true,
  default: () => <button type="button">Anchor</button>,
}));

jest.mock("Components/SlateEditor", () => ({
  __esModule: true,
  default: () => <div data-testid="slate-editor" />,
}));

jest.mock("Components/Page/GetTaskPopovers", () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock("Components/Page/ToolbarButtons", () => ({
  __esModule: true,
  default: () => <div data-testid="toolbar-buttons" />,
  openColorContextMenu: jest.fn(),
}));

jest.mock("@udecode/plate", () => {
  const noopPlugin = () => ({});
  return {
    Plate: ({ id, readOnly, initialValue, firstChildren }) => (
      <div
        data-testid="plate-editor"
        data-plate-id={id}
        data-readonly={String(Boolean(readOnly))}
        data-content={JSON.stringify(initialValue)}
      >
        {firstChildren}
      </div>
    ),
    HeadingToolbar: ({ children }) => <div data-testid="heading-toolbar">{children}</div>,
    PlateFloatingLink: () => null,
    createPlateUI: () => ({}),
    createPlugins: () => [],
    createBasicElementsPlugin: noopPlugin,
    createBasicMarksPlugin: noopPlugin,
    createHeadingPlugin: noopPlugin,
    createBlockquotePlugin: noopPlugin,
    createCodeBlockPlugin: noopPlugin,
    createParagraphPlugin: noopPlugin,
    createBoldPlugin: noopPlugin,
    createItalicPlugin: noopPlugin,
    createUnderlinePlugin: noopPlugin,
    createStrikethroughPlugin: noopPlugin,
    createCodePlugin: noopPlugin,
    createFontColorPlugin: noopPlugin,
    createListPlugin: noopPlugin,
    createIndentPlugin: noopPlugin,
    createTablePlugin: noopPlugin,
    createLinkPlugin: noopPlugin,
    createImagePlugin: noopPlugin,
    createMediaEmbedPlugin: noopPlugin,
    createExitBreakPlugin: noopPlugin,
    createSoftBreakPlugin: noopPlugin,
    createResetNodePlugin: noopPlugin,
    createNormalizeTypesPlugin: noopPlugin,
    createTrailingBlockPlugin: noopPlugin,
    createPluginFactory: () => noopPlugin,
    usePlateEditorState: () => ({}),
    withProps: (c) => c,
    StyledElement: () => null,
    KEYS_HEADING: [],
    ELEMENT_PARAGRAPH: "p",
    ELEMENT_BLOCKQUOTE: "blockquote",
    ELEMENT_CODE_BLOCK: "code_block",
    isBlockAboveEmpty: () => false,
    isCodeBlockEmpty: () => false,
    isSelectionAtBlockStart: () => false,
    isSelectionAtCodeBlockStart: () => false,
    unwrapCodeBlock: () => {},
  };
});

import Page from "Components/Page";
import NoteWindow from "../index";
import {
  buildNoteWindowUrl,
  openNoteInNewWindow,
  isLightweightNoteRoute,
  subscribeNoteUpdates,
  NOTE_UPDATES_STORAGE_KEY,
} from "utils/noteWindowUtils";
import { JournalTreeContext } from "Components/JournalContext";

const samplePage = {
  pageId: 42,
  journalId: 10,
  subject: "Meeting Notes",
  contentType: "Slate",
  content: JSON.stringify([
    { type: "title", children: [{ text: "Sprint Planning" }] },
    { type: "p", children: [{ text: "Details here" }] },
  ]),
  date: "2026-12-08T10:00:00Z",
};

describe("Open in new window button and lightweight NoteWindow", () => {
  let container;
  let root;
  let originalOpen;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    originalOpen = window.open;
    window.open = jest.fn();

    mockParams = { pageId: "42" };
    mockSearchParams = new URLSearchParams("");
    mockAuthState = [{ uid: "u1", email: "test@example.com" }, false];
    mockFetchMeeting.mockResolvedValue(samplePage);
    mockGetTree.mockResolvedValue({ id: 1, name: "Root", nodes: [{ id: 10, parentId: 1, name: "Work", nodes: [] }] });
    mockUpdateJournal.mockResolvedValue({});
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    document.body.removeChild(container);
    window.open = originalOpen;
  });

  test("isLightweightNoteRoute detects /note/:pageId routes only", () => {
    expect(isLightweightNoteRoute("/note/42")).toBe(true);
    expect(isLightweightNoteRoute("/Note/123")).toBe(true);
    expect(isLightweightNoteRoute("/List")).toBe(false);
    expect(isLightweightNoteRoute("/Home")).toBe(false);
    expect(isLightweightNoteRoute("/")).toBe(false);
  });

  test("buildNoteWindowUrl and openNoteInNewWindow open a lightweight popup window", () => {
    expect(buildNoteWindowUrl(42, "readonly")).toBe("/note/42");
    expect(buildNoteWindowUrl(42, "edit")).toBe("/note/42?mode=edit");

    openNoteInNewWindow(42, "readonly");
    expect(window.open).toHaveBeenCalledTimes(1);
    const [url, target, features] = window.open.mock.calls[0];
    expect(url).toMatch(/\/note\/42$/);
    expect(target).toBe("pt-journal-note-42");
    expect(features).toContain("popup=yes");
    expect(features).toContain("menubar=no");
    expect(features).toContain("toolbar=no");
    expect(features).toContain("location=no");
    expect(features).toContain("status=no");
  });

  test("Page places 'Open in new window' as the last button right after Anchor and opens popup on click", () => {
    const ctxValue = {
      journalTree: null,
      findPath: () => "Work",
      resolveGetTaskInbox: () => null,
      findKorzen: () => null,
      debug: false,
    };

    act(() => {
      root.render(
        <JournalTreeContext.Provider value={ctxValue}>
          <Page page={{ ...samplePage, mode: "readonly" }} updatePageInList={jest.fn()} />
        </JournalTreeContext.Provider>
      );
    });

    const buttons = Array.from(container.querySelectorAll("button")).map((b) => b.textContent.trim());
    const anchorIndex = buttons.indexOf("Anchor");
    const openNewIndex = buttons.indexOf("Open in new window");

    expect(anchorIndex).toBeGreaterThan(-1);
    expect(openNewIndex).toBe(anchorIndex + 1);
    expect(openNewIndex).toBe(buttons.length - 1);

    const openBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent.trim() === "Open in new window"
    );
    act(() => {
      openBtn.click();
    });

    expect(window.open).toHaveBeenCalledTimes(1);
    expect(window.open.mock.calls[0][0]).toMatch(/\/note\/42$/);
  });

  test("NoteWindow opens in View only mode by default and toggles cleanly to Edit and back", async () => {
    await act(async () => {
      root.render(<NoteWindow />);
    });

    expect(mockFetchMeeting).toHaveBeenCalledWith(42);
    expect(document.title).toBe("Sprint Planning — Journal");

    const plate = container.querySelector('[data-testid="plate-editor"]');
    expect(plate).not.toBeNull();
    expect(plate.getAttribute("data-readonly")).toBe("true");
    expect(container.querySelector('[data-testid="heading-toolbar"]')).toBeNull();

    // Anchor and Open in new window are hidden inside the standalone window
    const buttonTexts = Array.from(container.querySelectorAll("button")).map((b) =>
      b.textContent.trim()
    );
    expect(buttonTexts).not.toContain("Anchor");
    expect(buttonTexts).not.toContain("Open in new window");
    expect(buttonTexts.filter((t) => t === "Edit")).toHaveLength(1);
    expect(container.textContent).not.toContain("View only");

    // Switch to Edit mode
    const editBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent.trim() === "Edit"
    );
    act(() => {
      editBtn.click();
    });

    expect(
      container.querySelector('[data-testid="plate-editor"]').getAttribute("data-readonly")
    ).toBe("false");
    expect(container.querySelector('[data-testid="heading-toolbar"]')).not.toBeNull();
    expect(mockSetSearchParams).toHaveBeenCalled();

    // Only bottom Save and View only buttons exist in popup edit mode (no duplicate top Save/View only)
    const editModeButtonTexts = Array.from(container.querySelectorAll("button")).map((b) =>
      b.textContent.trim()
    );
    expect(editModeButtonTexts.filter((t) => t === "Save")).toHaveLength(1);
    expect(editModeButtonTexts.filter((t) => t === "View only")).toHaveLength(1);

    // Switch back to View only mode
    const viewOnlyBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent.trim() === "View only"
    );
    expect(viewOnlyBtn).toBeDefined();
    act(() => {
      viewOnlyBtn.click();
    });

    expect(
      container.querySelector('[data-testid="plate-editor"]').getAttribute("data-readonly")
    ).toBe("true");
    expect(container.querySelector('[data-testid="heading-toolbar"]')).toBeNull();
  });

  test("Main Page edit mode labels button 'View only' and switches to readonly when opening popup", () => {
    const ctxValue = {
      journalTree: null,
      findPath: () => "Work",
      resolveGetTaskInbox: () => null,
      findKorzen: () => null,
      debug: false,
    };

    act(() => {
      root.render(
        <JournalTreeContext.Provider value={ctxValue}>
          <Page page={{ ...samplePage, mode: "edit" }} updatePageInList={jest.fn()} />
        </JournalTreeContext.Provider>
      );
    });

    const buttonsBefore = Array.from(container.querySelectorAll("button")).map((b) =>
      b.textContent.trim()
    );
    expect(buttonsBefore).toContain("View only");
    expect(buttonsBefore).not.toContain("Close");
    expect(
      container.querySelector('[data-testid="plate-editor"]').getAttribute("data-readonly")
    ).toBe("false");

    const openBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent.trim() === "Open in new window"
    );
    act(() => {
      openBtn.click();
    });

    expect(window.open).toHaveBeenCalledTimes(1);
    expect(window.open.mock.calls[0][0]).toMatch(/\/note\/42\?mode=edit$/);
    expect(
      container.querySelector('[data-testid="plate-editor"]').getAttribute("data-readonly")
    ).toBe("true");
  });

  test("Page refreshes Plate with a new Plate store id on external sync even for same-length edits and after Edit->Close", () => {
    const ctxValue = {
      journalTree: null,
      findPath: () => "Work",
      resolveGetTaskInbox: () => null,
      findKorzen: () => null,
      debug: false,
    };

    const initialContent = JSON.stringify([
      { type: "title", children: [{ text: "Sprint Planning" }] },
      { type: "p", children: [{ text: "AAAA" }] },
    ]);
    const sameLengthUpdatedContent = JSON.stringify([
      { type: "title", children: [{ text: "Sprint Planning" }] },
      { type: "p", children: [{ text: "BBBB" }] },
    ]);

    act(() => {
      root.render(
        <JournalTreeContext.Provider value={ctxValue}>
          <Page
            page={{ ...samplePage, frontendId: "fe-42", content: initialContent, mode: "readonly" }}
            updatePageInList={jest.fn()}
          />
        </JournalTreeContext.Provider>
      );
    });

    const plateBefore = container.querySelector('[data-testid="plate-editor"]');
    const plateIdBefore = plateBefore.getAttribute("data-plate-id");
    expect(plateBefore.getAttribute("data-content")).toContain("AAAA");

    // Simulate external update arriving via PageList (even if stale page.mode === "edit" was present)
    act(() => {
      root.render(
        <JournalTreeContext.Provider value={ctxValue}>
          <Page
            page={{
              ...samplePage,
              frontendId: "fe-42",
              content: sameLengthUpdatedContent,
              mode: "edit",
              syncVersion: 1,
            }}
            updatePageInList={jest.fn()}
          />
        </JournalTreeContext.Provider>
      );
    });

    const plateAfter = container.querySelector('[data-testid="plate-editor"]');
    expect(plateAfter.getAttribute("data-readonly")).toBe("true");
    expect(plateAfter.getAttribute("data-plate-id")).not.toBe(plateIdBefore);
    expect(plateAfter.getAttribute("data-content")).toContain("BBBB");
  });

  test("subscribeNoteUpdates receives storage events from another window and deduplicates eventId", () => {
    const received = [];
    const unsubscribe = subscribeNoteUpdates((msg) => received.push(msg));

    const payload = JSON.stringify({
      type: "PAGE_UPDATED",
      eventId: "other-win-1",
      sourceWindowId: "other-window-id",
      page: { pageId: 42, content: "[]" },
    });

    const dispatchStorage = () => {
      const ev = new Event("storage");
      Object.defineProperty(ev, "key", { value: NOTE_UPDATES_STORAGE_KEY });
      Object.defineProperty(ev, "newValue", { value: payload });
      window.dispatchEvent(ev);
    };

    try {
      dispatchStorage();
      dispatchStorage(); // duplicate eventId must be ignored
      expect(received).toHaveLength(1);
      expect(received[0].page.pageId).toBe(42);
    } finally {
      unsubscribe();
    }
  });
});
