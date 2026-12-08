import React, { useState, useEffect, useContext, useCallback } from "react";
import { useParams, useSearchParams, useNavigate, useLocation } from "react-router-dom";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Typography from "@mui/material/Typography";
import { useAuthState } from "react-firebase-hooks/auth";
import { v4 as uuid } from "uuid";
import * as apiService from "services/apiService";
import * as Common from "../Common.js";
import Page from "Components/Page";
import { subscribeNoteUpdates } from "utils/noteWindowUtils";
import { auth } from "../../Session/firebase";
import { useAuth } from "../../Session/AuthContext";
import { JournalTreeContextProvider, JournalTreeContext } from "../JournalContext";

function extractNoteWindowTitle(page) {
  if (!page) return "Journal";
  if (page.contentType === "Slate" && page.content) {
    try {
      const parsed = JSON.parse(page.content);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const firstLine = Common.getPlainTextFromSlateStructure([parsed[0]]).trim();
        if (firstLine && firstLine !== "Page" && firstLine !== "Title") {
          return firstLine;
        }
      }
    } catch {
      // Fall back to subject
    }
  }
  if (page.subject && page.subject !== "Page") {
    return page.subject;
  }
  return page.pageId != null ? `Note #${page.pageId}` : "Journal";
}

function NoteWindowContent() {
  const { pageId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();

  const { user: contextUser } = useAuth();
  const [firebaseUser, authLoading] = useAuthState(auth);
  const { setJournalTree } = useContext(JournalTreeContext);

  const hasSession = Boolean(contextUser || firebaseUser);
  const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
  const initialMode = searchParams.get("mode") === "edit" ? "edit" : "readonly";

  const [page, setPage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [deleted, setDeleted] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!authLoading && !hasSession && !isOffline) {
      const returnUrl = `${location.pathname}${location.search}`;
      navigate(`/Login?returnUrl=${encodeURIComponent(returnUrl)}`, { replace: true });
    }
  }, [authLoading, hasSession, isOffline, location.pathname, location.search, navigate]);

  // Softly load tree in the background for breadcrumb path & GetTask inbox resolution
  useEffect(() => {
    if (!hasSession && !isOffline) {
      return;
    }
    let cancelled = false;
    apiService
      .getTree(false)
      .then((tree) => {
        if (!cancelled && tree) {
          setJournalTree(tree);
        }
      })
      .catch(() => {
        // Non-fatal: standalone note works even if tree cannot be fetched
      });
    return () => {
      cancelled = true;
    };
  }, [hasSession, isOffline, setJournalTree]);

  useEffect(() => {
    if (!hasSession && !isOffline) {
      return;
    }
    const numericId = Number(pageId);
    if (!pageId || Number.isNaN(numericId)) {
      setError("Nieprawidłowy identyfikator notatki.");
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setDeleted(false);

    apiService
      .fetchMeeting(numericId)
      .then((fetched) => {
        if (cancelled) return;
        if (!fetched || fetched.pageId == null) {
          setError("Nie znaleziono notatki.");
          setPage(null);
        } else {
          setPage({
            ...fetched,
            frontendId: fetched.frontendId || uuid(),
            mode: initialMode,
          });
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err?.apiMessage || err?.message || "Nie udało się załadować notatki.");
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId, hasSession, isOffline, reloadTick]);

  useEffect(() => {
    const title = extractNoteWindowTitle(page);
    document.title = title === "Journal" ? "Journal" : `${title} — Journal`;
  }, [page]);

  // Also refresh this standalone window if the note is saved/deleted in the main window
  useEffect(() => {
    const numericId = Number(pageId);
    if (!pageId || Number.isNaN(numericId)) {
      return undefined;
    }
    return subscribeNoteUpdates((msg) => {
      if (msg.type === "PAGE_DELETED" && Number(msg.pageId) === numericId) {
        setDeleted(true);
        setPage(null);
      } else if (msg.type === "PAGE_UPDATED" && Number(msg.page?.pageId) === numericId) {
        setPage((prev) =>
          prev
            ? {
                ...prev,
                ...msg.page,
                syncVersion: (prev.syncVersion || 0) + 1,
              }
            : prev
        );
      }
    });
  }, [pageId]);

  const handlePageUpdated = useCallback((updatedPage) => {
    if (!updatedPage) return;
    if (updatedPage.Deleted) {
      setDeleted(true);
      setPage(null);
      return;
    }
    setPage((prev) => ({ ...(prev || {}), ...updatedPage }));
  }, []);

  const handleModeChange = useCallback(
    (nextMode) => {
      const nextParams = new URLSearchParams(searchParams);
      if (nextMode === "edit") {
        nextParams.set("mode", "edit");
      } else {
        nextParams.delete("mode");
      }
      setSearchParams(nextParams, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  if ((authLoading && !isOffline) || loading) {
    return (
      <Box
        className="journal-standalone-window"
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 1.5,
        }}
      >
        <CircularProgress size={26} />
        <Typography variant="body2" color="text.secondary">
          Ładowanie notatki...
        </Typography>
      </Box>
    );
  }

  if (!hasSession && !isOffline) {
    return null;
  }

  if (deleted) {
    return (
      <Box
        className="journal-standalone-window"
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 1.5,
        }}
      >
        <Typography variant="body1" color="text.secondary">
          Notatka została usunięta.
        </Typography>
        <Button variant="outlined" size="small" onClick={() => window.close()}>
          Zamknij okno
        </Button>
      </Box>
    );
  }

  if (error || !page) {
    return (
      <Box
        className="journal-standalone-window"
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 1.5,
        }}
      >
        <Typography variant="body1" color="error">
          {error || "Nie znaleziono notatki."}
        </Typography>
        <Box sx={{ display: "flex", gap: 1 }}>
          <Button
            variant="outlined"
            size="small"
            onClick={() => setReloadTick((t) => t + 1)}
          >
            Spróbuj ponownie
          </Button>
          <Button variant="text" size="small" onClick={() => window.close()}>
            Zamknij
          </Button>
        </Box>
      </Box>
    );
  }

  return (
    <div className="journal-standalone-window">
      <Page
        page={page}
        updatePageInList={handlePageUpdated}
        isStandaloneWindow={true}
        onModeChange={handleModeChange}
      />
    </div>
  );
}

export default function NoteWindow() {
  return (
    <JournalTreeContextProvider debug={false} setDebug={() => {}}>
      <NoteWindowContent />
    </JournalTreeContextProvider>
  );
}
