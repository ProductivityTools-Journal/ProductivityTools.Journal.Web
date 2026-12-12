import React, { act } from "react";
import { createRoot } from "react-dom/client";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock("services/apiService", () => ({
  fetchPageList: jest.fn(),
  fetchMeeting: jest.fn(),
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
  default: ({ page }) => <div data-testid={`mock-page-${page.pageId}`}>{page.subject}</div>,
}));

import * as apiService from "services/apiService";
import PageList from "../index";

async function flushAsync() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("PageList centered loading indicator", () => {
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

  test("shows centered loader while journal notes load, hides previous folder notes on switch, and renders notes once resolved", async () => {
    let resolveFolder1;
    let resolveFolder2;
    apiService.fetchPageList
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFolder1 = resolve;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFolder2 = resolve;
          })
      );

    // 1. Select Folder 1 -> centered loader visible, empty-state not flashed
    act(() => {
      root.render(
        <PageList
          selectedTreeNode={{ id: 10, name: "Praca" }}
          newPageTrigger={null}
          highlightedPageId={null}
        />
      );
    });

    const loader1 = container.querySelector('[data-testid="pages-loading-indicator"]');
    expect(loader1).not.toBeNull();
    expect(loader1.textContent).toContain("Ładowanie notatek (Praca)...");
    expect(container.textContent).not.toContain("No notes in this folder");

    // 2. Folder 1 resolves -> loader disappears, note appears
    await act(async () => {
      resolveFolder1([
        {
          pageId: 101,
          journalId: 10,
          subject: "Notatka z Pracy",
          contentType: "Slate",
          content: JSON.stringify([{ type: "title", children: [{ text: "Notatka z Pracy" }] }]),
        },
      ]);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.querySelector('[data-testid="pages-loading-indicator"]')).toBeNull();
    expect(container.querySelector('[data-testid="mock-page-101"]')).not.toBeNull();

    // 3. Switch to Folder 2 -> loader replaces Folder 1 notes immediately
    act(() => {
      root.render(
        <PageList
          selectedTreeNode={{ id: 20, name: "Dom" }}
          newPageTrigger={null}
          highlightedPageId={null}
        />
      );
    });

    const loader2 = container.querySelector('[data-testid="pages-loading-indicator"]');
    expect(loader2).not.toBeNull();
    expect(loader2.textContent).toContain("Ładowanie notatek (Dom)...");
    expect(container.querySelector('[data-testid="mock-page-101"]')).toBeNull();

    // 4. Folder 2 resolves -> new note shown
    await act(async () => {
      resolveFolder2([
        {
          pageId: 202,
          journalId: 20,
          subject: "Lista zakupów",
          contentType: "Slate",
          content: JSON.stringify([{ type: "title", children: [{ text: "Lista zakupów" }] }]),
        },
      ]);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.querySelector('[data-testid="pages-loading-indicator"]')).toBeNull();
    expect(container.querySelector('[data-testid="mock-page-202"]')).not.toBeNull();
  });

  test("clears loader and displays retryable error box when fetchPageList fails", async () => {
    const consoleSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    apiService.fetchPageList.mockRejectedValueOnce(new Error("Network down"));

    act(() => {
      root.render(
        <PageList
          selectedTreeNode={{ id: 30, name: "Błąd" }}
          newPageTrigger={null}
          highlightedPageId={null}
        />
      );
    });

    await flushAsync();

    expect(container.querySelector('[data-testid="pages-loading-indicator"]')).toBeNull();
    const errBox = container.querySelector('[data-testid="pages-error-box"]');
    expect(errBox).not.toBeNull();
    expect(errBox.textContent).toContain("Spróbuj ponownie");

    consoleSpy.mockRestore();
  });

  test("Refresh button re-fetches the note list from server to pick up background MCP updates", async () => {
    apiService.fetchPageList
      .mockResolvedValueOnce([
        {
          pageId: 301,
          journalId: 10,
          subject: "Stara wersja",
          contentType: "Slate",
          content: JSON.stringify([{ type: "title", children: [{ text: "Stara wersja" }] }]),
        },
      ])
      .mockResolvedValueOnce([
        {
          pageId: 301,
          journalId: 10,
          subject: "Zaktualizowana przez MCP",
          contentType: "Slate",
          content: JSON.stringify([
            { type: "title", children: [{ text: "Zaktualizowana przez MCP" }] },
          ]),
        },
        {
          pageId: 302,
          journalId: 10,
          subject: "Nowa z MCP",
          contentType: "Slate",
          content: JSON.stringify([{ type: "title", children: [{ text: "Nowa z MCP" }] }]),
        },
      ]);

    act(() => {
      root.render(
        <PageList
          selectedTreeNode={{ id: 10, name: "Praca" }}
          newPageTrigger={null}
          highlightedPageId={null}
        />
      );
    });
    await flushAsync();

    expect(apiService.fetchPageList).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-testid="mock-page-301"]').textContent).toBe(
      "Stara wersja"
    );

    const refreshBtn = container.querySelector('[data-testid="refresh-page-list-button"]');
    expect(refreshBtn).not.toBeNull();
    expect(refreshBtn.disabled).toBe(false);

    await act(async () => {
      refreshBtn.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(apiService.fetchPageList).toHaveBeenCalledTimes(2);
    expect(apiService.fetchPageList).toHaveBeenLastCalledWith(10);
    expect(container.querySelector('[data-testid="mock-page-301"]').textContent).toBe(
      "Zaktualizowana przez MCP"
    );
    expect(container.querySelector('[data-testid="mock-page-302"]').textContent).toBe("Nowa z MCP");
  });
});
