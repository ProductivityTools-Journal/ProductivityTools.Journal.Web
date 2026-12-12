import React, { act } from "react";
import { createRoot } from "react-dom/client";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let mockLatestPlateProps = null;
const mockFetchMeeting = jest.fn();
const mockSavePage = jest.fn();
const mockUpdateJournal = jest.fn();
const mockDeleteMeeting = jest.fn();
const mockGetPagePublicHash = jest.fn();

jest.mock("services/apiService", () => ({
  fetchMeeting: (...args) => mockFetchMeeting(...args),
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
    Plate: (props) => {
      mockLatestPlateProps = props;
      return (
        <div
          data-testid="plate-editor"
          data-plate-id={props.id}
          data-readonly={String(Boolean(props.readOnly))}
        >
          {JSON.stringify(props.initialValue)}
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
import Page from "../index";
import { JournalTreeContext } from "Components/JournalContext";

const ctxValue = {
  journalTree: null,
  findPath: () => "Praca",
  resolveGetTaskInbox: () => null,
  findKorzen: () => null,
  debug: false,
};

describe("Page Refresh button (background MCP updates)", () => {
  let container;
  let root;

  beforeEach(() => {
    mockLatestPlateProps = null;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    mockFetchMeeting.mockReset();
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
  });

  test("refreshes a readonly note from server and updates Plate and parent list", async () => {
    const initialAst = [
      { type: "title", children: [{ text: "Notatka" }] },
      { type: "paragraph", children: [{ text: "Stara treść" }] },
    ];
    const serverAst = [
      { type: "title", children: [{ text: "Notatka" }] },
      { type: "paragraph", children: [{ text: "Nowa treść z MCP" }] },
    ];
    mockFetchMeeting.mockResolvedValueOnce({
      pageId: 401,
      journalId: 10,
      date: "2026-12-14T10:00:00Z",
      subject: "Notatka",
      contentType: "Slate",
      content: JSON.stringify(serverAst),
      pinned: true,
    });
    const updatePageInList = jest.fn();

    act(() => {
      root.render(
        <JournalTreeContext.Provider value={ctxValue}>
          <Page
            page={{
              frontendId: "fe-refresh-1",
              pageId: 401,
              journalId: 10,
              date: "2026-12-14T09:00:00Z",
              subject: "Notatka",
              contentType: "Slate",
              content: JSON.stringify(initialAst),
              mode: "readonly",
            }}
            updatePageInList={updatePageInList}
          />
        </JournalTreeContext.Provider>
      );
    });

    const beforePlateId = container
      .querySelector('[data-testid="plate-editor"]')
      .getAttribute("data-plate-id");
    expect(container.querySelector('[data-testid="plate-editor"]').textContent).toContain(
      "Stara treść"
    );

    const refreshBtn = container.querySelector('[data-testid="refresh-page-button"]');
    expect(refreshBtn).not.toBeNull();
    expect(refreshBtn.disabled).toBe(false);

    await act(async () => {
      refreshBtn.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockFetchMeeting).toHaveBeenCalledTimes(1);
    expect(mockFetchMeeting).toHaveBeenCalledWith(401);
    const editorEl = container.querySelector('[data-testid="plate-editor"]');
    expect(editorEl.textContent).toContain("Nowa treść z MCP");
    expect(editorEl.getAttribute("data-plate-id")).not.toBe(beforePlateId);
    expect(editorEl.getAttribute("data-readonly")).toBe("true");
    expect(updatePageInList).toHaveBeenCalledWith(
      expect.objectContaining({ pageId: 401, pinned: true })
    );
  });

  test("refreshes a note in edit mode cleanly, bumping Plate edit instance, and confirms before discarding unsaved edits", async () => {
    const initialAst = [
      { type: "title", children: [{ text: "Notatka" }] },
      { type: "paragraph", children: [{ text: "Start" }] },
    ];
    const serverAst = [
      { type: "title", children: [{ text: "Notatka" }] },
      { type: "paragraph", children: [{ text: "Zaktualizowane przez MCP" }] },
    ];
    mockFetchMeeting.mockResolvedValueOnce({
      pageId: 402,
      journalId: 10,
      date: "2026-12-14T10:05:00Z",
      subject: "Notatka",
      contentType: "Slate",
      content: JSON.stringify(serverAst),
    });

    const confirmSpy = jest.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);

    act(() => {
      root.render(
        <JournalTreeContext.Provider value={ctxValue}>
          <Page
            page={{
              frontendId: "fe-refresh-2",
              pageId: 402,
              journalId: 10,
              date: "2026-12-14T09:00:00Z",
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

    const beforePlateId = container
      .querySelector('[data-testid="plate-editor"]')
      .getAttribute("data-plate-id");

    // Make local unsaved edit
    act(() => {
      mockLatestPlateProps.onChange([
        { type: "title", children: [{ text: "Notatka" }] },
        { type: "paragraph", children: [{ text: "Lokalna zmiana" }] },
      ]);
    });

    const refreshBtn = container.querySelector('[data-testid="refresh-page-button"]');

    // First click: user cancels confirm -> must NOT fetch
    await act(async () => {
      refreshBtn.click();
      await Promise.resolve();
    });
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(mockFetchMeeting).not.toHaveBeenCalled();

    // Second click: user confirms -> fetches server version and remounts editor in edit mode
    await act(async () => {
      refreshBtn.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(confirmSpy).toHaveBeenCalledTimes(2);
    expect(mockFetchMeeting).toHaveBeenCalledTimes(1);
    expect(mockFetchMeeting).toHaveBeenCalledWith(402);

    const editorEl = container.querySelector('[data-testid="plate-editor"]');
    expect(editorEl.textContent).toContain("Zaktualizowane przez MCP");
    expect(editorEl.getAttribute("data-plate-id")).not.toBe(beforePlateId);
    expect(editorEl.getAttribute("data-readonly")).toBe("false");

    confirmSpy.mockRestore();
  });

  test("disables Refresh button when note has no saved pageId yet", () => {
    act(() => {
      root.render(
        <JournalTreeContext.Provider value={ctxValue}>
          <Page
            page={{
              frontendId: "fe-unsaved",
              pageId: undefined,
              journalId: 10,
              subject: "Nowa",
              contentType: "Slate",
              content: JSON.stringify([{ type: "paragraph", children: [{ text: "" }] }]),
              mode: "edit",
            }}
            updatePageInList={jest.fn()}
          />
        </JournalTreeContext.Provider>
      );
    });

    const refreshBtn = container.querySelector('[data-testid="refresh-page-button"]');
    expect(refreshBtn).not.toBeNull();
    expect(refreshBtn.disabled).toBe(true);
  });
});
