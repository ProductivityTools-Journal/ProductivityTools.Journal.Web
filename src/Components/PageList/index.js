import React, { useEffect, useState, useContext, useRef, useMemo, useCallback } from "react";
import Page from "Components/Page";
import { subscribeNoteUpdates } from "utils/noteWindowUtils";
import HighlightedText from "Components/HighlightedText";
import * as apiService from "services/apiService";
import offlineService from "services/offlineService";
import Button from "@mui/material/Button";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Chip from "@mui/material/Chip";
import TextField from "@mui/material/TextField";
import InputAdornment from "@mui/material/InputAdornment";
import IconButton from "@mui/material/IconButton";
import CircularProgress from "@mui/material/CircularProgress";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import FormControlLabel from "@mui/material/FormControlLabel";
import Checkbox from "@mui/material/Checkbox";
import Tooltip from "@mui/material/Tooltip";
import AddIcon from "@mui/icons-material/Add";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ClearIcon from "@mui/icons-material/Clear";
import CloudSyncOutlinedIcon from "@mui/icons-material/CloudSyncOutlined";
import FolderOutlinedIcon from "@mui/icons-material/FolderOutlined";
import PushPinIcon from "@mui/icons-material/PushPin";
import RefreshIcon from "@mui/icons-material/Refresh";
import SearchIcon from "@mui/icons-material/Search";
import moment from "moment";
import { v4 as uuid } from "uuid";
import * as Common from "../Common.js";
import { JournalTreeContext } from "Components/JournalContext/index.js";

const SEARCH_PAGE_SIZE = 30;

function formatMatchesLabel(count) {
  const n = Number(count) || 1;
  if (n === 1) return "1 trafienie";
  if (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)) {
    return `${n} trafienia`;
  }
  return `${n} trafień`;
}

