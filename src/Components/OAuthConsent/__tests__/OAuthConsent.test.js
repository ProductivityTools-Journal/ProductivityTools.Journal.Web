import React, { act } from "react";
import { createRoot } from "react-dom/client";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let mockSearchParams = new URLSearchParams();
const mockApproveMcpOAuth = jest.fn();
const mockSignInWithGoogle = jest.fn();
const mockLogout = jest.fn();

jest.mock(
  "react-router-dom",
  () => ({
    useSearchParams: () => [mockSearchParams, jest.fn()],
  }),
  { virtual: true }
);

jest.mock("react-firebase-hooks/auth", () => ({
  useAuthState: jest.fn(),
}));

jest.mock("../../../Session/firebase", () => ({
  auth: {},
  signInWithGoogle: (...args) => mockSignInWithGoogle(...args),
  logout: (...args) => mockLogout(...args),
}));

jest.mock("services/apiService", () => ({
  approveMcpOAuth: (...args) => mockApproveMcpOAuth(...args),
}));

import { useAuthState } from "react-firebase-hooks/auth";
import OAuthConsent from "../index";

describe("OAuthConsent page (/oauth/consent)", () => {
  let container;
  let root;

  beforeEach(() => {
    mockApproveMcpOAuth.mockReset();
    mockSignInWithGoogle.mockReset();
    mockLogout.mockReset();
    mockSearchParams = new URLSearchParams({
      client_id: "ptj_client_123",
      client_name: "Jetski",
      redirect_uri: "https://antigravity.google/oauth-callback",
      scope: "mcp:read mcp:write",
      state: "state-xyz",
      code_challenge: "challenge-abc",
      code_challenge_method: "S256",
      resource: "https://journal-api.productivitytools.top/mcp",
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

  test("shows Google login button when user is not signed in", () => {
    useAuthState.mockReturnValue([null, false]);

    act(() => {
      root.render(<OAuthConsent />);
    });

    expect(container.textContent).toContain("Jetski");
    const loginBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent.includes("Zaloguj się przez Google")
    );
    expect(loginBtn).toBeDefined();

    act(() => {
      loginBtn.click();
    });
    expect(mockSignInWithGoogle).toHaveBeenCalledTimes(1);
  });

  test("approves OAuth with selected scopes and redirects to returned callback URL", async () => {
    useAuthState.mockReturnValue([{ email: "pwujczyk@gmail.com" }, false]);
    mockApproveMcpOAuth.mockResolvedValue({
      redirectUrl: "https://antigravity.google/oauth-callback?code=ptj_code_1&state=state-xyz",
    });
    const onRedirect = jest.fn();

    act(() => {
      root.render(<OAuthConsent onRedirect={onRedirect} />);
    });

    expect(container.textContent).toContain("pwujczyk@gmail.com");
    expect(container.textContent).toContain("antigravity.google");

    // Uncheck mcp:write to grant read-only access
    const writeCheckbox = container.querySelector('[data-testid="scope-write-checkbox"]');
    expect(writeCheckbox.checked).toBe(true);
    act(() => {
      writeCheckbox.click();
    });
    expect(writeCheckbox.checked).toBe(false);

    const approveBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent.trim() === "Zezwól"
    );
    await act(async () => {
      approveBtn.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockApproveMcpOAuth).toHaveBeenCalledWith({
      client_id: "ptj_client_123",
      redirect_uri: "https://antigravity.google/oauth-callback",
      scope: "mcp:read",
      state: "state-xyz",
      code_challenge: "challenge-abc",
      code_challenge_method: "S256",
      resource: "https://journal-api.productivitytools.top/mcp",
    });
    expect(onRedirect).toHaveBeenCalledWith(
      "https://antigravity.google/oauth-callback?code=ptj_code_1&state=state-xyz"
    );
  });

  test("redirects with error=access_denied when user clicks Odrzuć", () => {
    useAuthState.mockReturnValue([{ email: "pwujczyk@gmail.com" }, false]);
    const onRedirect = jest.fn();

    act(() => {
      root.render(<OAuthConsent onRedirect={onRedirect} />);
    });

    const denyBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent.trim() === "Odrzuć"
    );
    act(() => {
      denyBtn.click();
    });

    expect(onRedirect).toHaveBeenCalledTimes(1);
    const target = new URL(onRedirect.mock.calls[0][0]);
    expect(target.origin).toBe("https://antigravity.google");
    expect(target.searchParams.get("error")).toBe("access_denied");
    expect(target.searchParams.get("state")).toBe("state-xyz");
  });
});
