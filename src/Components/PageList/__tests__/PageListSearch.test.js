import React, { act } from "react";
import { createRoot } from "react-dom/client";

jest.mock("services/apiService", () => ({
  fetchPageList: jest.fn(),
  fetchMeeting: jest.fn(),
  searchPages: jest.fn(),
  syncSubtreeForOffline: jest.fn(),
}));

jest.mock("services/offlineService", () => ({
  __esModule: true,
  default: {
    onDataRefreshed: jest.fn(() => () => {}),
    getState: jest.fn(() => ({ syncedNodes: {} })),
    subscribe: jest.fn(() => () => {}),
  },
}));

jest.mock("Components/Page", () => ({
  __esModule: true,
  default: ({ page, isHighlighted, highlightQuery }) => (
    <div
      id={`journal-page-${page.pageId}`}
      data-testid={`mock-page-${page.pageId}`}
      data-highlighted={String(Boolean(isHighlighted))}
      data-highlight-query={highlightQuery || ""}
    >
      {page.subject}
    </div>
  ),
}));

import * as apiService from "services/apiService";
import PageList from "../index";

async function waitMs(ms = 0) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

describe("PageList full-text search", () => {
  let container;
  let root;

  beforeEach(() => {
    jest.clearAllMocks();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  test("searches via apiService.searchPages, highlights snippets, and opens clicked result", async () => {
    apiService.fetchPageList.mockResolvedValue([
      {
        pageId: 1,
        journalId: 10,
        subject: "Folder note",
        contentType: "Slate",
        content: JSON.stringify([{ type: "title", children: [{ text: "Folder note" }] }]),
      },
    ]);
    apiService.searchPages.mockResolvedValue({
      items: [
        {
          pageId: 42,
          journalId: 10,
          path: "Praca / Rachunki",
          subject: "Page",
          title: "Faktura za prąd",
          date: "2026-11-20T10:00:00Z",
          pinned: false,
          snippet: "…opłacić fakturę za prąd do piątku…",
          matchCount: 2,
        },
      ],
      totalCount: 1,
      hasMore: false,
      isOffline: false,
    });

    const onSelectSearchResult = jest.fn();

    act(() => {
      root.render(
        <PageList
          selectedTreeNode={{ id: 10, name: "Praca" }}
          newPageTrigger={null}
          highlightedPageId={null}
          highlightQuery=""
          deepLinkFallbackPage={null}
          onResolvedDeepLinkPage={jest.fn()}
          onSelectSearchResult={onSelectSearchResult}
          onClearHighlight={jest.fn()}
        />
      );
    });

    await waitMs(20);

    const input = container.querySelector('input[placeholder*="Szukaj w treści notatek"]');
    expect(input).not.toBeNull();

    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value"
    ).set;

    act(() => {
      nativeInputValueSetter.call(input, "prad");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });

    await waitMs(380);

    expect(apiService.searchPages).toHaveBeenCalledWith(
      "prad",
      expect.objectContaining({
        journalId: 10,
        includeArchived: false,
      })
    );

    const resultCard = container.querySelector('[data-testid="search-result-42"]');
    expect(resultCard).not.toBeNull();

    const marks = resultCard.querySelectorAll("mark.journal-search-mark");
    expect(marks.length).toBeGreaterThanOrEqual(1);
    expect(marks[0].textContent).toBe("prąd");

    act(() => {
      resultCard.click();
    });

    expect(onSelectSearchResult).toHaveBeenCalledWith(
      expect.objectContaining({ pageId: 42, journalId: 10 }),
      "prad"
    );

    // Return-to-results banner should now be visible
    expect(container.textContent).toContain("Wróć do wyników dla „prad” (1)");
  });
});
