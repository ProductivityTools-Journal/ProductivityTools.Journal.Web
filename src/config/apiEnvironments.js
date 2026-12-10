export const STORAGE_KEY = "journal.apiEnvironment";
export const DEFAULT_API_ENVIRONMENT_ID = "prod";

export const API_ENVIRONMENTS = Object.freeze([
  {
    id: "prod",
    name: "Prod (journal-api)",
    apiUrl: "https://journal-api.productivitytools.top/api/",
  },
  {
    id: "m900",
    name: "m900",
    apiUrl: "https://journal-api-m900.productivitytools.top/api/",
  },
  {
    id: "m710q",
    name: "m710q",
    apiUrl: "https://journal-api-m710q.productivitytools.top/api/",
  },
  {
    id: "local",
    name: "Local (:5002)",
    apiUrl: "http://localhost:5002/api/",
  },
]);

export function readStoredApiEnvironmentId() {
  try {
    if (typeof localStorage !== "undefined") {
      return localStorage.getItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors (e.g., private browsing / restricted contexts)
  }
  return null;
}

export function resolveApiEnvironment(defaultId = DEFAULT_API_ENVIRONMENT_ID) {
  const byId = (id) => (id ? API_ENVIRONMENTS.find((e) => e.id === id) : undefined);
  return byId(readStoredApiEnvironmentId()) || byId(defaultId) || API_ENVIRONMENTS[0];
}

export function storeApiEnvironment(id) {
  const target = API_ENVIRONMENTS.find((e) => e.id === id);
  if (!target) {
    return null;
  }
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, target.id);
    }
  } catch {
    // Ignore storage errors
  }
  return target;
}

export function getCurrentApiEnvironment() {
  return resolveApiEnvironment(DEFAULT_API_ENVIRONMENT_ID);
}

export function getMcpServerUrl(env = getCurrentApiEnvironment()) {
  const base = (env?.apiUrl || API_ENVIRONMENTS[0].apiUrl).replace(/\/api\/?$/i, "");
  return `${base}/mcp`;
}
