import React, { act } from "react";
import { createRoot } from "react-dom/client";

jest.mock("../AuthContext", () => ({
  useAuth: jest.fn(),
}));

jest.mock("../../services/apiService", () => ({
  syncAllForOffline: jest.fn(),
  syncPendingChanges: jest.fn(),
  getDebugServerName: jest.fn(),
}));

jest.mock("../../services/offlineService", () => ({
  __esModule: true,
  default: {
    getState: jest.fn(),
    subscribe: jest.fn(),
  },
}));

jest.mock("../../services/statusService", () => ({
  __esModule: true,
  default: {
    getState: jest.fn(),
    subscribe: jest.fn(),
    info: jest.fn(),
    success: jest.fn(),
    error: jest.fn(),
    clearHistory: jest.fn(),
  },
}));

import { useAuth } from "../AuthContext";
import * as apiService from "../../services/apiService";
import offlineService from "../../services/offlineService";
import statusService from "../../services/statusService";
import { STORAGE_KEY } from "../../config/apiEnvironments";
import SessionBar from "../SessionBar";

async function flushAsync() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("SessionBar environment selector", () => {
  let container;
  let root;

  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    offlineService.getState.mockReturnValue({
      isOnline: true,
      isSyncing: false,
      outboxCount: 0,
      cachedPagesCount: 12,
      lastFullSyncAt: null,
    });
    offlineService.subscribe.mockReturnValue(() => {});
    statusService.getState.mockReturnValue({ current: null, history: [] });
    statusService.subscribe.mockReturnValue(() => {});
    useAuth.mockReturnValue({
      user: { email: "pawel@example.com" },
      tokenRefreshTime: new Date("2026-12-03T17:00:00Z"),
      refreshToken: jest.fn(),
    });
    apiService.getDebugServerName.mockResolvedValue("M900\\SQL2022");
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

  test("renders environment dropdown, displays SQL Server name, and stores selection on change", async () => {
    const onEnvironmentChange = jest.fn();

    act(() => {
      root.render(<SessionBar onEnvironmentChange={onEnvironmentChange} />);
    });

    await flushAsync();

    const select = container.querySelector("#sessionbar-env-select");
    expect(select).not.toBeNull();
    expect(select.value).toBe("prod");
    expect(Array.from(select.options).map((o) => o.value)).toEqual([
      "prod",
      "m900",
      "m710q",
      "local",
    ]);
    expect(container.textContent).toContain("M900\\SQL2022");

    act(() => {
      select.value = "m710q";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });

    expect(localStorage.getItem(STORAGE_KEY)).toBe("m710q");
    expect(onEnvironmentChange).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "m710q",
        apiUrl: "https://journal-api-m710q.productivitytools.top/api/",
      })
    );
  });

  test("does not render when user is not signed in", () => {
    useAuth.mockReturnValue({
      user: null,
      tokenRefreshTime: null,
      refreshToken: jest.fn(),
    });

    act(() => {
      root.render(<SessionBar />);
    });

    expect(container.querySelector("#sessionbar-env-select")).toBeNull();
  });
});
