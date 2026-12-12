import React, { act } from "react";
import { createRoot } from "react-dom/client";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let mockPlateRenderCount = 0;
let mockLatestPlateOnChange = null;
let mockLatestEditableProps = null;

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
    Plate: (props) => {
      mockPlateRenderCount += 1;
      mockLatestPlateOnChange = props.onChange;
      mockLatestEditableProps = props.editableProps;
      return (
        <div data-testid="plate-editor" data-readonly={String(Boolean(props.readOnly))}>
          {props.firstChildren}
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
    createPluginFactory: (config) => () => config,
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
import Page, {
  AUTOSAVE_DEBOUNCE_MS,
  createTabletAutocompleteFixPlugin,
} from "../index";
import { JournalTreeContext } from "Components/JournalContext";
import {
  PATCH_MARKER,
  PATCH_MARKER_V1,
  patchSlateReactSource,
} from "../../../../scripts/patch-slate-android";

const ctxValue = {
  journalTree: null,
  findPath: () => "Praca",
  resolveGetTaskInbox: () => null,
  findKorzen: () => null,
  debug: false,
};

describe("Tablet stylus composition isolation & autocomplete protection", () => {
  let container;
  let root;

  beforeEach(() => {
    jest.useFakeTimers();
    mockPlateRenderCount = 0;
    mockLatestPlateOnChange = null;
    mockLatestEditableProps = null;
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

  test("does NOT re-render Plate during typing, save status changes, autosave, or parent PageList prop updates", async () => {
    mockUpdateJournal.mockResolvedValue({ isOfflinePending: false });

    const initialAst = [
      { type: "title", children: [{ text: "Notatka" }] },
      { type: "paragraph", children: [{ text: "Start" }] },
    ];
    const basePage = {
      frontendId: "fe-stylus-1",
      pageId: 101,
      journalId: 10,
      date: "2026-12-12T10:00:00Z",
      subject: "Notatka",
      contentType: "Slate",
      content: JSON.stringify(initialAst),
      mode: "edit",
    };

    const renderWithPage = (pageProp) => {
      act(() => {
        root.render(
          <JournalTreeContext.Provider value={ctxValue}>
            <Page
              page={pageProp}
              updatePageInList={(updated) => {
                // Simulate PageList calling setPages(...) and re-rendering Page with a fresh object reference
                renderWithPage({ ...pageProp, ...updated });
              }}
            />
          </JournalTreeContext.Provider>
        );
      });
    };

    renderWithPage(basePage);
    expect(mockPlateRenderCount).toBe(1);

    // First edit transitions save status idle -> dirty (must NOT re-render Plate!)
    const editedAst = [
      { type: "title", children: [{ text: "Notatka" }] },
      { type: "paragraph", children: [{ text: "Start spotkanie" }] },
    ];
    act(() => {
      mockLatestPlateOnChange(editedAst);
    });
    expect(container.querySelector('[data-testid="page-save-status"]').textContent).toBe(
      "(unsaved...)"
    );
    expect(mockPlateRenderCount).toBe(1);

    // Autosave fires after 2s -> saving -> saved + PageList re-renders Page with updated page prop
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 50);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockUpdateJournal).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-testid="page-save-status"]').textContent).toMatch(
      /^\(last saved \d{2}:\d{2}:\d{2}\)$/
    );
    // Critical invariant: Plate NEVER re-rendered during the entire edit + autosave + PageList update cycle
    expect(mockPlateRenderCount).toBe(1);
  });

  test("defers autosave while stylus/IME composition is active and flushes cleanly after composition ends", async () => {
    mockUpdateJournal.mockResolvedValue({ isOfflinePending: false });

    const initialAst = [
      { type: "title", children: [{ text: "Notatka" }] },
      { type: "paragraph", children: [{ text: "Ala " }] },
    ];

    act(() => {
      root.render(
        <JournalTreeContext.Provider value={ctxValue}>
          <Page
            page={{
              frontendId: "fe-stylus-2",
              pageId: 102,
              journalId: 10,
              date: "2026-12-12T10:00:00Z",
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

    // User edits previous word, arming the 2s debounce timer
    const afterWord1 = [
      { type: "title", children: [{ text: "Notatka" }] },
      { type: "paragraph", children: [{ text: "Ala ma " }] },
    ];
    act(() => {
      mockLatestPlateOnChange(afterWord1);
    });

    // 1.5s later, user begins handwriting next word with stylus (IME composition opens)
    act(() => {
      jest.advanceTimersByTime(1500);
      mockLatestEditableProps.onCompositionStart();
    });

    // 2s debounce expires while user is mid-composition & choosing autocomplete -> MUST NOT save yet!
    await act(async () => {
      jest.advanceTimersByTime(1000);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mockUpdateJournal).not.toHaveBeenCalled();

    // Another compositionupdate keeps composition live
    act(() => {
      mockLatestEditableProps.onCompositionUpdate();
      jest.advanceTimersByTime(1000);
    });
    expect(mockUpdateJournal).not.toHaveBeenCalled();

    // User taps autocomplete suggestion -> composition ends and final word commits
    const afterAutocomplete = [
      { type: "title", children: [{ text: "Notatka" }] },
      { type: "paragraph", children: [{ text: "Ala ma spotkanie" }] },
    ];
    act(() => {
      mockLatestEditableProps.onCompositionEnd();
      mockLatestPlateOnChange(afterAutocomplete);
    });

    // Wait past the 150ms composition settle grace
    await act(async () => {
      jest.advanceTimersByTime(200);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockUpdateJournal).toHaveBeenCalledTimes(1);
    expect(mockUpdateJournal.mock.calls[0][0].content).toContain("Ala ma spotkanie");
    expect(mockPlateRenderCount).toBe(1);
  });

  test("createTabletAutocompleteFixPlugin replaces autocomplete prefix cleanly and skips during Slate pending-diff flush", () => {
    const pluginConfig = createTabletAutocompleteFixPlugin();

    const makeMockEditor = (initialText, cursorOffset) => {
      const editor = {
        children: [{ type: "p", children: [{ text: initialText }] }],
        selection: {
          anchor: { path: [0, 0], offset: cursorOffset },
          focus: { path: [0, 0], offset: cursorOffset },
        },
        select(range) {
          this.selection = range;
        },
        insertText(text) {
          const leaf = editor.children[0].children[0];
          const start = Math.min(editor.selection.anchor.offset, editor.selection.focus.offset);
          const end = Math.max(editor.selection.anchor.offset, editor.selection.focus.offset);
          leaf.text = leaf.text.slice(0, start) + text + leaf.text.slice(end);
          const nextOffset = start + text.length;
          editor.selection = {
            anchor: { path: [0, 0], offset: nextOffset },
            focus: { path: [0, 0], offset: nextOffset },
          };
        },
      };
      return pluginConfig.withOverrides(editor);
    };

    // Normal autocomplete replacement: "maj" + "maja" -> "maja" (not "majmaja")
    const ed1 = makeMockEditor("maj", 3);
    ed1.insertText("maja");
    expect(ed1.children[0].children[0].text).toBe("maja");

    // Polish diacritics replacement: "zolty" + "żółty" -> "żółty"
    const ed2 = makeMockEditor("zolty", 5);
    ed2.insertText("żółty");
    expect(ed2.children[0].children[0].text).toBe("żółty");

    // During Slate AndroidInputManager pending-diff replay (_isFlushingPendingDiff = true),
    // plugin must NOT expand selection backward (e.g. "ma" + "ma" -> "mama", keeping verifyDiffState valid)
    const ed3 = makeMockEditor("ma", 2);
    ed3._isFlushingPendingDiff = true;
    ed3.insertText("ma");
    ed3._isFlushingPendingDiff = false;
    expect(ed3.children[0].children[0].text).toBe("mama");
  });

  test("patch-slate-android V2 upgrades cleanly from V1 and protects Editable selection, TextString, and pending-diff flush", () => {
    const sampleUnpatchedEsm = `
var IS_IOS = typeof navigator !== 'undefined' && typeof window !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
var IS_ANDROID = typeof navigator !== 'undefined' && /Android/.test(navigator.userAgent);
if (el.textContent.startsWith('\\uFEFF')) { el.textContent = el.textContent.slice(1); }
var zw = !IS_ANDROID || !isLineBreak ? '\\uFEFF' : null;
var TextString = props => {
  useIsomorphicLayoutEffect(() => {
    var textWithTrailing = getTextContent();
    if (ref.current && ref.current.textContent !== textWithTrailing) {
      ref.current.textContent = textWithTrailing;
    }
  });
};
var insertPositionHint = false;
var performAction = () => {
  action.run();
  };
var flush = () => {
  if (!hasPendingDiffs() && !hasPendingAction()) {
      applyPendingSelection();
      return;
    }
  if (diff.diff.text) {
        Editor.insertText(editor, diff.diff.text);
      } else {
        Editor.deleteFragment(editor);
      }
};
var handleCompositionStart = () => {
  IS_COMPOSING.set(editor, true);
};
var handleCompositionEnd = () => {
  setTimeout(() => {
    IS_COMPOSING.set(editor, false);
      flush();
  }, 25);
};
if (insertPositionHint !== false && type !== 'insertText' && type !== 'insertCompositionText') {}
if (Path.equals(targetRange.anchor.path, targetRange.focus.path)) {}
if (!domSelection || !ReactEditor.isFocused(editor) || (_androidInputManagerR = androidInputManagerRef.current) !== null && _androidInputManagerR !== void 0 && _androidInputManagerR.hasPendingAction()) {
  return;
}
if (ReactEditor.isComposing(editor)) {
  setIsComposing(false);
  IS_COMPOSING.set(editor, false);
}
if (!ReactEditor.isComposing(editor)) {
  setIsComposing(true);
  IS_COMPOSING.set(editor, true);
}
`;

    const firstPass = patchSlateReactSource(sampleUnpatchedEsm, { isCjs: false });
    expect(firstPass.alreadyPatched).toBe(false);
    expect(firstPass.content.startsWith(PATCH_MARKER)).toBe(true);
    expect(firstPass.content).not.toContain(PATCH_MARKER_V1);
    expect(firstPass.content).toContain("hasPendingChanges()) || (IS_COMPOSING.get(editor)");
    expect(firstPass.content).toContain(
      "if (IS_COMPOSING.get(_editorForTextString) || (IS_ANDROID && _pDiffsForTextString && _pDiffsForTextString.length > 0))"
    );
    expect(firstPass.content).toContain("editor._isFlushingPendingDiff = true;");
    expect(firstPass.content).toContain("var _clampedOffset = Math.min(_anchorPt.offset, _effText.length);");
    expect(firstPass.content).toContain("if (!IS_ANDROID && ReactEditor.isComposing(editor))");

    // Idempotent on second pass
    const secondPass = patchSlateReactSource(firstPass.content, { isCjs: false });
    expect(secondPass.alreadyPatched).toBe(true);
    expect(secondPass.content).toBe(firstPass.content);
  });
});
