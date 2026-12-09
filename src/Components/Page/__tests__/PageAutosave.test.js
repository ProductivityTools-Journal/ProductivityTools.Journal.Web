import React, { act } from "react";
import { createRoot } from "react-dom/client";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let latestPlateOnChange = null;
const mockSavePage = jest.fn();
const mockUpdateJournal = jest.fn();
const mockDeleteMeeting = jest.fn();
const mockGetPagePublicHash = jest.fn();

jest.mock("services/apiService", () => ({
  savePage: (...args) => mockSavePage(...args),
  updateJournal: (...args) => mockUpdateJournal(...args),
  deleteMeeting: (...args) => mockDeleteMeeting(...args),
  getPagePublicHash: (...args) => mockGetPagePublicHash(...args),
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
  default: () => null,
}));

jest.mock("Components/Page/GetTaskPopovers", () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock("Components/Page/ToolbarButtons", () => ({
  __esModule: true,
  default: () => null,
  openColorContextMenu: jest.fn(),
}));

jest.mock("@udecode/plate", () => {
  const noopPlugin = () => ({});
  return {
    Plate: ({ onChange, readOnly, firstChildren }) => {
      latestPlateOnChange = onChange;
      return (
        <div data-testid="plate-editor" data-readonly={String(Boolean(readOnly))}>
          {firstChildren}
        </div>
      );
    },
    HeadingToolbar: ({ children }) => <div>{children}</div>,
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

import * as imageService from "services/imageService";
import Page, { AUTOSAVE_DEBOUNCE_MS } from "../index";
import { JournalTreeContext } from "Components/JournalContext";

const ctxValue = {
  journalTree: null,
  findPath: () => "Praca",
  resolveGetTaskInbox: () => null,
  findKorzen: () => null,
  debug: false,
};

const flushMicrotasks = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe("Page immediate save for new notes and 2s debounced autosave", () => {
  let container;
  let root;

  beforeEach(() => {
    jest.useFakeTimers();
    latestPlateOnChange = null;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    mockSavePage.mockReset();
    mockUpdateJournal.mockReset();
    mockDeleteMeeting.mockReset();
    mockGetPagePublicHash.mockReset();
    imageService.getActiveUploadCount.mockReturnValue(0);
    imageService.subscribeUploadCount.mockReturnValue(() => {});
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    document.body.removeChild(container);
    jest.useRealTimers();
  });

  test("immediately saves a newly created note (autoCreate: true) and shows (last saved HH:mm:ss) next to date", async () => {
    let resolveCreate;
    mockSavePage.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        })
    );
    mockUpdateJournal.mockResolvedValue({ isOfflinePending: false });

    const initialAst = [
      { type: "title", children: [{ text: "Page" }] },
      { type: "paragraph", children: [{ text: "" }] },
    ];
    const updatePageInList = jest.fn();

    act(() => {
      root.render(
        <JournalTreeContext.Provider value={ctxValue}>
          <Page
            page={{
              frontendId: "fe-new-1",
              pageId: undefined,
              journalId: 10,
              subject: "Page",
              contentType: "Slate",
              content: JSON.stringify(initialAst),
              mode: "edit",
              autoCreate: true,
            }}
            updatePageInList={updatePageInList}
          />
        </JournalTreeContext.Provider>
      );
    });

    expect(mockSavePage).toHaveBeenCalledTimes(1);
    expect(mockSavePage.mock.calls[0][1]).toEqual({ silent: true });
    expect(container.querySelector('[data-testid="page-save-status"]').textContent).toBe(
      "(saving...)"
    );

    // User starts typing BEFORE initial Page/New returns
    const typedAst = [
      { type: "title", children: [{ text: "Moja nowa notatka" }] },
      { type: "paragraph", children: [{ text: "Pierwsze zdanie" }] },
    ];
    act(() => {
      latestPlateOnChange(typedAst);
    });

    // Server returns assigned pageId & date
    await act(async () => {
      resolveCreate({
        pageId: 501,
        journalId: 10,
        date: "2026-12-08T20:35:00Z",
      });
      await Promise.resolve();
      await Promise.resolve();
    });

    // Follow-up updateJournal immediately saves the keystrokes typed during initial create
    await flushMicrotasks();
    expect(mockSavePage).toHaveBeenCalledTimes(1);
    expect(mockUpdateJournal).toHaveBeenCalledTimes(1);
    expect(mockUpdateJournal.mock.calls[0][0].pageId).toBe(501);
    expect(mockUpdateJournal.mock.calls[0][0].content).toContain("Moja nowa notatka");

    const statusEl = container.querySelector('[data-testid="page-save-status"]');
    expect(statusEl).not.toBeNull();
    expect(statusEl.textContent).toMatch(/^\(last saved \d{2}:\d{2}:\d{2}\)$/);
  });

  test("autosaves after 2s debounce on content change, ignores cursor-only changes, and resets timer on continued typing", async () => {
    expect(AUTOSAVE_DEBOUNCE_MS).toBe(2000);
    mockUpdateJournal.mockResolvedValue({ isOfflinePending: false });

    const initialAst = [
      { type: "title", children: [{ text: "Notatka" }] },
      { type: "paragraph", children: [{ text: "Start" }] },
    ];

    act(() => {
      root.render(
        <JournalTreeContext.Provider value={ctxValue}>
          <Page
            page={{
              frontendId: "fe-42",
              pageId: 42,
              journalId: 10,
              date: "2026-12-08T20:00:00Z",
              subject: "Notatka",
              contentType: "Slate",
              content: JSON.stringify(initialAst),
              mode: "edit",
            }}
            updatePageInList={jest.fn()}
          />
        </JournalTreeContext.Provider>
      );
    });

    // Cursor-only change (identical AST) must not trigger autosave
    act(() => {
      latestPlateOnChange(JSON.parse(JSON.stringify(initialAst)));
    });
    act(() => {
      jest.advanceTimersByTime(3000);
    });
    expect(mockUpdateJournal).not.toHaveBeenCalled();

    // First real edit
    const edit1 = [
      { type: "title", children: [{ text: "Notatka" }] },
      { type: "paragraph", children: [{ text: "Start 1" }] },
    ];
    act(() => {
      latestPlateOnChange(edit1);
    });
    expect(container.querySelector('[data-testid="page-save-status"]').textContent).toBe(
      "(unsaved...)"
    );

    // 1.2s later, user types again -> debounce resets
    act(() => {
      jest.advanceTimersByTime(1200);
    });
    expect(mockUpdateJournal).not.toHaveBeenCalled();

    const edit2 = [
      { type: "title", children: [{ text: "Notatka" }] },
      { type: "paragraph", children: [{ text: "Start 12" }] },
    ];
    act(() => {
      latestPlateOnChange(edit2);
    });

    // 1.9s after edit2 -> still waiting
    act(() => {
      jest.advanceTimersByTime(1900);
    });
    expect(mockUpdateJournal).not.toHaveBeenCalled();

    // Reach 2s after edit2 -> autosave fires once with edit2
    await act(async () => {
      jest.advanceTimersByTime(150);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockUpdateJournal).toHaveBeenCalledTimes(1);
    expect(mockUpdateJournal.mock.calls[0][0].content).toContain("Start 12");
    expect(mockUpdateJournal.mock.calls[0][1]).toEqual({ silent: true });
    expect(container.querySelector('[data-testid="page-save-status"]').textContent).toMatch(
      /^\(last saved \d{2}:\d{2}:\d{2}\)$/
    );
  });

  test("flushes pending dirty changes immediately when switching to View only before 2s debounce expires", async () => {
    mockUpdateJournal.mockResolvedValue({ isOfflinePending: false });

    const initialAst = [
      { type: "title", children: [{ text: "Notatka" }] },
      { type: "paragraph", children: [{ text: "Przed" }] },
    ];

    act(() => {
      root.render(
        <JournalTreeContext.Provider value={ctxValue}>
          <Page
            page={{
              frontendId: "fe-77",
              pageId: 77,
              journalId: 10,
              date: "2026-12-08T20:00:00Z",
              subject: "Notatka",
              contentType: "Slate",
              content: JSON.stringify(initialAst),
              mode: "edit",
            }}
            updatePageInList={jest.fn()}
          />
        </JournalTreeContext.Provider>
      );
    });

    const editedAst = [
      { type: "title", children: [{ text: "Notatka" }] },
      { type: "paragraph", children: [{ text: "Po zmianie" }] },
    ];
    act(() => {
      latestPlateOnChange(editedAst);
    });

    const viewOnlyBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent.trim() === "View only"
    );
    await act(async () => {
      viewOnlyBtn.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockUpdateJournal).toHaveBeenCalledTimes(1);
    expect(mockUpdateJournal.mock.calls[0][0].content).toContain("Po zmianie");
    expect(
      container.querySelector('[data-testid="plate-editor"]').getAttribute("data-readonly")
    ).toBe("true");
  });

  test("preserves newly generated publicHash in local state so subsequent autosaves never overwrite it with null", async () => {
    mockGetPagePublicHash.mockResolvedValue("stable-guid-12345");
    mockUpdateJournal.mockResolvedValue({ isOfflinePending: false });
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: jest.fn().mockResolvedValue(undefined) },
      configurable: true,
    });

    const initialAst = [
      { type: "title", children: [{ text: "Publiczna notatka" }] },
      { type: "paragraph", children: [{ text: "Start" }] },
    ];
    const updatePageInList = jest.fn();

    act(() => {
      root.render(
        <JournalTreeContext.Provider value={ctxValue}>
          <Page
            page={{
              frontendId: "fe-88",
              pageId: 88,
              journalId: 10,
              date: "2026-12-09T10:00:00Z",
              subject: "Publiczna notatka",
              contentType: "Slate",
              content: JSON.stringify(initialAst),
              publicHash: null,
              mode: "edit",
            }}
            updatePageInList={updatePageInList}
          />
        </JournalTreeContext.Provider>
      );
    });

    const publicLinkBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent.trim() === "Public Link"
    );
    expect(publicLinkBtn).toBeDefined();

    await act(async () => {
      publicLinkBtn.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockGetPagePublicHash).toHaveBeenCalledWith(88);
    expect(updatePageInList).toHaveBeenCalledWith(
      expect.objectContaining({ pageId: 88, publicHash: "stable-guid-12345" })
    );

    const editedAst = [
      { type: "title", children: [{ text: "Publiczna notatka" }] },
      { type: "paragraph", children: [{ text: "Po edycji" }] },
    ];
    act(() => {
      latestPlateOnChange(editedAst);
    });

    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 50);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockUpdateJournal).toHaveBeenCalledTimes(1);
    expect(mockUpdateJournal.mock.calls[0][0].publicHash).toBe("stable-guid-12345");
  });
});
