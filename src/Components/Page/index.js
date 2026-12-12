import React, { useState, useEffect, useContext, useRef, useMemo, useCallback } from "react";
import Button from "@mui/material/Button";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import Accordion from "@mui/material/Accordion";
import AccordionSummary from "@mui/material/AccordionSummary";
import AccordionDetails from "@mui/material/AccordionDetails";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import EditIcon from "@mui/icons-material/Edit";
import SaveIcon from "@mui/icons-material/Save";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import ShareIcon from "@mui/icons-material/Share";
import PushPinIcon from "@mui/icons-material/PushPin";
import RefreshIcon from "@mui/icons-material/Refresh";
import AttachFileIcon from "@mui/icons-material/AttachFile";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import moment from "moment";
import NotesLabel from "Components/NotesLabel";
import Notes from "Components/Notes";
import * as apiService from "services/apiService";
import { v4 as uuid } from "uuid";
import * as Common from "../Common.js";
import SlateEditor from "Components/SlateEditor";
import {
  Plate,
  HeadingToolbar,
  PlateFloatingLink,
  createPlateUI,
  createPlugins,
  createBasicElementsPlugin,
  createBasicMarksPlugin,
  createHeadingPlugin,
  createBlockquotePlugin,
  createCodeBlockPlugin,
  createParagraphPlugin,
  createBoldPlugin,
  createItalicPlugin,
  createUnderlinePlugin,
  createStrikethroughPlugin,
  createCodePlugin,
  createFontColorPlugin,
  createListPlugin,
  createIndentPlugin,
  createTablePlugin,
  createLinkPlugin,
  createImagePlugin,
  createMediaEmbedPlugin,
  createExitBreakPlugin,
  createSoftBreakPlugin,
  createResetNodePlugin,
  createNormalizeTypesPlugin,
  createTrailingBlockPlugin,
  createPluginFactory,
  usePlateEditorState,
  withProps,
  StyledElement,
  KEYS_HEADING,
  ELEMENT_PARAGRAPH,
  ELEMENT_BLOCKQUOTE,
  ELEMENT_CODE_BLOCK,
  isBlockAboveEmpty,
  isCodeBlockEmpty,
  isSelectionAtBlockStart,
  isSelectionAtCodeBlockStart,
  unwrapCodeBlock,
} from "@udecode/plate";
import ToolbarButtons, { openColorContextMenu } from "./ToolbarButtons";
import {
  ELEMENT_GETTASK_TASK,
  createGetTaskPlugin,
  GetTaskElement,
} from "./GetTaskPlugin";
import GetTaskPopovers from "./GetTaskPopovers";
import {
  JournalTableElement,
  JournalTableRowElement,
  JournalTableCellElement,
  JournalTableCellHeaderElement,
} from "./TableElements";
import PageAnchor from "Components/PageAnchor";
import { JournalTreeContext } from "Components/JournalContext/index.js";
import statusService from "services/statusService";
import {
  extractImageFilesFromDataTransfer,
  insertImageFilesIntoEditor,
  getActiveUploadCount,
  subscribeUploadCount,
} from "services/imageService";
import { tokenizeSearchQuery, findMatchRanges } from "utils/searchUtils";
import {
  NOTE_UPDATES_CHANNEL,
  buildNoteWindowUrl,
  openNoteInNewWindow,
  broadcastNoteUpdate,
} from "utils/noteWindowUtils";

export { NOTE_UPDATES_CHANNEL, buildNoteWindowUrl, openNoteInNewWindow };

export const AUTOSAVE_DEBOUNCE_MS = 2000;
export const AUTOSAVE_MAX_WAIT_MS = 20000;

function computeNoteSignature(contentObject, pinned) {
  return `${Boolean(pinned) ? "1" : "0"}:${JSON.stringify(contentObject || [])}`;
}

function parsePageContentObject(targetPage) {
  if (targetPage?.contentType === "Slate") {
    try {
      return JSON.parse(targetPage.content);
    } catch (error) {
      return Common.getObjectSlateStructureFromRawDetails("Title12", targetPage.content);
    }
  }
  return Common.getObjectSlateStructureFromRawDetails("Title14", targetPage?.content);
}

const SearchHighlightLeaf = ({ children }) => (
  <mark className="journal-search-mark">{children}</mark>
);

const createSearchHighlightPlugin = createPluginFactory({
  key: "searchHighlight",
  isLeaf: true,
  component: SearchHighlightLeaf,
});

const createTitlePlugin = createPluginFactory({
  key: "title",
  isElement: true,
});

const createParagraphAltPlugin = createPluginFactory({
  key: "paragraph",
  isElement: true,
});

const stripPolishDiacritics = (str) =>
  str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .toLowerCase();

export const createTabletAutocompleteFixPlugin = createPluginFactory({
  key: "tabletAutocompleteFix",
  withOverrides: (editor) => {
    const { insertText } = editor;
    let isPasteOrDrop = false;

    editor._setPasteOrDrop = (val) => {
      isPasteOrDrop = val;
    };

    editor.insertText = (text) => {
      if (
        !isPasteOrDrop &&
        !editor._isFlushingPendingDiff &&
        typeof text === "string" &&
        editor.selection
      ) {
        const trimmed = text.trim();
        const { anchor, focus } = editor.selection;
        const isCollapsed =
          anchor &&
          focus &&
          anchor.offset === focus.offset &&
          anchor.path.length === focus.path.length &&
          anchor.path.every((v, i) => v === focus.path[i]);

        if (isCollapsed && trimmed.length >= 2 && !/^\s/.test(text) && !/\s/.test(trimmed)) {
          try {
            let node = editor;
            for (const idx of anchor.path) {
              node = node?.children?.[idx];
            }
            if (node && typeof node.text === "string") {
              const beforeCursor = node.text.slice(0, anchor.offset);
              const wordMatch = beforeCursor.match(/([^\s.,!?;:()[\]{}"'`~@#$%^&*+=<>\\/|]+)$/);
              if (wordMatch) {
                const typedWord = wordMatch[1];
                const normTrimmed = stripPolishDiacritics(trimmed);
                const normTyped = stripPolishDiacritics(typedWord);
                if (normTrimmed.startsWith(normTyped) && normTrimmed.length >= normTyped.length) {
                  const wordStartOffset = anchor.offset - typedWord.length;
                  if (typeof editor.select === "function") {
                    editor.select({
                      anchor: { path: anchor.path, offset: wordStartOffset },
                      focus: anchor,
                    });
                  }
                }
              }
            }
          } catch (_e) {}
        }
      }
      insertText(text);
    };

    return editor;
  },
  handlers: {
    onPaste: (editor) => () => {
      if (editor._setPasteOrDrop) {
        editor._setPasteOrDrop(true);
        setTimeout(() => editor._setPasteOrDrop(false), 0);
      }
    },
    onDrop: (editor) => () => {
      if (editor._setPasteOrDrop) {
        editor._setPasteOrDrop(true);
        setTimeout(() => editor._setPasteOrDrop(false), 0);
      }
    },
  },
});

let isRightAltDown = false;
if (typeof window !== "undefined") {
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.code === "AltRight") isRightAltDown = true;
    },
    true
  );
  window.addEventListener(
    "keyup",
    (e) => {
      if (e.code === "AltRight") isRightAltDown = false;
    },
    true
  );
  window.addEventListener("blur", () => {
    isRightAltDown = false;
  });
}

const LinkComponent = (props) => {
  const { attributes, children, element } = props;
  return (
    <a
      {...attributes}
      href={element.url}
      target="_blank"
      rel="noopener noreferrer"
      style={{
        color: "#1976d2",
        textDecoration: "underline",
        cursor: "pointer",
        wordBreak: "break-word",
      }}
    >
      {children}
    </a>
  );
};

