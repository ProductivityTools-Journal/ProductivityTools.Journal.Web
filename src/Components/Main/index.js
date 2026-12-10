import React, { useState, useContext, useEffect, useRef, useCallback } from "react";
import Tree from "Components/Tree";
import PageList from "Components/PageList";
import DragAutoScroll from "./DragAutoScroll";
import { DndProvider } from "react-dnd";
import { HTML5Backend } from "react-dnd-html5-backend";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import IconButton from "@mui/material/IconButton";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import Tooltip from "@mui/material/Tooltip";
import MenuIcon from "@mui/icons-material/Menu";
import MenuOpenIcon from "@mui/icons-material/MenuOpen";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import CheckIcon from "@mui/icons-material/Check";
import Typography from "@mui/material/Typography";
import { useAuthState } from "react-firebase-hooks/auth";
import * as apiService from "services/apiService";
import * as Common from "../Common.js";
import statusService from "services/statusService";
import { getMcpServerUrl } from "config/apiEnvironments";
import { auth } from "../../Session/firebase";
import { useAuth } from "../../Session/AuthContext";
import { JournalTreeContextProvider, JournalTreeContext } from "../JournalContext";

function findNodeInTree(node, targetId) {
  if (!node || targetId == null) return null;
  const targetNum = Number(targetId);
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findNodeInTree(item, targetNum);
      if (found) return found;
    }
    return null;
  }
  if (Number(node.id) === targetNum) {
    return node;
  }
  if (Array.isArray(node.nodes)) {
    for (const child of node.nodes) {
      const found = findNodeInTree(child, targetNum);
      if (found) return found;
    }
  }
  return null;
}