export default function PageList({
  selectedTreeNode,
  newPageTrigger,
  highlightedPageId,
  highlightQuery,
  deepLinkFallbackPage,
  onResolvedDeepLinkPage,
  onSelectSearchResult,
  onClearHighlight,
}) {
  const [pages, setPages] = useState([]);
  const [pagesLoading, setPagesLoading] = useState(false);
  const [pagesError, setPagesError] = useState(null);
  const [visibleLimit, setVisibleLimit] = useState(50);
  const [refreshTick, setRefreshTick] = useState(0);

  // Full-text search state
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [searchScope, setSearchScope] = useState("folder"); // "folder" | "all"
  const [includeArchived, setIncludeArchived] = useState(false);
  const [isSearchViewOpen, setIsSearchViewOpen] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [searchTotalCount, setSearchTotalCount] = useState(0);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchLoadingMore, setSearchLoadingMore] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [searchIsOffline, setSearchIsOffline] = useState(false);
  const [lastSearchSession, setLastSearchSession] = useState(null);

  const journalTreeContext = useContext(JournalTreeContext);
  const handledTriggerRef = useRef(null);
  const scrolledPageRef = useRef(null);
  const fallbackFetchedIdRef = useRef(null);
  const searchInputRef = useRef(null);
  const searchAbortRef = useRef(null);

  const effectiveScope = selectedTreeNode?.id != null ? searchScope : "all";
  const effectiveJournalId = effectiveScope === "folder" ? selectedTreeNode?.id ?? null : null;

  useEffect(() => {
    setVisibleLimit(50);
  }, [selectedTreeNode?.id]);

  useEffect(() => {
    const unsub = offlineService.onDataRefreshed(() => {
      setRefreshTick((t) => t + 1);
    });
    return unsub;
  }, []);

  // Sync edits/deletions performed in a popped-out note window back into the list
  useEffect(() => {
    return subscribeNoteUpdates((msg) => {
      if (msg.type === "PAGE_DELETED" && msg.pageId != null) {
        setPages((prev) =>
          prev.filter((p) => p.pageId == null || Number(p.pageId) !== Number(msg.pageId))
        );
      } else if (msg.type === "PAGE_UPDATED" && msg.page?.pageId != null) {
        setPages((prev) =>
          prev.map((p) => {
            if (p.pageId != null && Number(p.pageId) === Number(msg.page.pageId)) {
              return {
                ...p,
                ...msg.page,
                syncVersion: (p.syncVersion || 0) + 1,
              };
            }
            return p;
          })
        );
      }
    });
  }, []);

  // Global Ctrl+K / Cmd+K shortcut to focus search
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key || "").toLowerCase() === "k") {
        e.preventDefault();
        if (searchInputRef.current) {
          searchInputRef.current.focus();
          if (typeof searchInputRef.current.select === "function") {
            searchInputRef.current.select();
          }
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Debounce search input
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (!trimmed) {
      setDebouncedQuery("");
      setIsSearchViewOpen(false);
      setSearchResults([]);
      setSearchTotalCount(0);
      setSearchHasMore(false);
      setSearchError(null);
      setSearchLoading(false);
      return;
    }

    const timer = setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Execute search when debouncedQuery / scope / archive changes while search view is open
  useEffect(() => {
    if (!isSearchViewOpen || !debouncedQuery) {
      return;
    }

    if (searchAbortRef.current) {
      searchAbortRef.current.abort();
    }
    const controller = new AbortController();
    searchAbortRef.current = controller;

    let cancelled = false;
    setSearchLoading(true);
    setSearchError(null);

    apiService
      .searchPages(debouncedQuery, {
        journalId: effectiveJournalId,
        includeArchived,
        take: SEARCH_PAGE_SIZE,
        skip: 0,
        signal: controller.signal,
      })
      .then((res) => {
        if (cancelled) return;
        const items = res?.items || [];
        setSearchResults(items);
        setSearchTotalCount(res?.totalCount ?? items.length);
        setSearchHasMore(Boolean(res?.hasMore));
        setSearchIsOffline(Boolean(res?.isOffline));
      })
      .catch((err) => {
        if (cancelled || err?.name === "CanceledError" || err?.code === "ERR_CANCELED") {
          return;
        }
        console.error("Search failed:", err);
        setSearchError("Nie udało się wyszukać notatek. Spróbuj ponownie.");
      })
      .finally(() => {
        if (!cancelled) {
          setSearchLoading(false);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isSearchViewOpen, debouncedQuery, effectiveJournalId, includeArchived, refreshTick]);

  const handleLoadMoreSearchResults = async () => {
    if (searchLoadingMore || !searchHasMore || !debouncedQuery) return;
    setSearchLoadingMore(true);
    setSearchError(null);
    try {
      const res = await apiService.searchPages(debouncedQuery, {
        journalId: effectiveJournalId,
        includeArchived,
        take: SEARCH_PAGE_SIZE,
        skip: searchResults.length,
      });
      const moreItems = res?.items || [];
      setSearchResults((prev) => {
        const seen = new Set(prev.map((x) => Number(x.pageId)));
        const merged = [...prev];
        for (const item of moreItems) {
          if (!seen.has(Number(item.pageId))) {
            seen.add(Number(item.pageId));
            merged.push(item);
          }
        }
        return merged;
      });
      setSearchTotalCount(res?.totalCount ?? searchResults.length + moreItems.length);
      setSearchHasMore(Boolean(res?.hasMore));
      setSearchIsOffline(Boolean(res?.isOffline));
    } catch (err) {
      console.error("Load more search results failed:", err);
      setSearchError("Nie udało się doczytać kolejnych wyników.");
    } finally {
      setSearchLoadingMore(false);
    }
  };

  const handleSearchInputChange = (e) => {
    const val = e.target.value;
    setSearchInput(val);
    if (val.trim()) {
      setIsSearchViewOpen(true);
    } else {
      setIsSearchViewOpen(false);
      setLastSearchSession(null);
    }
  };

  const handleClearSearch = () => {
    if (searchAbortRef.current) {
      searchAbortRef.current.abort();
    }
    setSearchInput("");
    setDebouncedQuery("");
    setIsSearchViewOpen(false);
    setSearchResults([]);
    setSearchTotalCount(0);
    setSearchHasMore(false);
    setSearchError(null);
    setLastSearchSession(null);
    if (typeof onClearHighlight === "function") {
      onClearHighlight();
    }
  };

  const handleResultCardClick = (item) => {
    setLastSearchSession({
      query: debouncedQuery,
      scope: effectiveScope,
      includeArchived,
      totalCount: searchTotalCount,
    });
    setIsSearchViewOpen(false);
    if (typeof onSelectSearchResult === "function") {
      onSelectSearchResult(item, debouncedQuery);
    }
  };

  const handleBackToSearchResults = () => {
    if (!lastSearchSession?.query) return;
    setSearchInput(lastSearchSession.query);
    setDebouncedQuery(lastSearchSession.query);
    setIsSearchViewOpen(true);
  };

  useEffect(() => {
    let isCancelled = false;

    const fetchData = async () => {
      if (highlightedPageId == null) {
        fallbackFetchedIdRef.current = null;
      }
      if (!selectedTreeNode || selectedTreeNode.id == null) {
        setPages([]);
        setPagesLoading(false);
        setPagesError(null);
        return;
      }

      setPagesLoading(true);
      setPagesError(null);

      try {
        let data = [];
        try {
          data = (await apiService.fetchPageList(selectedTreeNode.id)) || [];
        } catch (err) {
          if (!deepLinkFallbackPage) {
            throw err;
          }
          console.warn("fetchPageList failed for deep-link folder, using fallback note:", err);
        }
        if (isCancelled) return;

        let formattedData = (data || []).map((element) => ({
          ...element,
          frontendId: element.frontendId || uuid(),
        }));

        // Deep-link fallback: if highlightedPageId is missing from the 50-note list
        // (older note, moved folder, or archived), inject deepLinkFallbackPage or fetch via POST Page/Meeting
        if (highlightedPageId != null) {
          const hasTarget = formattedData.some(
            (p) => p.pageId != null && Number(p.pageId) === Number(highlightedPageId)
          );
          if (!hasTarget) {
            if (
              deepLinkFallbackPage &&
              Number(deepLinkFallbackPage.pageId) === Number(highlightedPageId)
            ) {
              formattedData = [
                {
                  ...deepLinkFallbackPage,
                  frontendId: deepLinkFallbackPage.frontendId || uuid(),
                },
                ...formattedData,
              ];
            } else if (fallbackFetchedIdRef.current !== Number(highlightedPageId)) {
              fallbackFetchedIdRef.current = Number(highlightedPageId);
              try {
                const fetched = await apiService.fetchMeeting(Number(highlightedPageId));
                if (isCancelled) return;
                if (fetched && fetched.pageId != null) {
                  formattedData = [
                    { ...fetched, frontendId: fetched.frontendId || uuid() },
                    ...formattedData,
                  ];
                  if (
                    typeof onResolvedDeepLinkPage === "function" &&
                    fetched.journalId != null &&
                    Number(fetched.journalId) !== Number(selectedTreeNode.id)
                  ) {
                    onResolvedDeepLinkPage(fetched);
                  }
                }
              } catch (err) {
                console.error("Failed to fetch fallback deep-linked page:", err);
              }
            }
          }
        }

        if (
          newPageTrigger &&
          newPageTrigger.treeNodeId === selectedTreeNode.id &&
          handledTriggerRef.current !== newPageTrigger.timestamp
        ) {
          handledTriggerRef.current = newPageTrigger.timestamp;
          const newPage = Common.getNewPage(selectedTreeNode);
          newPage.mode = "edit";
          newPage.autoCreate = true;
          setPages([newPage, ...formattedData]);
        } else {
          setPages(formattedData);
        }
      } catch (err) {
        if (!isCancelled) {
          console.error("Failed to fetch page list:", err);
          setPages([]);
          setPagesError("Nie udało się załadować notatek. Spróbuj ponownie.");
        }
      } finally {
        if (!isCancelled) {
          setPagesLoading(false);
        }
      }
    };

    fetchData();

    return () => {
      isCancelled = true;
    };
  }, [
    selectedTreeNode?.id,
    newPageTrigger?.timestamp,
    refreshTick,
    highlightedPageId,
    deepLinkFallbackPage,
    onResolvedDeepLinkPage,
  ]);

  const updatePageInList = useCallback((updatedPage) => {
    if (!updatedPage) return;
    setPages((prevPages) => {
      if (updatedPage.Deleted) {
        return prevPages.filter(
          (p) =>
            (updatedPage.pageId == null || p.pageId !== updatedPage.pageId) &&
            (updatedPage.frontendId == null || p.frontendId !== updatedPage.frontendId)
        );
      }
      return prevPages.map((p) => {
        if (
          (updatedPage.frontendId && p.frontendId === updatedPage.frontendId) ||
          (updatedPage.pageId != null && p.pageId === updatedPage.pageId)
        ) {
          return { ...p, ...updatedPage };
        }
        return p;
      });
    });
  }, []);

  const syncCurrentTreeOffline = async () => {
    if (!selectedTreeNode?.id) return;
    await apiService.syncSubtreeForOffline(selectedTreeNode.id, selectedTreeNode.name);
  };

  const handleRefreshPages = () => {
    if (pagesLoading || searchLoading) return;
    fallbackFetchedIdRef.current = null;
    setRefreshTick((t) => t + 1);
  };

  const newEvent = () => {
    setIsSearchViewOpen(false);
    let newPage = Common.getNewPage(selectedTreeNode);
    newPage.mode = "edit";
    newPage.autoCreate = true;
    setPages([newPage, ...pages]);
  };

  const checkState = () => {
    console.log(pages);
  };

  const sortedPages = useMemo(() => {
    if (!pages || pages.length === 0) return [];
    return [...pages].sort((a, b) => {
      const pinDiff = Number(b.pinned || 0) - Number(a.pinned || 0);
      if (pinDiff !== 0) return pinDiff;
      const dateA = a.date ? new Date(a.date).getTime() : Infinity;
      const dateB = b.date ? new Date(b.date).getTime() : Infinity;
      return dateB - dateA;
    });
  }, [pages]);

  useEffect(() => {
    if (isSearchViewOpen || highlightedPageId == null || sortedPages.length === 0) return;
    const targetIdx = sortedPages.findIndex(
      (p) => p.pageId != null && Number(p.pageId) === Number(highlightedPageId)
    );
    if (targetIdx === -1) return;

    if (targetIdx >= visibleLimit) {
      setVisibleLimit(targetIdx + 10);
      return;
    }

    const scrollKey = `${selectedTreeNode?.id}-${highlightedPageId}`;
    if (scrolledPageRef.current === scrollKey) return;

    const timer = setTimeout(() => {
      const el = document.getElementById(`journal-page-${highlightedPageId}`);
      if (el) {
        scrolledPageRef.current = scrollKey;
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 100);

    return () => clearTimeout(timer);
  }, [isSearchViewOpen, highlightedPageId, sortedPages, visibleLimit, selectedTreeNode?.id]);

  const showSearchResultsView = isSearchViewOpen && searchInput.trim().length > 0;

  return (
    <div style={{ color: "#3b3d3b" }}>
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          gap: 1.5,
          p: "14px 20px",
          mb: 3,
          borderRadius: "8px",
          border: "1px solid #e0e0e0",
          backgroundColor: "#ffffff",
          boxShadow: "0 1px 2px rgba(0, 0, 0, 0.04)",
        }}
      >
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 1.5,
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
            <FolderOutlinedIcon color="primary" />
            <Typography variant="h6" sx={{ fontSize: "1.1rem", fontWeight: 600, color: "#2c3e50" }}>
              {selectedTreeNode?.name || "All Notes"}
            </Typography>
            <Chip
              label={
                pagesLoading
                  ? "Ładowanie..."
                  : `${sortedPages.length} ${sortedPages.length === 1 ? "note" : "notes"}`
              }
              size="small"
              variant="outlined"
              color="default"
            />
          </Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
            {journalTreeContext?.debug && (
              <Button variant="outlined" size="small" onClick={checkState}>
                Check State
              </Button>
            )}
            {(selectedTreeNode?.id != null || showSearchResultsView) && (
              <Button
                variant="outlined"
                color="primary"
                size="small"
                data-testid="refresh-page-list-button"
                startIcon={
                  pagesLoading || searchLoading ? (
                    <CircularProgress size={14} color="inherit" />
                  ) : (
                    <RefreshIcon />
                  )
                }
                onClick={handleRefreshPages}
                disabled={pagesLoading || searchLoading}
                title="Odśwież listę notatek z serwera"
              >
                Refresh
              </Button>
            )}
            {selectedTreeNode?.id != null && (
              <Button
                variant="outlined"
                color="primary"
                size="small"
                startIcon={<CloudSyncOutlinedIcon />}
                onClick={syncCurrentTreeOffline}
                title="Download this folder and its subfolders for offline use"
              >
                Sync Folder Offline
              </Button>
            )}
            {selectedTreeNode?.id != null && (
              <Button
                variant="contained"
                color="primary"
                size="small"
                startIcon={<AddIcon />}
                onClick={newEvent}
              >
                Add New Note
              </Button>
            )}
          </Box>
        </Box>

        {/* Full-text search toolbar */}
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1.25,
            flexWrap: "wrap",
            pt: 1,
            borderTop: "1px solid #f0f0f0",
          }}
        >
          <TextField
            inputRef={searchInputRef}
            size="small"
            placeholder="Szukaj w treści notatek... (Ctrl+K)"
            value={searchInput}
            onChange={handleSearchInputChange}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                handleClearSearch();
              } else if (e.key === "Enter" && searchInput.trim()) {
                setDebouncedQuery(searchInput.trim());
                setIsSearchViewOpen(true);
              }
            }}
            sx={{ flex: 1, minWidth: 220, backgroundColor: "#fafafa" }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  {searchLoading ? (
                    <CircularProgress size={16} />
                  ) : (
                    <SearchIcon fontSize="small" color="action" />
                  )}
                </InputAdornment>
              ),
              endAdornment: searchInput ? (
                <InputAdornment position="end">
                  <IconButton
                    size="small"
                    aria-label="Wyczyść wyszukiwanie"
                    onClick={handleClearSearch}
                  >
                    <ClearIcon fontSize="small" />
                  </IconButton>
                </InputAdornment>
              ) : null,
            }}
          />

          <ToggleButtonGroup
            value={effectiveScope}
            exclusive
            size="small"
            aria-label="Zakres wyszukiwania"
            onChange={(_e, nextScope) => {
              if (nextScope) {
                setSearchScope(nextScope);
                if (searchInput.trim()) {
                  setIsSearchViewOpen(true);
                }
              }
            }}
          >
            <ToggleButton
              value="folder"
              disabled={selectedTreeNode?.id == null}
              sx={{ px: 1.25, py: 0.4, fontSize: "0.78rem" }}
            >
              Ten folder
            </ToggleButton>
            <ToggleButton value="all" sx={{ px: 1.25, py: 0.4, fontSize: "0.78rem" }}>
              Wszystkie foldery
            </ToggleButton>
          </ToggleButtonGroup>

          <FormControlLabel
            control={
              <Checkbox
                size="small"
                checked={includeArchived}
                onChange={(e) => {
                  setIncludeArchived(e.target.checked);
                  if (searchInput.trim()) {
                    setIsSearchViewOpen(true);
                  }
                }}
              />
            }
            label={
              <Typography variant="body2" sx={{ fontSize: "0.8rem", color: "#555" }}>
                Z archiwum
              </Typography>
            }
            sx={{ m: 0, userSelect: "none" }}
          />
        </Box>
      </Box>

      {/* Banner allowing quick return to search results after opening a matched note */}
      {!showSearchResultsView && lastSearchSession?.query && (
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 1,
            mb: 2,
            px: 2,
            py: 1,
            borderRadius: "8px",
            backgroundColor: "#fffdf0",
            border: "1px solid #f0d040",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
            <Button
              size="small"
              variant="outlined"
              startIcon={<ArrowBackIcon fontSize="small" />}
              onClick={handleBackToSearchResults}
              sx={{ borderColor: "#d4b226", color: "#4a3b00" }}
            >
              Wróć do wyników dla „{lastSearchSession.query}” ({lastSearchSession.totalCount})
            </Button>
          </Box>
          <Button size="small" variant="text" color="inherit" onClick={handleClearSearch}>
            Zamknij wyszukiwanie
          </Button>
        </Box>
      )}

      {showSearchResultsView ? (
        <div>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 1,
              mb: 1.5,
              px: 0.5,
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
              <Typography variant="subtitle2" sx={{ color: "#2c3e50", fontWeight: 600 }}>
                {searchLoading && searchResults.length === 0
                  ? `Szukanie „${debouncedQuery || searchInput.trim()}”...`
                  : `Znaleziono ${searchTotalCount} ${
                      searchTotalCount === 1
                        ? "notatkę"
                        : searchTotalCount % 10 >= 2 &&
                          searchTotalCount % 10 <= 4 &&
                          (searchTotalCount % 100 < 10 || searchTotalCount % 100 >= 20)
                        ? "notatki"
                        : "notatek"
                    } dla „${debouncedQuery}”`}
              </Typography>
              <Chip
                size="small"
                variant="outlined"
                label={
                  effectiveScope === "folder" && selectedTreeNode?.name
                    ? `Zakres: ${selectedTreeNode.name}`
                    : "Zakres: Wszystkie foldery"
                }
                sx={{ height: 22, fontSize: "0.74rem" }}
              />
              {searchIsOffline && (
                <Chip
                  size="small"
                  color="warning"
                  variant="outlined"
                  label="Wyniki offline (z pamięci przeglądarki)"
                  sx={{ height: 22, fontSize: "0.74rem" }}
                />
              )}
            </Box>
            <Button size="small" variant="text" onClick={handleClearSearch}>
              Wróć do listy folderu
            </Button>
          </Box>

          {searchError && (
            <Box
              sx={{
                p: 2,
                mb: 2,
                borderRadius: "8px",
                backgroundColor: "#fff5f5",
                border: "1px solid #feb2b2",
                color: "#c53030",
              }}
            >
              <Typography variant="body2">{searchError}</Typography>
            </Box>
          )}

          {searchLoading && searchResults.length === 0 ? (
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 1.5,
                py: 6,
                backgroundColor: "#ffffff",
                borderRadius: "8px",
                border: "1px solid #e0e0e0",
              }}
            >
              <CircularProgress size={22} />
              <Typography variant="body2" color="text.secondary">
                Przeszukiwanie notatek...
              </Typography>
            </Box>
          ) : searchResults.length === 0 && !searchLoading ? (
            <Box
              sx={{
                textAlign: "center",
                py: 6,
                px: 3,
                backgroundColor: "#ffffff",
                borderRadius: "8px",
                border: "1px dashed #d0d7de",
              }}
            >
              <Typography variant="h6" sx={{ color: "#555", mb: 0.5, fontSize: "1rem" }}>
                Brak notatek pasujących do „{debouncedQuery}”
              </Typography>
              <Typography variant="body2" sx={{ color: "#888", mb: 2 }}>
                Spróbuj użyć krótszej frazy lub rozszerz zakres wyszukiwania.
              </Typography>
              <Box sx={{ display: "flex", justifyContent: "center", gap: 1, flexWrap: "wrap" }}>
                {effectiveScope === "folder" && (
                  <Button
                    variant="contained"
                    size="small"
                    onClick={() => setSearchScope("all")}
                  >
                    Szukaj we wszystkich folderach
                  </Button>
                )}
                {!includeArchived && (
                  <Button
                    variant="outlined"
                    size="small"
                    onClick={() => setIncludeArchived(true)}
                  >
                    Uwzględnij archiwum
                  </Button>
                )}
                <Button variant="text" size="small" onClick={handleClearSearch}>
                  Wyczyść wyszukiwanie
                </Button>
              </Box>
            </Box>
          ) : (
            <>
              {searchResults.map((item) => {
                const mt = item.date ? moment(item.date) : null;
                const dtFormatted = mt && mt.isValid() ? mt.format("YYYY.MM.DD HH:mm") : "";
                const dtRelative = mt && mt.isValid() ? mt.fromNow() : "";
                const displayPath =
                  item.path ||
                  (item.journalId != null ? journalTreeContext?.findPath?.(item.journalId) : "") ||
                  "";

                return (
                  <article
                    key={item.pageId}
                    className="journal-search-result-card"
                    data-testid={`search-result-${item.pageId}`}
                    onClick={() => handleResultCardClick(item)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleResultCardClick(item);
                      }
                    }}
                  >
                    <Box
                      sx={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 0.75,
                      }}
                    >
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, flexWrap: "wrap" }}>
                        {displayPath && (
                          <Chip
                            label={displayPath}
                            size="small"
                            color="primary"
                            variant="outlined"
                            sx={{ height: 22, fontSize: "0.74rem" }}
                          />
                        )}
                        {item.pinned && (
                          <Chip
                            icon={<PushPinIcon style={{ fontSize: "0.82rem" }} />}
                            label="Pinned"
                            size="small"
                            color="secondary"
                            variant="outlined"
                            sx={{ height: 22, fontSize: "0.73rem" }}
                          />
                        )}
                        {item.matchCount > 0 && (
                          <Chip
                            label={formatMatchesLabel(item.matchCount)}
                            size="small"
                            sx={{
                              height: 22,
                              fontSize: "0.72rem",
                              backgroundColor: "#fff8c5",
                              color: "#5c4900",
                            }}
                          />
                        )}
                      </Box>

                      {dtFormatted && (
                        <Tooltip title={dtRelative}>
                          <Typography
                            variant="caption"
                            sx={{ color: "#888", fontSize: "0.75rem", fontVariantNumeric: "tabular-nums" }}
                          >
                            {dtFormatted}
                          </Typography>
                        </Tooltip>
                      )}
                    </Box>

                    <h3 className="journal-search-result-title">
                      <HighlightedText
                        text={item.title || item.subject || "Notatka bez tytułu"}
                        query={debouncedQuery}
                      />
                    </h3>

                    {item.snippet && (
                      <p className="journal-search-result-snippet">
                        <HighlightedText text={item.snippet} query={debouncedQuery} />
                      </p>
                    )}
                  </article>
                );
              })}

              {searchHasMore && (
                <Box sx={{ textAlign: "center", my: 2 }}>
                  <Button
                    variant="outlined"
                    color="primary"
                    size="small"
                    disabled={searchLoadingMore}
                    onClick={handleLoadMoreSearchResults}
                  >
                    {searchLoadingMore
                      ? "Ładowanie..."
                      : `Pokaż więcej wyników (wyświetlono ${searchResults.length} z ${searchTotalCount})`}
                  </Button>
                </Box>
              )}
            </>
          )}
        </div>
      ) : pagesLoading ? (
        <Box
          data-testid="pages-loading-indicator"
          role="status"
          aria-live="polite"
          sx={{
            minHeight: "260px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 1.5,
            py: 6,
            px: 3,
            backgroundColor: "#ffffff",
            borderRadius: "8px",
            border: "1px solid #e0e0e0",
            boxShadow: "0 1px 2px rgba(0, 0, 0, 0.04)",
          }}
        >
          <CircularProgress size={32} />
          <Typography variant="body2" color="text.secondary">
            Ładowanie notatek{selectedTreeNode?.name ? ` (${selectedTreeNode.name})` : ""}...
          </Typography>
        </Box>
      ) : pagesError ? (
        <Box
          data-testid="pages-error-box"
          sx={{
            textAlign: "center",
            py: 5,
            px: 3,
            backgroundColor: "#fff5f5",
            borderRadius: "8px",
            border: "1px solid #feb2b2",
            color: "#c53030",
          }}
        >
          <Typography variant="body2" sx={{ mb: 1.5 }}>
            {pagesError}
          </Typography>
          <Button
            variant="outlined"
            color="error"
            size="small"
            onClick={() => setRefreshTick((t) => t + 1)}
          >
            Spróbuj ponownie
          </Button>
        </Box>
      ) : sortedPages.length === 0 ? (
        <Box
          sx={{
            textAlign: "center",
            py: 6,
            px: 3,
            backgroundColor: "#ffffff",
            borderRadius: "8px",
            border: "1px dashed #d0d7de",
          }}
        >
          <Typography variant="h6" sx={{ color: "#555", mb: 0.5, fontSize: "1rem" }}>
            {selectedTreeNode?.id != null
              ? "No notes in this folder"
              : "Wybierz folder z drzewa po lewej lub wyszukaj notatkę powyżej"}
          </Typography>
          {selectedTreeNode?.id != null && (
            <>
              <Typography variant="body2" sx={{ color: "#888", mb: 2 }}>
                Click the button below to add your first note here.
              </Typography>
              <Button
                variant="contained"
                color="primary"
                size="small"
                startIcon={<AddIcon />}
                onClick={newEvent}
              >
                Add Note
              </Button>
            </>
          )}
        </Box>
      ) : (
        <>
          {sortedPages.slice(0, visibleLimit).map(function (item) {
            const isHighlighted =
              highlightedPageId != null &&
              item.pageId != null &&
              Number(item.pageId) === Number(highlightedPageId);
            return (
              <Page
                page={item}
                updatePageInList={updatePageInList}
                isHighlighted={isHighlighted}
                highlightQuery={isHighlighted ? highlightQuery : ""}
                onClearHighlight={onClearHighlight}
                key={item.frontendId}
              />
            );
          })}
          {sortedPages.length > visibleLimit && (
            <Box sx={{ textAlign: "center", my: 2 }}>
              <Button
                variant="outlined"
                color="primary"
                size="small"
                onClick={() => setVisibleLimit((prev) => prev + 50)}
              >
                Show more notes (showing {visibleLimit} of {sortedPages.length})
              </Button>
            </Box>
          )}
        </>
      )}
    </div>
  );
}