const plateUI = createPlateUI({
  title: withProps(StyledElement, {
    as: "h1",
    styles: {
      root: {
        margin: "6px 0 8px 0",
        fontSize: "22px",
        fontWeight: "700",
        color: "#1565c0",
      },
    },
  }),
  paragraph: withProps(StyledElement, {
    as: "p",
    styles: {
      root: {
        margin: "4px 0",
        lineHeight: 1.6,
      },
    },
  }),
  h1: withProps(StyledElement, {
    as: "h1",
    styles: {
      root: {
        margin: "18px 0 6px 0",
        fontSize: "20px",
        fontWeight: "700",
        color: "#222",
      },
    },
  }),
  h2: withProps(StyledElement, {
    as: "h2",
    styles: {
      root: {
        margin: "14px 0 4px 0",
        fontSize: "18px",
        fontWeight: "600",
        color: "#333",
      },
    },
  }),
  code_block: withProps(StyledElement, {
    as: "pre",
    styles: {
      root: {
        backgroundColor: "#f5f5f5",
        padding: "12px 16px",
        borderRadius: "6px",
        fontFamily: 'SFMono-Regular, Consolas, "Liberation Mono", Menlo, Courier, monospace',
        fontSize: "13px",
        lineHeight: "1.45",
        overflowX: "auto",
        margin: "10px 0",
        border: "1px solid #e0e0e0",
      },
    },
  }),
  code_line: withProps(StyledElement, {
    as: "div",
    styles: {
      root: {
        fontFamily: 'SFMono-Regular, Consolas, "Liberation Mono", Menlo, Courier, monospace',
        fontSize: "13px",
        whiteSpace: "pre-wrap",
      },
    },
  }),
  lic: withProps(StyledElement, {
    as: "span",
    styles: {
      root: {
        display: "inline",
      },
    },
  }),
  a: LinkComponent,
  [ELEMENT_GETTASK_TASK]: GetTaskElement,
  table: JournalTableElement,
  tr: JournalTableRowElement,
  td: JournalTableCellElement,
  th: JournalTableCellHeaderElement,
});

const createJournalImagePasteDropPlugin = createPluginFactory({
  key: "journalImagePasteDrop",
  withOverrides: (editor) => {
    const { insertData } = editor;

    editor.insertData = (dataTransfer) => {
      const imageFiles = extractImageFilesFromDataTransfer(dataTransfer);
      if (imageFiles.length > 0) {
        const plainText = (dataTransfer.getData("text/plain") || "").trim();
        const isFileUriOnly = plainText.startsWith("file://");
        if (!plainText || isFileUriOnly) {
          insertImageFilesIntoEditor(editor, imageFiles);
          return;
        }
      }
      insertData(dataTransfer);
    };

    return editor;
  },
});