function MainContent({ debug, setDebug }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user: contextUser } = useAuth();
  const [firebaseUser, authLoading] = useAuthState(auth);

  const [editedMeeting, setEditedMeeting] = useState(undefined);
  const [selectedTreeNode, setSelectedTreeNode] = useState(null);
  const [newPageTrigger, setNewPageTrigger] = useState(null);
  const [deepLinkFallbackPage, setDeepLinkFallbackPage] = useState(null);
  const [highlightedPageId, setHighlightedPageId] = useState(() => {
    const pid = searchParams.get("pageId");
    return pid != null ? Number(pid) : null;
  });
  const [highlightQuery, setHighlightQuery] = useState(() => searchParams.get("q") || "");
  const [isMigrating, setIsMigrating] = useState(false);
  const [mcpCopied, setMcpCopied] = useState(false);
  const [showTree, setShowTree] = useState(() => {
    return typeof window !== "undefined" ? window.innerWidth > 768 : true;
  });
  const handledUrlKeyRef = useRef(null);
  const mcpServerUrl = getMcpServerUrl();

  const handleCopyMcpUrl = async () => {
    try {
      await Common.copyTextToClipboard(mcpServerUrl);
      setMcpCopied(true);
      statusService.success("MCP server URL copied to clipboard!");
      setTimeout(() => setMcpCopied(false), 1800);
    } catch (err) {
      console.error("Failed to copy MCP URL:", err);
    }
  };

  const journalTreeContext = useContext(JournalTreeContext);
  const inboxNodes = Common.getInboxNodes(journalTreeContext?.journalTree);

  const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
  const hasSession = Boolean(
    firebaseUser ||
      contextUser ||
      (typeof localStorage !== "undefined" && localStorage.getItem("token"))
  );

  useEffect(() => {
    if (authLoading || isOffline) {
      return;
    }
    if (!hasSession) {
      const returnUrl = `${location.pathname}${location.search}`;
      navigate(`/Login?returnUrl=${encodeURIComponent(returnUrl)}`, { replace: true });
    }
  }, [authLoading, hasSession, isOffline, location.pathname, location.search, navigate]);

  useEffect(() => {
    const treeIdParam = searchParams.get("treeId");
    const pageIdParam = searchParams.get("pageId");
    const newNoteParam = searchParams.get("newNote");
    const queryParam = searchParams.get("q") || "";

    if ((!treeIdParam && !pageIdParam) || !journalTreeContext?.journalTree) {
      return;
    }

    const urlKey = `${treeIdParam || ""}|${pageIdParam || ""}|${newNoteParam || ""}|${queryParam}`;
    if (handledUrlKeyRef.current === urlKey) {
      return;
    }

    const targetNode = treeIdParam
      ? findNodeInTree(journalTreeContext.journalTree, treeIdParam)
      : null;

    if (targetNode) {
      handledUrlKeyRef.current = urlKey;
      setDeepLinkFallbackPage(null);
      setSelectedTreeNode(targetNode);
      setHighlightedPageId(pageIdParam != null ? Number(pageIdParam) : null);
      setHighlightQuery(queryParam);

      if (newNoteParam === "1") {
        setNewPageTrigger({ treeNodeId: targetNode.id, timestamp: Date.now() });
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete("newNote");
        setSearchParams(nextParams, { replace: true });
      }
      return;
    }

    // Fallback when treeId is absent, archived, or stale: fetch exact page by pageId
    if (pageIdParam != null) {
      let cancelled = false;
      handledUrlKeyRef.current = urlKey;
      const numericPageId = Number(pageIdParam);
      setHighlightedPageId(numericPageId);
      setHighlightQuery(queryParam);

      apiService
        .fetchMeeting(numericPageId)
        .then((fetchedPage) => {
          if (cancelled || !fetchedPage || fetchedPage.pageId == null) return;
          setDeepLinkFallbackPage(fetchedPage);
          const actualNode =
            fetchedPage.journalId != null
              ? findNodeInTree(journalTreeContext.journalTree, fetchedPage.journalId)
              : null;
          if (actualNode) {
            setSelectedTreeNode(actualNode);
          } else if (fetchedPage.journalId != null) {
            setSelectedTreeNode({
              id: Number(fetchedPage.journalId),
              name: fetchedPage.path || `Folder #${fetchedPage.journalId}`,
              archived: true,
            });
          }
        })
        .catch((err) => {
          console.error("Failed to fetch deep-linked note:", err);
        });

      return () => {
        cancelled = true;
      };
    }
  }, [journalTreeContext?.journalTree, searchParams, setSearchParams]);

  const handleResolvedDeepLinkPage = useCallback(
    (fetchedPage) => {
      if (!fetchedPage || fetchedPage.pageId == null) return;
      setDeepLinkFallbackPage(fetchedPage);
      if (
        fetchedPage.journalId != null &&
        journalTreeContext?.journalTree &&
        Number(fetchedPage.journalId) !== Number(selectedTreeNode?.id)
      ) {
        const actualNode = findNodeInTree(
          journalTreeContext.journalTree,
          fetchedPage.journalId
        );
        if (actualNode) {
          setSelectedTreeNode(actualNode);
        }
      }
    },
    [journalTreeContext?.journalTree, selectedTreeNode?.id]
  );

  function newMeeting() {
    setEditedMeeting(null);
  }

  const handleTreeNodeSelect = (node) => {
    setSelectedTreeNode(node);
    setNewPageTrigger(null);
    setHighlightedPageId(null);
    setHighlightQuery("");
    setDeepLinkFallbackPage(null);
    if (searchParams.toString()) {
      handledUrlKeyRef.current = null;
      setSearchParams({}, { replace: true });
    }
  };

  const handleInboxClick = (node) => {
    setSelectedTreeNode(node);
    setHighlightedPageId(null);
    setHighlightQuery("");
    setDeepLinkFallbackPage(null);
    setNewPageTrigger({ treeNodeId: node.id, timestamp: Date.now() });
    if (searchParams.toString()) {
      handledUrlKeyRef.current = null;
      setSearchParams({}, { replace: true });
    }
  };

  const handleSelectSearchResult = useCallback(
    (resultItem, query) => {
      if (!resultItem || resultItem.pageId == null) return;
      const numericPageId = Number(resultItem.pageId);
      const cleanQuery = (query || "").trim();
      setNewPageTrigger(null);
      setDeepLinkFallbackPage(null);
      setHighlightedPageId(numericPageId);
      setHighlightQuery(cleanQuery);

      const targetNode =
        resultItem.journalId != null
          ? findNodeInTree(journalTreeContext?.journalTree, resultItem.journalId)
          : null;

      if (targetNode) {
        setSelectedTreeNode(targetNode);
      } else if (resultItem.journalId != null) {
        setSelectedTreeNode({
          id: Number(resultItem.journalId),
          name: resultItem.path || `Folder #${resultItem.journalId}`,
          archived: true,
        });
      }

      const nextParams = new URLSearchParams();
      if (resultItem.journalId != null) {
        nextParams.set("treeId", String(resultItem.journalId));
      }
      nextParams.set("pageId", String(numericPageId));
      if (cleanQuery) {
        nextParams.set("q", cleanQuery);
      }
      handledUrlKeyRef.current = `${resultItem.journalId != null ? String(resultItem.journalId) : ""}|${numericPageId}||${cleanQuery}`;
      setSearchParams(nextParams, { replace: true });
    },
    [journalTreeContext?.journalTree, setSearchParams]
  );

  const handleClearHighlight = useCallback(() => {
    setHighlightQuery("");
    if (searchParams.has("q")) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("q");
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const migratePlainText = async () => {
    setIsMigrating(true);
    try {
      const pages = await apiService.getPagesWithoutPlainText();
      if (!pages || pages.length === 0) {
        statusService.info("No pages without PlainText found!");
        setIsMigrating(false);
        return;
      }
      statusService.info(`Found ${pages.length} pages to migrate. Starting conversion...`);
      let successCount = 0;
      for (const page of pages) {
        try {
          let contentObj = null;
          if (page.content) {
            try {
              contentObj = JSON.parse(page.content);
            } catch (e) {
              contentObj = Common.getObjectSlateStructureFromRawDetails(page.subject || "Title", page.content);
            }
          }
          const plainText = Common.getPlainTextFromSlateStructure(contentObj);
          const updatedPage = {
            ...page,
            plainText: plainText,
          };
          await apiService.updateJournal(updatedPage);
          successCount++;
        } catch (err) {
          console.error("Error migrating page", page.pageId, err);
        }
      }
      statusService.success(`Successfully migrated ${successCount}/${pages.length} pages!`);
    } catch (err) {
      console.error("Migration failed", err);
      statusService.error("Migration failed!");
    } finally {
      setIsMigrating(false);
    }
  };

  if (authLoading && !isOffline) {
    return (
      <Box
        sx={{
          minHeight: "60vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 1.5,
        }}
      >
        <CircularProgress size={28} />
        <Typography variant="body2" color="text.secondary">
          Ładowanie sesji...
        </Typography>
      </Box>
    );
  }

  if (!hasSession && !isOffline) {
    return null;
  }

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#f4f6f8", paddingBottom: "40px" }}>
      <div
        style={{
          position: "sticky",
          top: 0,
          zIndex: 100,
          background: "#ffffff",
          borderBottom: "1px solid #e0e0e0",
          padding: "10px 24px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "12px",
          boxShadow: "0 2px 4px rgba(0, 0, 0, 0.04)",
          marginBottom: "20px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
          <IconButton
            color="primary"
            aria-label="toggle navigation tree"
            onClick={() => setShowTree((prev) => !prev)}
            title={showTree ? "Hide Tree" : "Show Tree"}
            size="small"
          >
            {showTree ? <MenuOpenIcon /> : <MenuIcon />}
          </IconButton>
          <Link
            to="/"
            title="Powrót na stronę główną"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "10px",
              textDecoration: "none",
              color: "#1976d2",
              fontWeight: 700,
              fontSize: "1.15rem",
              letterSpacing: "-0.4px",
            }}
          >
            <span
              style={{
                width: "28px",
                height: "28px",
                borderRadius: "6px",
                backgroundColor: "#1976d2",
                color: "#ffffff",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "0.9rem",
                fontWeight: 700,
              }}
            >
              J
            </span>
            <span>Journal</span>
          </Link>
          {inboxNodes &&
            inboxNodes.map((inboxNode) => (
              <Button
                key={inboxNode.id}
                variant="outlined"
                color="primary"
                size="small"
                onClick={() => handleInboxClick(inboxNode)}
              >
                {inboxNode.inboxName || inboxNode.InboxName}
              </Button>
            ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
          {debug && (
            <Button
              variant="outlined"
              color="secondary"
              size="small"
              onClick={migratePlainText}
              disabled={isMigrating}
            >
              {isMigrating ? "Migrating..." : "Migrate PlainText"}
            </Button>
          )}
          {editedMeeting && (
            <Typography variant="body2" sx={{ color: "#666" }}>
              Edited: {editedMeeting}
            </Typography>
          )}
          {debug && (
            <Tooltip title="Kliknij, aby skopiować adres serwera MCP">
              <Box
                component="button"
                type="button"
                data-testid="mcp-server-url"
                onClick={handleCopyMcpUrl}
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                  px: "8px",
                  py: "3px",
                  fontSize: "0.78rem",
                  fontFamily: "monospace",
                  color: "#1e40af",
                  backgroundColor: "#eff6ff",
                  border: "1px solid #bfdbfe",
                  borderRadius: "6px",
                  cursor: "pointer",
                  "&:hover": {
                    backgroundColor: "#dbeafe",
                  },
                }}
              >
                <span>MCP: {mcpServerUrl}</span>
                {mcpCopied ? (
                  <CheckIcon sx={{ fontSize: 14, color: "#2e7d32" }} />
                ) : (
                  <ContentCopyIcon sx={{ fontSize: 13, color: "#1d4ed8" }} />
                )}
              </Box>
            </Tooltip>
          )}
          <FormControlLabel
            control={
              <Checkbox
                checked={debug}
                onChange={(e) => setDebug(e.target.checked)}
                size="small"
                color="primary"
              />
            }
            label={<Typography variant="body2" sx={{ color: "#666" }}>Debug</Typography>}
            style={{ margin: 0, userSelect: "none" }}
          />
        </div>
      </div>
      <DndProvider backend={HTML5Backend}>
        <DragAutoScroll />
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            flexWrap: "wrap",
            gap: "24px",
            padding: "0 24px",
            alignItems: "flex-start",
            maxWidth: "1600px",
            margin: "0 auto",
            boxSizing: "border-box",
          }}
        >
          <div
            className="journal-tree-sidebar"
            style={{
              display: showTree ? "block" : "none",
            }}
          >
            <Tree
              setSelectedTreeNode={handleTreeNodeSelect}
              selectedTreeNode={selectedTreeNode}
              createNewMeeting={newMeeting}
            />
          </div>
          <div style={{ flex: 1, minWidth: "320px", maxWidth: "100%" }}>
            <PageList
              selectedTreeNode={selectedTreeNode}
              newPageTrigger={newPageTrigger}
              highlightedPageId={highlightedPageId}
              highlightQuery={highlightQuery}
              deepLinkFallbackPage={deepLinkFallbackPage}
              onResolvedDeepLinkPage={handleResolvedDeepLinkPage}
              onSelectSearchResult={handleSelectSearchResult}
              onClearHighlight={handleClearHighlight}
            />
          </div>
        </div>
      </DndProvider>
    </div>
  );
}

export default function Main({ debug: debugProp, setDebug: setDebugProp } = {}) {
  const [internalDebug, setInternalDebug] = useState(false);
  const debug = debugProp !== undefined ? debugProp : internalDebug;
  const setDebug = setDebugProp !== undefined ? setDebugProp : setInternalDebug;

  return (
    <JournalTreeContextProvider debug={debug} setDebug={setDebug}>
      <MainContent debug={debug} setDebug={setDebug} />
    </JournalTreeContextProvider>
  );
}
