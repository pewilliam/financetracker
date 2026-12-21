import { clearToken, getToken, setToken } from "./api.js";

describe("sign-in token storage", () => {
  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it("keeps existing persistent sessions and replaces them with a tab session by default", () => {
    localStorage.setItem("finance-token", "existing-token");
    expect(getToken()).toBe("existing-token");

    setToken("tab-token");
    expect(sessionStorage.getItem("finance-token")).toBe("tab-token");
    expect(localStorage.getItem("finance-token")).toBeNull();
    expect(getToken()).toBe("tab-token");
  });

  it("persists a remembered token and clears both stores on logout", () => {
    setToken("tab-token");
    setToken("remembered-token", true);

    expect(sessionStorage.getItem("finance-token")).toBeNull();
    expect(localStorage.getItem("finance-token")).toBe("remembered-token");
    expect(getToken()).toBe("remembered-token");

    sessionStorage.setItem("finance-token", "tab-token");
    clearToken();
    expect(sessionStorage.getItem("finance-token")).toBeNull();
    expect(localStorage.getItem("finance-token")).toBeNull();
    expect(getToken()).toBeNull();
  });
});