const platePlugins = createPlugins(
  [
    createBasicElementsPlugin(),
    createTitlePlugin(),
    createParagraphAltPlugin(),
    createNormalizeTypesPlugin({
      options: {
        rules: [{ path: [0], strictType: "title" }],
      },
    }),
    createTrailingBlockPlugin({
      options: {
        type: "p",
      },
    }),
    createExitBreakPlugin({
      options: {
        rules: [
          {
            hotkey: "mod+enter",
          },
          {
            hotkey: "mod+shift+enter",
            before: true,
          },
          {
            hotkey: "enter",
            query: {
              start: true,
              end: true,
              allow: [...KEYS_HEADING, "title"],
            },
            relative: true,
            level: 1,
          },
        ],
      },
    }),
    createResetNodePlugin({
      options: {
        rules: [
          {
            types: [ELEMENT_BLOCKQUOTE],
            defaultType: ELEMENT_PARAGRAPH,
            hotkey: "Enter",
            predicate: isBlockAboveEmpty,
          },
          {
            types: [ELEMENT_BLOCKQUOTE],
            defaultType: ELEMENT_PARAGRAPH,
            hotkey: "Backspace",
            predicate: isSelectionAtBlockStart,
          },
          {
            types: [ELEMENT_CODE_BLOCK],
            defaultType: ELEMENT_PARAGRAPH,
            onReset: unwrapCodeBlock,
            hotkey: "Enter",
            predicate: isCodeBlockEmpty,
          },
          {
            types: [ELEMENT_CODE_BLOCK],
            defaultType: ELEMENT_PARAGRAPH,
            onReset: unwrapCodeBlock,
            hotkey: "Backspace",
            predicate: isSelectionAtCodeBlockStart,
          },
        ],
      },
    }),
    createBasicMarksPlugin(),
    createHeadingPlugin(),
    createBlockquotePlugin(),
    createCodeBlockPlugin(),
    createParagraphPlugin(),
    createBoldPlugin(),
    createItalicPlugin(),
    createUnderlinePlugin(),
    createStrikethroughPlugin(),
    createCodePlugin(),
    createFontColorPlugin({
      handlers: {
        onKeyDown: (editor) => (e) => {
          if (e.defaultPrevented) return;
          const lower = (e.key || "").toLowerCase();
          const isCtrlM =
            (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (lower === "m" || e.code === "KeyM");
          const isLeftAltC =
            e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !isRightAltDown && (lower === "c" || e.code === "KeyC");
          if (isCtrlM || isLeftAltC) {
            e.preventDefault();
            e.stopPropagation();
            openColorContextMenu(editor);
          }
        },
      },
    }),
    createListPlugin(),
    createIndentPlugin({
      offset: 24,
      unit: "px",
    }),
    createTablePlugin({
      options: {
        initialTableWidth: 600,
      },
    }),
    createLinkPlugin({
      renderAfterEditable: PlateFloatingLink,
    }),
    createGetTaskPlugin(),
    createImagePlugin({
      options: {
        disableUploadInsert: true,
      },
    }),
    createJournalImagePasteDropPlugin(),
    createMediaEmbedPlugin(),
    createSoftBreakPlugin(),
    createTabletAutocompleteFixPlugin(),
    createSearchHighlightPlugin(),
  ],
  {
    components: plateUI,
  }
);

function PlateEditorBridge({ onEditorReady }) {
  const editor = usePlateEditorState();
  useEffect(() => {
    if (onEditorReady && editor) {
      onEditorReady(editor);
    }
  }, [onEditorReady, editor]);
  return null;
}

const HEADING_TOOLBAR_STYLE = {
  margin: "0 0 12px 0",
  padding: "4px 8px",
  minHeight: "unset",
  borderRadius: "6px",
  background: "#f8f9fa",
  border: "1px solid #e0e0e0",
  flexWrap: "wrap",
  gap: "2px",
};

const MemoizedPlateEditor = React.memo(function MemoizedPlateEditor({
  plateId,
  initialValue,
  onChange,
  readOnly,
  editableProps,
  onEditorReady,
}) {
  const firstChildren = useMemo(
    () => (
      <>
        <PlateEditorBridge onEditorReady={onEditorReady} />
        {!readOnly ? (
          <HeadingToolbar style={HEADING_TOOLBAR_STYLE}>
            <ToolbarButtons onEditorReady={onEditorReady} />
          </HeadingToolbar>
        ) : null}
      </>
    ),
    [onEditorReady, readOnly]
  );

  return (
    <Plate
      id={plateId}
      initialValue={initialValue}
      onChange={onChange}
      plugins={platePlugins}
      readOnly={readOnly}
      editableProps={editableProps}
      firstChildren={firstChildren}
    />
  );
});

function createSaveStatusStore() {
  let state = { saveStatus: "idle", lastSavedAt: null };
  const listeners = new Set();
  return {
    getState: () => state,
    setState: (updater) => {
      const next = typeof updater === "function" ? updater(state) : { ...state, ...updater };
      if (next.saveStatus === state.saveStatus && next.lastSavedAt === state.lastSavedAt) {
        return;
      }
      state = next;
      listeners.forEach((listener) => listener(state));
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const SaveStatusBadge = React.memo(function SaveStatusBadge({ statusStore }) {
  const [state, setState] = useState(() => statusStore.getState());

  useEffect(() => {
    setState(statusStore.getState());
    return statusStore.subscribe(setState);
  }, [statusStore]);

  const { saveStatus, lastSavedAt } = state;
  const formattedLastSaved = lastSavedAt ? moment(lastSavedAt).format("HH:mm:ss") : null;
  let saveStatusLabel = null;
  if (saveStatus === "saving") {
    saveStatusLabel = "saving...";
  } else if (saveStatus === "error") {
    saveStatusLabel = formattedLastSaved
      ? `save failed, last saved ${formattedLastSaved}`
      : "save failed";
  } else if (saveStatus === "dirty") {
    saveStatusLabel = formattedLastSaved
      ? `unsaved, last saved ${formattedLastSaved}`
      : "unsaved...";
  } else if (saveStatus === "offline" && formattedLastSaved) {
    saveStatusLabel = `last saved offline ${formattedLastSaved}`;
  } else if (saveStatus === "saved" && formattedLastSaved) {
    saveStatusLabel = `last saved ${formattedLastSaved}`;
  }

  if (!saveStatusLabel) {
    return null;
  }

  return (
    <Typography
      variant="caption"
      data-testid="page-save-status"
      sx={{
        fontSize: "0.75rem",
        lineHeight: 1,
        color:
          saveStatus === "error"
            ? "#d32f2f"
            : saveStatus === "saving"
              ? "#1976d2"
              : saveStatus === "dirty"
                ? "#ed6c02"
                : "#2e7d32",
      }}
    >
      ({saveStatusLabel})
    </Typography>
  );
});

const COMPOSITION_MAX_DURATION_MS = 10000;
const COMPOSITION_SETTLE_DELAY_MS = 150;

function hasRenderedMetadataChanged(prev, next) {
  if (!prev || !next) return true;
  return (
    prev.pageId !== next.pageId ||
    prev.date !== next.date ||
    Boolean(prev.pinned) !== Boolean(next.pinned) ||
    Boolean(prev.isOfflinePending) !== Boolean(next.isOfflinePending) ||
    (prev.publicHash || null) !== (next.publicHash || null) ||
    prev.subject !== next.subject ||
    prev.mode !== next.mode ||
    Boolean(prev.Deleted) !== Boolean(next.Deleted) ||
    prev.journalId !== next.journalId
  );
}

function Page({
  page,
  updatePageInList,
  isHighlighted,
  highlightQuery,
  onClearHighlight,
  isStandaloneWindow = false,
  onModeChange,
}) {
  //const { meeting, ...rest } = props;
  const [localPageObject, setLocalPageObject] = useState(() => {
    let pageContentObject = null;
    if (page?.contentType === "Slate") {
      try {
        pageContentObject = JSON.parse(page.content);
      } catch (error) {
        pageContentObject = Common.getObjectSlateStructureFromRawDetails("Title12", page.content);
      }
    } else {
      pageContentObject = Common.getObjectSlateStructureFromRawDetails("Title14", page?.content);
    }

    return {
      ...page,
      contentObject: pageContentObject,
      contentType: "Slate",
      mode: page?.mode === undefined ? "readonly" : page.mode,
    };
  });
  const [journalPath, setJournalPath] = useState();
  const [uploadCount, setUploadCount] = useState(() => Number(getActiveUploadCount()) || 0);
  const [readonlyVersion, setReadonlyVersion] = useState(0);
  const [editVersion, setEditVersion] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const saveStatusStoreRef = useRef(null);
  if (!saveStatusStoreRef.current) {
    saveStatusStoreRef.current = createSaveStatusStore();
  }
  const saveStatusStore = saveStatusStoreRef.current;
  const setSaveStatus = useCallback(
    (nextStatusOrUpdater) => {
      saveStatusStore.setState((prev) => {
        const nextStatus =
          typeof nextStatusOrUpdater === "function"
            ? nextStatusOrUpdater(prev.saveStatus)
            : nextStatusOrUpdater;
        if (nextStatus === prev.saveStatus) {
          return prev;
        }
        return { ...prev, saveStatus: nextStatus };
      });
    },
    [saveStatusStore]
  );
  const setLastSavedAt = useCallback(
    (nextDate) => {
      saveStatusStore.setState((prev) => ({ ...prev, lastSavedAt: nextDate }));
    },
    [saveStatusStore]
  );
  const [linkCopiedFeedback, setLinkCopiedFeedback] = useState(false);
  const linkCopiedTimerRef = useRef(null);
  const contentObjectRef = useRef(localPageObject?.contentObject);
  const localPageObjectRef = useRef(localPageObject);
  const plateEditorRef = useRef(null);
  const cardRef = useRef(null);
  const uploadCountRef = useRef(uploadCount);
  uploadCountRef.current = uploadCount;
  const lastSavedSignatureRef = useRef(
    page?.pageId != null
      ? computeNoteSignature(localPageObject?.contentObject, localPageObject?.pinned)
      : null
  );
  const inFlightSaveRef = useRef(null);
  const pendingAutosaveAfterFlightRef = useRef(false);
  const isComposingRef = useRef(false);
  const compositionActivityAtRef = useRef(0);
  const pendingAutosaveAfterCompositionRef = useRef(false);
  const compositionSettleTimerRef = useRef(null);
  const debounceTimerRef = useRef(null);
  const maxWaitTimerRef = useRef(null);
  const autoCreatedRef = useRef(false);
  const isUnmountedRef = useRef(false);

  const isCompositionActive = useCallback(() => {
    if (!isComposingRef.current) return false;
    if (Date.now() - compositionActivityAtRef.current > COMPOSITION_MAX_DURATION_MS) {
      isComposingRef.current = false;
      return false;
    }
    return true;
  }, []);

  const clearCompositionSettleTimer = useCallback(() => {
    if (compositionSettleTimerRef.current) {
      clearTimeout(compositionSettleTimerRef.current);
      compositionSettleTimerRef.current = null;
    }
  }, []);

  const handleCompositionStart = useCallback(() => {
    isComposingRef.current = true;
    compositionActivityAtRef.current = Date.now();
    clearCompositionSettleTimer();
  }, [clearCompositionSettleTimer]);

  const handleCompositionUpdate = useCallback(() => {
    isComposingRef.current = true;
    compositionActivityAtRef.current = Date.now();
    clearCompositionSettleTimer();
  }, [clearCompositionSettleTimer]);

  const handleCompositionEnd = useCallback(() => {
    isComposingRef.current = false;
    clearCompositionSettleTimer();
    if (pendingAutosaveAfterCompositionRef.current) {
      compositionSettleTimerRef.current = setTimeout(() => {
        compositionSettleTimerRef.current = null;
        if (!isCompositionActive() && pendingAutosaveAfterCompositionRef.current) {
          pendingAutosaveAfterCompositionRef.current = false;
          if (triggerAutosaveNowRef.current) {
            triggerAutosaveNowRef.current();
          }
        }
      }, COMPOSITION_SETTLE_DELAY_MS);
    }
  }, [clearCompositionSettleTimer, isCompositionActive]);

  const highlightTokens = useMemo(
    () => (highlightQuery ? tokenizeSearchQuery(highlightQuery) : []),
    [highlightQuery]
  );

  const editableProps = useMemo(() => {
    const base = {
      placeholder: "Type...",
      spellCheck: true,
      onCompositionStart: handleCompositionStart,
      onCompositionUpdate: handleCompositionUpdate,
      onCompositionEnd: handleCompositionEnd,
    };
    if (highlightTokens.length === 0) {
      return base;
    }
    return {
      ...base,
      decorate: ([node, path]) => {
        if (!node || typeof node.text !== "string" || !node.text) {
          return [];
        }
        const ranges = findMatchRanges(node.text, highlightTokens);
        if (ranges.length === 0) {
          return [];
        }
        return ranges.map(([start, end]) => ({
          anchor: { path, offset: start },
          focus: { path, offset: end },
          searchHighlight: true,
        }));
      },
    };
  }, [highlightTokens, handleCompositionStart, handleCompositionUpdate, handleCompositionEnd]);

  useEffect(() => {
    if (!isHighlighted || highlightTokens.length === 0) return;
    const timer = setTimeout(() => {
      const firstMark = cardRef.current?.querySelector(".journal-search-mark");
      if (firstMark && typeof firstMark.scrollIntoView === "function") {
        firstMark.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [isHighlighted, highlightTokens]);

  useEffect(() => {
    const unsub = subscribeUploadCount((cnt) => setUploadCount(cnt));
    return unsub;
  }, []);

  const journalTreeContext = useContext(JournalTreeContext);

  const isFirstSyncEffectRef = useRef(true);
  const lastSyncVersionRef = useRef(page?.syncVersion || 0);

  useEffect(() => {
    const incomingSyncVersion = page?.syncVersion || 0;
    const isExternalSync = incomingSyncVersion !== lastSyncVersionRef.current;
    lastSyncVersionRef.current = incomingSyncVersion;

    if (isFirstSyncEffectRef.current) {
      isFirstSyncEffectRef.current = false;
      return;
    }

    // Do not clobber active editing in this window (own saves or external updates)
    if (
      localPageObjectRef.current?.mode === "edit" &&
      page.frontendId === localPageObjectRef.current?.frontendId
    ) {
      if (page.publicHash && page.publicHash !== localPageObjectRef.current?.publicHash) {
        const withHash = { ...localPageObjectRef.current, publicHash: page.publicHash };
        localPageObjectRef.current = withHash;
        setLocalPageObject(withHash);
      }
      return;
    }

    let pageContentObject = null;
    if (page.contentType === "Slate") {
      try {
        pageContentObject = JSON.parse(page.content);
      } catch (error) {
        pageContentObject = Common.getObjectSlateStructureFromRawDetails("Title12", page.content);
      }
    } else {
      pageContentObject = Common.getObjectSlateStructureFromRawDetails("Title14", page.content);
    }

    contentObjectRef.current = pageContentObject;
    if (page.pageId != null) {
      lastSavedSignatureRef.current = computeNoteSignature(pageContentObject, page.pinned);
    }
    const nextMode = isExternalSync
      ? localPageObjectRef.current?.mode || "readonly"
      : page.mode === undefined
        ? "readonly"
        : page.mode;
    let x = {
      ...page,
      contentObject: pageContentObject,
      contentType: "Slate",
      mode: nextMode,
    };
    localPageObjectRef.current = x;
    setLocalPageObject(x);
    if (nextMode === "readonly") {
      setReadonlyVersion((v) => v + 1);
    }
  }, [
    page.pageId,
    page.frontendId,
    page.mode,
    page.content,
    page.contentType,
    page.pinned,
    page.subject,
    page.publicHash,
    page.syncVersion,
  ]);

  useEffect(() => {
    setJournalPath(journalTreeContext.findPath(page.journalId));
  }, [page.journalId, journalTreeContext.findPath]);

  const clearAutosaveTimers = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (maxWaitTimerRef.current) {
      clearTimeout(maxWaitTimerRef.current);
      maxWaitTimerRef.current = null;
    }
  };

  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      clearAutosaveTimers();
      clearCompositionSettleTimer();
      isComposingRef.current = false;
      pendingAutosaveAfterCompositionRef.current = false;
      if (linkCopiedTimerRef.current) {
        clearTimeout(linkCopiedTimerRef.current);
      }
    };
  }, [clearCompositionSettleTimer]);

  useEffect(() => {
    const fetchData = async () => {
      // const data = await apiService.getTreePath(page.journalId);
      // setJournalPath(data);
      // console.log(data);
    };
    if (page != null) {
      // fetchData();
    }
  }, [page.pageID]);

  // const [mode, setMode] = useState('readonly');
  const effectiveDate = localPageObject?.date || page.date;
  let mt = moment(effectiveDate);
  let dtDescription = effectiveDate ? mt.fromNow() : "";
  let dtFormated = effectiveDate ? mt.format("YYYY.MM.DD hh:mm") : "";
  const buttonStyle = { textAlign: "left" };

  const pageContentObjectChanged = (contentObject) => {
    contentObjectRef.current = contentObject;
    const nextPage = { ...(localPageObjectRef.current || localPageObject), contentObject };
    localPageObjectRef.current = nextPage;
    setLocalPageObject(nextPage);
  };

  const showLinkCopiedFeedback = () => {
    if (!isStandaloneWindow) {
      return;
    }
    if (linkCopiedTimerRef.current) {
      clearTimeout(linkCopiedTimerRef.current);
    }
    setLinkCopiedFeedback(true);
    linkCopiedTimerRef.current = setTimeout(() => {
      setLinkCopiedFeedback(false);
      linkCopiedTimerRef.current = null;
    }, 2500);
  };

  const hasUnsavedChanges = () => {
    const current = localPageObjectRef.current || localPageObject;
    if (!current || current.Deleted) return false;
    if (current.pageId == null) return true;
    const currentContent = contentObjectRef.current || current.contentObject;
    return computeNoteSignature(currentContent, current.pinned) !== lastSavedSignatureRef.current;
  };

  const triggerAutosaveNow = (options = {}) => {
    const { forceDuringComposition = false } = options || {};
    clearAutosaveTimers();
    if (isUnmountedRef.current) return;
    if (localPageObjectRef.current?.Deleted) return;
    if (!forceDuringComposition && isCompositionActive()) {
      pendingAutosaveAfterCompositionRef.current = true;
      return;
    }
    pendingAutosaveAfterCompositionRef.current = false;
    if (uploadCountRef.current > 0) {
      pendingAutosaveAfterFlightRef.current = true;
      return;
    }
    if (!hasUnsavedChanges()) {
      return;
    }
    if (saveRef.current) {
      saveRef.current(null, null, { silent: true }).catch(() => {
        // Error state is already shown in the note header status
      });
    }
  };

  const scheduleAutosave = () => {
    if (isUnmountedRef.current || localPageObjectRef.current?.Deleted) {
      return;
    }
    setSaveStatus((prev) => (prev === "saving" ? prev : "dirty"));
    if (inFlightSaveRef.current) {
      pendingAutosaveAfterFlightRef.current = true;
      return;
    }
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      triggerAutosaveNow();
    }, AUTOSAVE_DEBOUNCE_MS);

    if (!maxWaitTimerRef.current) {
      maxWaitTimerRef.current = setTimeout(() => {
        maxWaitTimerRef.current = null;
        triggerAutosaveNow();
      }, AUTOSAVE_MAX_WAIT_MS);
    }
  };

  const edit = () => {
    const basePage = localPageObjectRef.current || localPageObject;
    const latestContent = contentObjectRef.current || basePage.contentObject;
    const nextPage = { ...basePage, contentObject: latestContent, mode: "edit" };
    localPageObjectRef.current = nextPage;
    setLocalPageObject(nextPage);
    if (nextPage.pageId != null) {
      lastSavedSignatureRef.current = computeNoteSignature(latestContent, nextPage.pinned);
    }
    if (typeof onModeChange === "function") {
      onModeChange("edit");
    }
  };

  const updateState = (event) => {
    const value = event.target.value;
    const name = event.target.name;
    setLocalPageObject((prev) => ({ ...prev, [name]: value }));
  };

  const updateElementInList = (value, journalItemDetailsGuid, field) => {
    let journalItemDetailNotes = value;
    let notes = localPageObject.contentList;
    var editedElement = notes.find((x) => x.guid === journalItemDetailsGuid);
    editedElement[field] = journalItemDetailNotes;
    setLocalPageObject((prevMeeting) => ({ ...prevMeeting, notesList: notes }));
  };
  // const newJournalItemDetails = () => {
  // 	let newNotesList = [...localPageObject.contentList, { type: 'new', notes: 'Add notes here', guid: uuid(), status: 'New' }]
  // 	setLocalPageObject(prevlocalPageObject => ({ ...prevlocalPageObject, notesList: newNotesList }));
  // }

  const save = async (overrideContentObject = null, basePageOverride = null, options = {}) => {
    const { silent = false } = options || {};
    clearAutosaveTimers();

    if (inFlightSaveRef.current) {
      if (silent && !overrideContentObject && !basePageOverride) {
        pendingAutosaveAfterFlightRef.current = true;
        return inFlightSaveRef.current;
      }
      try {
        await inFlightSaveRef.current;
      } catch {
        // Proceed with the explicit save using latest local state
      }
    }

    const executeSave = async () => {
      let eventSum = undefined; // we need it to keep mode=edit, which is not returned from server
      const currentPageObj = basePageOverride
        ? { ...(localPageObjectRef.current || localPageObject), ...basePageOverride }
        : localPageObjectRef.current || localPageObject;
      const latestContentObject =
        overrideContentObject || contentObjectRef.current || currentPageObj.contentObject;
      if (overrideContentObject) {
        contentObjectRef.current = latestContentObject;
      }
      const savingSignature = computeNoteSignature(latestContentObject, currentPageObj.pinned);
      const { autoCreate: _ignoredAutoCreate, ...cleanBase } = currentPageObj;
      const pageToSave = {
        ...cleanBase,
        contentObject: latestContentObject,
        contentType: "Slate",
        content: JSON.stringify(latestContentObject),
        plainText: Common.getPlainTextFromSlateStructure(latestContentObject),
      };

      if (!isUnmountedRef.current) {
        setSaveStatus("saving");
      }

      try {
        if (pageToSave.pageId == null) {
          let savedEvent = silent
            ? await apiService.savePage(pageToSave, { silent: true })
            : await apiService.savePage(pageToSave);

          eventSum = { ...pageToSave, ...savedEvent, mode: pageToSave.mode };
        } else {
          let updatedRes = silent
            ? await apiService.updateJournal(pageToSave, { silent: true })
            : await apiService.updateJournal(pageToSave);
          eventSum = {
            ...pageToSave,
            isOfflinePending: Boolean(updatedRes?.isOfflinePending),
          };
        }

        lastSavedSignatureRef.current = savingSignature;

        // Preserve any keystrokes, mode changes, or newly generated publicHash made while the request was in flight
        const liveContent = contentObjectRef.current || eventSum.contentObject;
        const livePinned = Boolean(localPageObjectRef.current?.pinned ?? eventSum.pinned);
        const liveMode = localPageObjectRef.current?.mode ?? eventSum.mode;
        const livePublicHash = localPageObjectRef.current?.publicHash || eventSum.publicHash;
        const prevLocalState = localPageObjectRef.current;
        const nextLocalState = {
          ...eventSum,
          contentObject: liveContent,
          pinned: livePinned,
          mode: liveMode,
          ...(livePublicHash ? { publicHash: livePublicHash } : {}),
        };
        localPageObjectRef.current = nextLocalState;
        if (!isUnmountedRef.current) {
          const shouldUpdateLocalState =
            !silent ||
            liveMode !== "edit" ||
            pageToSave.mode !== "edit" ||
            Boolean(journalTreeContext?.debug) ||
            hasRenderedMetadataChanged(prevLocalState, nextLocalState);
          if (shouldUpdateLocalState) {
            setLocalPageObject(nextLocalState);
          }
          setLastSavedAt(new Date());
          if (liveMode === "readonly" && pageToSave.mode === "readonly") {
            setReadonlyVersion((v) => v + 1);
          }
        }

        if (typeof updatePageInList === "function") {
          updatePageInList(
            livePublicHash ? { ...eventSum, publicHash: livePublicHash } : eventSum
          );
        }

        broadcastNoteUpdate({
          type: "PAGE_UPDATED",
          page: {
            pageId: eventSum.pageId,
            journalId: eventSum.journalId,
            subject: eventSum.subject,
            content: eventSum.content,
            contentType: eventSum.contentType,
            plainText: eventSum.plainText,
            pinned: eventSum.pinned,
            date: eventSum.date,
            isOfflinePending: eventSum.isOfflinePending,
            ...(livePublicHash ? { publicHash: livePublicHash } : {}),
          },
        });

        const liveSignatureAfterSave = computeNoteSignature(liveContent, livePinned);
        if (!isUnmountedRef.current) {
          if (liveSignatureAfterSave !== savingSignature) {
            setSaveStatus("dirty");
          } else {
            setSaveStatus(eventSum.isOfflinePending ? "offline" : "saved");
          }
        }

        return eventSum;
      } catch (err) {
        if (!isUnmountedRef.current) {
          setSaveStatus("error");
        }
        throw err;
      }
    };

    const promise = executeSave();
    inFlightSaveRef.current = promise;

    try {
      return await promise;
    } finally {
      if (inFlightSaveRef.current === promise) {
        inFlightSaveRef.current = null;
      }
      if (!isUnmountedRef.current && !localPageObjectRef.current?.Deleted) {
        const shouldFollowUp = pendingAutosaveAfterFlightRef.current;
        pendingAutosaveAfterFlightRef.current = false;
        if (shouldFollowUp && !(uploadCountRef.current > 0) && hasUnsavedChanges()) {
          if (isCompositionActive()) {
            pendingAutosaveAfterCompositionRef.current = true;
          } else {
            save(null, null, { silent: true }).catch(() => {});
          }
        } else if (hasUnsavedChanges() && localPageObjectRef.current?.mode === "edit") {
          scheduleAutosave();
        }
      }
    }
  };

  const ensurePageSavedForGetTask = async () => {
    if (inFlightSaveRef.current) {
      try {
        await inFlightSaveRef.current;
      } catch {
        // Fall through to explicit save below
      }
    }
    const currentPageObj = localPageObjectRef.current || localPageObject;
    if (currentPageObj.pageId != null) {
      return currentPageObj;
    }
    return await save();
  };

  const persistCurrentAstForGetTask = async (astNodes, basePage = null) => {
    const cloned = astNodes ? JSON.parse(JSON.stringify(astNodes)) : contentObjectRef.current;
    const latestBase = basePage
      ? { ...(localPageObjectRef.current || localPageObject), ...basePage }
      : localPageObjectRef.current || localPageObject;
    return await save(cloned, latestBase);
  };

  const getPageTitleForGetTask = () => {
    const nodes = contentObjectRef.current || localPageObject?.contentObject;
    if (Array.isArray(nodes) && nodes.length > 0) {
      const firstLine = Common.getPlainTextFromSlateStructure([nodes[0]]).trim();
      if (firstLine && firstLine !== "Page" && firstLine !== "Title") {
        return firstLine;
      }
    }
    return localPageObject?.subject || "";
  };

  const close = () => {
    clearAutosaveTimers();
    clearCompositionSettleTimer();
    isComposingRef.current = false;
    pendingAutosaveAfterCompositionRef.current = false;
    const basePage = localPageObjectRef.current || localPageObject;
    const shouldFlush =
      basePage?.mode === "edit" &&
      !(uploadCountRef.current > 0) &&
      hasUnsavedChanges();
    const latestContentObject = contentObjectRef.current || basePage.contentObject;
    const nextPage = { ...basePage, contentObject: latestContentObject, mode: "readonly" };
    localPageObjectRef.current = nextPage;
    setLocalPageObject(nextPage);
    setReadonlyVersion((v) => v + 1);
    if (typeof onModeChange === "function") {
      onModeChange("readonly");
    }
    if (shouldFlush && saveRef.current) {
      saveRef.current(latestContentObject, nextPage, { silent: true }).catch(() => {});
    }
  };

  const deletePage = async () => {
    clearAutosaveTimers();
    clearCompositionSettleTimer();
    isComposingRef.current = false;
    pendingAutosaveAfterCompositionRef.current = false;
    pendingAutosaveAfterFlightRef.current = false;
    if (inFlightSaveRef.current) {
      try {
        await inFlightSaveRef.current;
      } catch {
        // Ignore failed create/update before delete
      }
    }
    const targetPage = localPageObjectRef.current || localPageObject;
    if (targetPage?.pageId != null) {
      await apiService.deleteMeeting(targetPage.pageId);
    }
    const deletedObj = { ...targetPage, Deleted: true };
    localPageObjectRef.current = deletedObj;
    setLocalPageObject(deletedObj);
    if (typeof updatePageInList === "function") {
      updatePageInList(deletedObj);
    }
    if (targetPage?.pageId != null) {
      broadcastNoteUpdate({
        type: "PAGE_DELETED",
        pageId: targetPage.pageId,
      });
    }
  };

  const removePageFromList = (page) => {
    clearAutosaveTimers();
    clearCompositionSettleTimer();
    isComposingRef.current = false;
    pendingAutosaveAfterCompositionRef.current = false;
    page.Deleted = true;
    localPageObjectRef.current = page;
    if (typeof updatePageInList === "function") {
      updatePageInList(page);
    }
    setLocalPageObject(page);
  };

  const checkState = () => {
    console.log(page);
    console.log(pageContentObjectChanged);
  };

  const onFileChange = async (event) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = "";
    if (files.length > 0 && plateEditorRef.current) {
      await insertImageFilesIntoEditor(plateEditorRef.current, files);
    }
  };

  const copyPublicLink = async () => {
    const pageId = localPageObjectRef.current?.pageId || localPageObject?.pageId || page?.pageId;
    if (!pageId) {
      statusService.warn("Page is not saved yet");
      return;
    }
    const result = await apiService.getPagePublicHash(pageId);
    if (result) {
      const updatedLocal = {
        ...(localPageObjectRef.current || localPageObject),
        publicHash: result,
      };
      localPageObjectRef.current = updatedLocal;
      if (!isUnmountedRef.current) {
        setLocalPageObject(updatedLocal);
      }
      if (typeof updatePageInList === "function") {
        updatePageInList(updatedLocal);
      }
      broadcastNoteUpdate({
        type: "PAGE_UPDATED",
        page: {
          pageId,
          publicHash: result,
        },
      });
      const fullUrl = Common.getPagePublicUrl(result);
      await Common.copyTextToClipboard(fullUrl);
      statusService.success("Page public link copied to clipboard!");
      showLinkCopiedFeedback();
    }
  };

  const handleOpenInNewWindow = () => {
    const pageId = localPageObject?.pageId || page?.pageId;
    if (!pageId) {
      statusService.warn("Save the page first to open in a new window");
      return;
    }
    const targetMode = localPageObject?.mode === "edit" ? "edit" : "readonly";
    openNoteInNewWindow(pageId, targetMode);
    if (localPageObject?.mode !== "readonly") {
      close();
    }
  };

  const refreshPage = async () => {
    const current = localPageObjectRef.current || localPageObject;
    const targetPageId = current?.pageId ?? page?.pageId;
    if (targetPageId == null || isRefreshing) {
      return;
    }

    if (current?.mode === "edit" && hasUnsavedChanges()) {
      const confirmed =
        typeof window !== "undefined" && typeof window.confirm === "function"
          ? window.confirm(
              "Masz niezapisane zmiany w tej notatce. Odświeżenie z serwera je nadpisze. Kontynuować?"
            )
          : true;
      if (!confirmed) {
        return;
      }
    }

    clearAutosaveTimers();
    clearCompositionSettleTimer();
    isComposingRef.current = false;
    pendingAutosaveAfterCompositionRef.current = false;
    pendingAutosaveAfterFlightRef.current = false;

    setIsRefreshing(true);
    try {
      const fetched = await apiService.fetchMeeting(targetPageId);
      if (isUnmountedRef.current) return;
      if (!fetched || fetched.pageId == null) {
        statusService.warn("Nie znaleziono notatki na serwerze.");
        return;
      }

      const pageContentObject = parsePageContentObject(fetched);
      const latestCurrent = localPageObjectRef.current || localPageObject;
      const preservedMode = latestCurrent?.mode === "edit" ? "edit" : "readonly";
      const refreshedPage = {
        ...latestCurrent,
        ...fetched,
        frontendId: latestCurrent?.frontendId || page?.frontendId,
        contentObject: pageContentObject,
        contentType: "Slate",
        mode: preservedMode,
        isOfflinePending: Boolean(fetched.isOfflinePending),
      };

      contentObjectRef.current = pageContentObject;
      localPageObjectRef.current = refreshedPage;
      lastSavedSignatureRef.current = computeNoteSignature(
        pageContentObject,
        refreshedPage.pinned
      );
      setSaveStatus("idle");
      setLocalPageObject(refreshedPage);
      if (preservedMode === "readonly") {
        setReadonlyVersion((v) => v + 1);
      } else {
        setEditVersion((v) => v + 1);
      }

      if (typeof updatePageInList === "function") {
        updatePageInList(refreshedPage);
      }

      broadcastNoteUpdate({
        type: "PAGE_UPDATED",
        page: {
          pageId: refreshedPage.pageId,
          journalId: refreshedPage.journalId,
          subject: refreshedPage.subject,
          content: refreshedPage.content,
          contentType: refreshedPage.contentType,
          plainText: refreshedPage.plainText,
          pinned: refreshedPage.pinned,
          date: refreshedPage.date,
          isOfflinePending: refreshedPage.isOfflinePending,
          ...(refreshedPage.publicHash ? { publicHash: refreshedPage.publicHash } : {}),
        },
      });
    } catch (err) {
      console.error("Failed to refresh page:", err);
    } finally {
      if (!isUnmountedRef.current) {
        setIsRefreshing(false);
      }
    }
  };

  const saveRef = useRef(null);
  saveRef.current = save;
  const triggerAutosaveNowRef = useRef(null);
  triggerAutosaveNowRef.current = triggerAutosaveNow;

  // Immediately persist newly created notes (marked with autoCreate) on mount
  useEffect(() => {
    if (
      page?.autoCreate &&
      localPageObjectRef.current?.pageId == null &&
      !autoCreatedRef.current
    ) {
      autoCreatedRef.current = true;
      if (saveRef.current) {
        saveRef.current(null, null, { silent: true }).catch(() => {});
      }
    }
  }, [page?.autoCreate, page?.frontendId]);

  // Resume deferred autosave once image uploads finish
  useEffect(() => {
    if (!(uploadCount > 0) && pendingAutosaveAfterFlightRef.current && !inFlightSaveRef.current) {
      pendingAutosaveAfterFlightRef.current = false;
      if (triggerAutosaveNowRef.current) {
        triggerAutosaveNowRef.current();
      }
    }
  }, [uploadCount]);

  // Ctrl+S / Cmd+S shortcut while editing (in both main window and popup)
  useEffect(() => {
    if (localPageObject?.mode === "readonly") {
      return undefined;
    }
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key || "").toLowerCase() === "s") {
        e.preventDefault();
        if (!(uploadCountRef.current > 0) && saveRef.current) {
          saveRef.current().catch(() => {});
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [localPageObject?.mode]);

  // Flush pending autosave when tab is hidden / closed, and warn on beforeunload if unsaved/saving
  useEffect(() => {
    if (localPageObject?.mode === "readonly") {
      return undefined;
    }
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden" && triggerAutosaveNowRef.current) {
        triggerAutosaveNowRef.current({ forceDuringComposition: true });
      }
    };
    const handlePageHide = () => {
      if (triggerAutosaveNowRef.current) {
        triggerAutosaveNowRef.current({ forceDuringComposition: true });
      }
    };
    const handleBeforeUnload = (e) => {
      const currentSaveStatus = saveStatusStore.getState().saveStatus;
      if (
        inFlightSaveRef.current ||
        currentSaveStatus === "dirty" ||
        currentSaveStatus === "saving" ||
        currentSaveStatus === "error"
      ) {
        if (triggerAutosaveNowRef.current) {
          triggerAutosaveNowRef.current({ forceDuringComposition: true });
        }
        e.preventDefault();
        e.returnValue = "";
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [localPageObject?.mode, saveStatusStore]);

  const hasSavedPageId = (localPageObject?.pageId || page?.pageId) != null;

  const getEditModeButtons = () => {
    return (
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          mt: 2,
          pt: 1.5,
          borderTop: "1px solid #f0f0f0",
          flexWrap: "wrap",
          "& .MuiButton-root": {
            height: 32,
            boxSizing: "border-box",
          },
        }}
      >
        <Button
          variant="contained"
          color="primary"
          size="small"
          startIcon={<SaveIcon />}
          onClick={() => save()}
          disabled={uploadCount > 0}
        >
          {uploadCount > 0 ? "Uploading..." : "Save"}
        </Button>
        <Button
          variant="outlined"
          color="inherit"
          size="small"
          startIcon={<VisibilityOutlinedIcon />}
          onClick={close}
        >
          View only
        </Button>
        <Button
          variant="outlined"
          color="primary"
          size="small"
          data-testid="refresh-page-button"
          startIcon={
            isRefreshing ? <CircularProgress size={14} color="inherit" /> : <RefreshIcon />
          }
          onClick={refreshPage}
          disabled={!hasSavedPageId || isRefreshing}
          title={
            hasSavedPageId
              ? "Odśwież notatkę z serwera"
              : "Najpierw zapisz notatkę, aby móc ją odświeżyć"
          }
        >
          Refresh
        </Button>
        <Button
          variant="outlined"
          color="error"
          size="small"
          startIcon={<DeleteOutlineIcon />}
          onClick={deletePage}
        >
          Delete
        </Button>
        <Button
          variant={Boolean(localPageObject?.pinned) ? "contained" : "outlined"}
          color={Boolean(localPageObject?.pinned) ? "secondary" : "inherit"}
          size="small"
          startIcon={<PushPinIcon />}
          onClick={togglePinned}
        >
          Pinned
        </Button>
        <Button
          variant="outlined"
          color="primary"
          size="small"
          startIcon={<ShareIcon />}
          onClick={copyPublicLink}
        >
          Public Link
        </Button>
        {!isStandaloneWindow && (
          <>
            <PageAnchor page={page} removePageFromList={removePageFromList} size="small" />
            <Button
              variant="outlined"
              color="primary"
              size="small"
              startIcon={<OpenInNewIcon />}
              onClick={handleOpenInNewWindow}
              disabled={!hasSavedPageId}
              title={
                hasSavedPageId
                  ? "Open note in a lightweight new window"
                  : "Save the page first to open in a new window"
              }
            >
              Open in new window
            </Button>
          </>
        )}
        {journalTreeContext?.debug && (
          <>
            <Button
              variant="outlined"
              size="small"
              onClick={() => {
                setJournalPath(journalTreeContext.findPath(page.journalId));
              }}
            >
              Update Context
            </Button>
            <Button variant="outlined" size="small" onClick={checkState}>
              Check State
            </Button>
          </>
        )}
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, ml: "auto" }}>
          <input
            accept="image/*"
            multiple
            id={`upload-file-${localPageObject.pageId || localPageObject.frontendId}`}
            type="file"
            style={{ display: "none" }}
            onChange={onFileChange}
          />
          <label htmlFor={`upload-file-${localPageObject.pageId || localPageObject.frontendId}`}>
            <Button
              variant="outlined"
              component="span"
              size="small"
              disabled={uploadCount > 0}
              startIcon={<AttachFileIcon />}
            >
              {uploadCount > 0 ? "Uploading..." : "Attach Image"}
            </Button>
          </label>
        </Box>
      </Box>
    );
  };

  const getReadOnlyModeButtons = () => {
    return (
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          mt: 2,
          pt: 1.5,
          borderTop: "1px solid #f0f0f0",
          flexWrap: "wrap",
          "& .MuiButton-root": {
            height: 32,
            boxSizing: "border-box",
          },
        }}
      >
        <Button
          variant="contained"
          color="primary"
          size="small"
          startIcon={<EditIcon />}
          onClick={edit}
        >
          Edit
        </Button>
        <Button
          variant="outlined"
          color="primary"
          size="small"
          data-testid="refresh-page-button"
          startIcon={
            isRefreshing ? <CircularProgress size={14} color="inherit" /> : <RefreshIcon />
          }
          onClick={refreshPage}
          disabled={!hasSavedPageId || isRefreshing}
          title={
            hasSavedPageId
              ? "Odśwież notatkę z serwera"
              : "Najpierw zapisz notatkę, aby móc ją odświeżyć"
          }
        >
          Refresh
        </Button>
        <Button
          variant="outlined"
          color="primary"
          size="small"
          startIcon={<ShareIcon />}
          onClick={copyPublicLink}
        >
          Public Link
        </Button>
        {!isStandaloneWindow && (
          <>
            <PageAnchor page={page} removePageFromList={removePageFromList} size="small" />
            <Button
              variant="outlined"
              color="primary"
              size="small"
              startIcon={<OpenInNewIcon />}
              onClick={handleOpenInNewWindow}
              disabled={!hasSavedPageId}
              title={
                hasSavedPageId
                  ? "Open note in a lightweight new window"
                  : "Save the page first to open in a new window"
              }
            >
              Open in new window
            </Button>
          </>
        )}
      </Box>
    );
  };
  // const getComponent = () => {
  // 	//console.log("working event");
  // 	//console.log(page);
  // 	if (localPageObject != null) {
  // 		if (localPageObject.mode == null || localPageObject.mode === 'readonly') {
  // 			return (
  // 				<fieldset key={localPageObject.pageId} ref={drag}>
  // 					<p>mode: {localPageObject.mode}  <span>{isDragging && '😱'}</span></p>
  // 					<p>PageId: {localPageObject.pageId}</p>
  // 					<legend>[{localPageObject.pageId}] {dtFormated} ({dtDescription}) - {localPageObject.subject} Treeid:{localPageObject.journalId}</legend>
  // 					<SlateEditor pageId={localPageObject.pageId} pageContentObject={localPageObject.contentObject} readOnly={true} pageContentObjectChanged={pageContentObjectChanged}></SlateEditor>

  // 					{getReadOnlyModeButtons()}
  // 				</fieldset>
  // 			)
  // 		}
  // 		else {

  // 			return (<fieldset>
  // 				<p>Title: {localPageObject.subject}</p>
  // 				<p>PageId: {localPageObject.pageId}</p>
  // 				<hr></hr>
  // 				<SlateEditor pageId={localPageObject.pageId} pageContentObject={localPageObject.contentObject} readOnly={false} pageContentObjectChanged={pageContentObjectChanged}></SlateEditor>
  // 				{getEditModeButtons()}
  // 			</fieldset>)
  // 		}
  // 	}
  // }

  const readonly = () => localPageObject.mode === "readonly";

  const contentChanged = (contentObject) => {
    contentObjectRef.current = contentObject;
    localPageObjectRef.current = {
      ...localPageObjectRef.current,
      contentObject,
    };
    if (journalTreeContext?.debug) {
      setLocalPageObject((prev) => ({ ...prev, contentObject }));
    }
    if (localPageObjectRef.current?.mode === "edit") {
      const nextSignature = computeNoteSignature(
        contentObject,
        localPageObjectRef.current?.pinned
      );
      if (nextSignature !== lastSavedSignatureRef.current) {
        scheduleAutosave();
      }
    }
  };
  const contentChangedRef = useRef(contentChanged);
  contentChangedRef.current = contentChanged;

  const stablePlateOnChange = useCallback((contentObject) => {
    if (contentChangedRef.current) {
      contentChangedRef.current(contentObject);
    }
  }, []);

  const stableOnEditorReady = useCallback((ed) => {
    plateEditorRef.current = ed;
  }, []);

  const isReadOnlyMode = localPageObject?.mode === "readonly";
  const plateKey = `${localPageObject?.frontendId || localPageObject?.pageId}-${localPageObject?.mode}-${isReadOnlyMode ? readonlyVersion : `edit-${editVersion}`}`;
  const plateId = `plate-${localPageObject?.frontendId || localPageObject?.pageId}${isReadOnlyMode ? `-ro-${readonlyVersion}` : `-edit-${editVersion}`}`;
  const plateInitialValueRef = useRef({ key: null, value: null });
  if (plateInitialValueRef.current.key !== plateKey) {
    plateInitialValueRef.current = {
      key: plateKey,
      value:
        contentObjectRef.current ||
        localPageObject?.contentObject || [{ type: "p", children: [{ text: "" }] }],
    };
  }

  const togglePinned = () => {
    const newPinned = !Boolean(localPageObjectRef.current?.pinned ?? localPageObject?.pinned);
    const latestContentObject = contentObjectRef.current || localPageObject.contentObject;
    const nextPage = {
      ...(localPageObjectRef.current || localPageObject),
      contentObject: latestContentObject,
      pinned: newPinned,
    };
    localPageObjectRef.current = nextPage;
    setLocalPageObject(nextPage);
    if (!(uploadCountRef.current > 0) && saveRef.current) {
      saveRef.current(latestContentObject, nextPage, { silent: true }).catch(() => {});
    } else {
      scheduleAutosave();
    }
  };

  const getComponent2 = () => {
    if (localPageObject != null && localPageObject.Deleted !== true) {
      return (
        <div
          ref={cardRef}
          id={localPageObject.pageId != null ? `journal-page-${localPageObject.pageId}` : undefined}
          key={localPageObject.frontendId || localPageObject.pageId}
          className={`journal-note-card report-plate-editor ${
            isHighlighted ? "journal-note-card--highlighted" : ""
          } ${isStandaloneWindow ? "journal-note-card--standalone" : ""}`}
        >
          <Box
            sx={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              mb: 1,
              pb: 0.75,
              borderBottom: "1px solid #f0f0f0",
              flexWrap: "wrap",
              gap: 0.75,
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, flexWrap: "wrap" }}>
              {journalPath && (
                <Chip
                  label={journalPath}
                  size="small"
                  color="primary"
                  variant="outlined"
                  sx={{ height: 22, fontSize: "0.75rem" }}
                />
              )}
              {Boolean(localPageObject?.pinned) && (
                <Chip
                  icon={<PushPinIcon style={{ fontSize: "0.85rem" }} />}
                  label="Pinned"
                  size="small"
                  color="secondary"
                  variant="outlined"
                  sx={{ height: 22, fontSize: "0.75rem" }}
                />
              )}
              {Boolean(localPageObject?.isOfflinePending) && (
                <Chip
                  label="Pending Sync"
                  size="small"
                  color="warning"
                  variant="outlined"
                  sx={{ height: 22, fontSize: "0.75rem", fontWeight: 600 }}
                />
              )}
              {isHighlighted && highlightQuery && String(highlightQuery).trim() && (
                <Chip
                  label={`Trafienia: „${highlightQuery}”`}
                  size="small"
                  onDelete={typeof onClearHighlight === "function" ? onClearHighlight : undefined}
                  sx={{
                    height: 22,
                    fontSize: "0.74rem",
                    backgroundColor: "#fff8c5",
                    border: "1px solid #f0d040",
                    color: "#4a3b00",
                    fontWeight: 600,
                  }}
                />
              )}
              {localPageObject?.subject && localPageObject.subject !== "Page" && (
                <Typography variant="body2" sx={{ fontWeight: 600, color: "#555", fontSize: "0.85rem", lineHeight: 1.2 }}>
                  {localPageObject.subject}
                </Typography>
              )}
              {journalTreeContext?.debug && (
                <Chip
                  label={`ID: ${localPageObject?.pageId || "new"} | Tree: ${localPageObject?.journalId}`}
                  size="small"
                  variant="outlined"
                  sx={{ height: 22, fontSize: "0.75rem" }}
                />
              )}
            </Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, flexWrap: "wrap" }}>
              {isStandaloneWindow && linkCopiedFeedback && (
                <Chip
                  icon={<CheckCircleOutlineIcon style={{ fontSize: "0.85rem" }} />}
                  label="Link copied"
                  size="small"
                  color="success"
                  variant="outlined"
                  sx={{ height: 22, fontSize: "0.72rem", fontWeight: 600 }}
                />
              )}
              {effectiveDate && (
                <Tooltip title={dtDescription}>
                  <Typography variant="caption" sx={{ color: "#888", fontSize: "0.75rem", lineHeight: 1 }}>
                    {dtFormated}
                  </Typography>
                </Tooltip>
              )}
              <SaveStatusBadge statusStore={saveStatusStore} />
            </Box>
          </Box>
          <MemoizedPlateEditor
            key={plateKey}
            plateId={plateId}
            initialValue={plateInitialValueRef.current.value}
            onChange={stablePlateOnChange}
            readOnly={isReadOnlyMode}
            editableProps={editableProps}
            onEditorReady={stableOnEditorReady}
          />
          <GetTaskPopovers
            editorRef={plateEditorRef}
            page={localPageObject}
            isReadOnly={readonly()}
            ensurePageSaved={ensurePageSavedForGetTask}
            persistCurrentAst={persistCurrentAstForGetTask}
            getPageTitle={getPageTitleForGetTask}
          />
          {readonly() ? getReadOnlyModeButtons() : getEditModeButtons()}

          {journalTreeContext?.debug && (
            <Accordion sx={{ mt: 2, boxShadow: "none", border: "1px solid #e0e0e0" }}>
              <AccordionSummary expandIcon={<ExpandMoreIcon />} aria-controls="panel1a-content" id="panel1a-header">
                <Typography variant="body2" sx={{ color: "#666" }}>Debug Info</Typography>
              </AccordionSummary>
              <AccordionDetails>
                <SlateEditor
                  pageId={localPageObject.pageId}
                  pageContentObject={localPageObject.contentObject}
                  readOnly={readonly()}
                  pageContentObjectChanged={pageContentObjectChanged}
                ></SlateEditor>
                <pre style={{ fontSize: "11px", overflowX: "auto", background: "#f5f5f5", padding: "8px", borderRadius: 4 }}>
                  {JSON.stringify(localPageObject.contentObject, null, 2)}
                </pre>
              </AccordionDetails>
            </Accordion>
          )}
        </div>
      );
    }
  };

  return <div>{getComponent2()}</div>;
}

export default Page;
