import {
  API_ENVIRONMENTS,
  DEFAULT_API_ENVIRONMENT_ID,
  STORAGE_KEY,
  getCurrentApiEnvironment,
  resolveApiEnvironment,
  storeApiEnvironment,
} from "../apiEnvironments";
import { config } from "Consts";

describe("apiEnvironments", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test("defaults to prod (journal-api) when nothing is stored", () => {
    const env = resolveApiEnvironment();
    expect(env.id).toBe(DEFAULT_API_ENVIRONMENT_ID);
    expect(env.apiUrl).toBe("https://journal-api.productivitytools.top/api/");
    expect(config.PATH_BASE).toBe("https://journal-api.productivitytools.top/api/");
  });

  test("persists and resolves m900, m710q, and local environments", () => {
    storeApiEnvironment("m900");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("m900");
    expect(getCurrentApiEnvironment().apiUrl).toBe(
      "https://journal-api-m900.productivitytools.top/api/"
    );
    expect(config.PATH_BASE).toBe("https://journal-api-m900.productivitytools.top/api/");

    storeApiEnvironment("m710q");
    expect(getCurrentApiEnvironment().apiUrl).toBe(
      "https://journal-api-m710q.productivitytools.top/api/"
    );

    storeApiEnvironment("local");
    expect(getCurrentApiEnvironment().apiUrl).toBe("http://localhost:5002/api/");
    expect(config.clientId).toBe("devmeetingsweb");
  });

  test("falls back to default when stored environment id is unknown", () => {
    localStorage.setItem(STORAGE_KEY, "nonexistent");
    const env = resolveApiEnvironment();
    expect(env.id).toBe("prod");
    expect(storeApiEnvironment("unknown")).toBeNull();
    expect(API_ENVIRONMENTS.map((e) => e.id)).toEqual(["prod", "m900", "m710q", "local"]);
  });
});
