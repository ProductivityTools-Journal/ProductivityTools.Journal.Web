import React, { act } from "react";
import { createRoot } from "react-dom/client";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock(
  "react-router-dom",
  () => ({
    BrowserRouter: ({ children }) => <div>{children}</div>,
    Routes: ({ children }) => {
      const items = Array.isArray(children) ? children : [children];
      const listRoute = items.find((child) => child?.props?.path === "/List");
      return listRoute ? listRoute.props.element : null;
    },
    Route: () => null,
    Link: ({ children, to, ...rest }) => (
      <a href={to} {...rest}>
        {children}
      </a>
    ),
    useLocation: () => ({ pathname: "/List", search: "", state: null }),
    useNavigate: () => jest.fn(),
    useSearchParams: () => [new URLSearchParams(), jest.fn()],
  }),
  { virtual: true }
);

jest.mock("react-dnd", () => ({
  DndProvider: ({ children }) => <div>{children}</div>,
}));

jest.mock("react-dnd-html5-backend", () => ({
  HTML5Backend: {},
}));

jest.mock("react-firebase-hooks/auth", () => ({
  useAuthState: jest.fn(),
}));

jest.mock("../Session/firebase", () => ({
  auth: { currentUser: { email: "pawel@example.com" } },
}));

jest.mock("../Session/AuthContext", () => ({
  AuthProvider: ({ children }) => <div>{children}</div>,
  useAuth: jest.fn(),
}));

jest.mock("../Session/SessionBar", () => ({
  __esModule: true,
  default: () => <div data-testid="session-bar">SessionBar</div>,
}));

jest.mock("../Components/Home", () => ({
  __esModule: true,
  default: () => <div>Home</div>,
}));

jest.mock("../Components/NoteWindow", () => ({
  __esModule: true,
  default: () => <div>NoteWindow</div>,
}));

jest.mock("../Components/OAuthConsent", () => ({
  __esModule: true,
  default: () => <div>OAuthConsent</div>,
}));

jest.mock("../Session/Login", () => ({
  __esModule: true,
  default: () => <div>Login</div>,
}));

jest.mock("../Components/Image", () => ({
  __esModule: true,
  default: () => <div>Image</div>,
}));

jest.mock("../Components/Report", () => ({
  __esModule: true,
  default: () => <div>Report</div>,
}));

jest.mock("../Components/Tree", () => ({
  __esModule: true,
  default: () => <div data-testid="tree">Tree</div>,
}));

jest.mock("../Components/PageList", () => ({
  __esModule: true,
  default: () => <div data-testid="page-list">PageList</div>,
}));

jest.mock("../Components/Main/DragAutoScroll", () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock("../services/apiService", () => ({
  fetchMeeting: jest.fn(),
  getPagesWithoutPlainText: jest.fn(),
  updateJournal: jest.fn(),
}));

import { useAuthState } from "react-firebase-hooks/auth";
import { useAuth } from "../Session/AuthContext";
import { AppLayout, DEBUG_STORAGE_KEY } from "../App";

describe("Debug mode visibility for top SessionBar and Migrate PlainText button", () => {
  let container;
  let root;

  beforeEach(() => {
    localStorage.clear();
    useAuthState.mockReturnValue([{ email: "pawel@example.com" }, false]);
    useAuth.mockReturnValue({
      user: { email: "pawel@example.com" },
      tokenRefreshTime: null,
      refreshToken: jest.fn(),
    });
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

  test("hides SessionBar and Migrate PlainText by default, shows both when Debug checkbox is checked, and persists state", () => {
    act(() => {
      root.render(<AppLayout />);
    });

    expect(container.querySelector('[data-testid="session-bar"]')).toBeNull();
    expect(container.textContent).not.toContain("Migrate PlainText");
    expect(container.querySelector('[data-testid="mcp-server-url"]')).toBeNull();

    const debugCheckbox = container.querySelector('input[type="checkbox"]');
    expect(debugCheckbox).not.toBeNull();
    expect(debugCheckbox.checked).toBe(false);

    act(() => {
      debugCheckbox.click();
    });

    expect(debugCheckbox.checked).toBe(true);
    expect(container.querySelector('[data-testid="session-bar"]')).not.toBeNull();
    expect(container.textContent).toContain("Migrate PlainText");
    expect(container.querySelector('[data-testid="mcp-server-url"]').textContent).toContain(
      "https://journal-api.productivitytools.top/mcp"
    );
    expect(localStorage.getItem(DEBUG_STORAGE_KEY)).toBe("true");

    act(() => {
      debugCheckbox.click();
    });

    expect(debugCheckbox.checked).toBe(false);
    expect(container.querySelector('[data-testid="session-bar"]')).toBeNull();
    expect(container.textContent).not.toContain("Migrate PlainText");
    expect(container.querySelector('[data-testid="mcp-server-url"]')).toBeNull();
    expect(localStorage.getItem(DEBUG_STORAGE_KEY)).toBe("false");
  });

  test("restores visible SessionBar, Migrate PlainText, and MCP URL on reload when debug mode was persisted", () => {
    localStorage.setItem(DEBUG_STORAGE_KEY, "true");

    act(() => {
      root.render(<AppLayout />);
    });

    const debugCheckbox = container.querySelector('input[type="checkbox"]');
    expect(debugCheckbox.checked).toBe(true);
    expect(container.querySelector('[data-testid="session-bar"]')).not.toBeNull();
    expect(container.textContent).toContain("Migrate PlainText");
    expect(container.querySelector('[data-testid="mcp-server-url"]').textContent).toContain(
      "https://journal-api.productivitytools.top/mcp"
    );
  });
});
