import { apiConfig, buildAuthHeaders } from "./apiClient";
import { readJson, writeJson } from "./storage";

const SESSION_KEY = "ev-session";

const request = async (path, options = {}) => {
  const response = await fetch(`${apiConfig.baseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    if (typeof data?.detail === "string") {
      throw new Error(data.detail);
    }
    if (Array.isArray(data?.non_field_errors) && data.non_field_errors[0]) {
      throw new Error(data.non_field_errors[0]);
    }
    if (data && typeof data === "object") {
      const firstEntry = Object.values(data).find((value) => Array.isArray(value) && value.length > 0);
      if (firstEntry) {
        throw new Error(firstEntry[0]);
      }
    }
    throw new Error("Request failed. Please try again.");
  }

  return data;
};

const saveSession = (user, token) => {
  const session = { ...token, user };
  writeJson(SESSION_KEY, session);
  return session;
};

export const getSession = () => readJson(SESSION_KEY, null);

export const getStoredToken = () =>
  getSession()?.access ?? getSession()?.token ?? null;

export const getStoredRefreshToken = () => getSession()?.refresh ?? null;

export const getCurrentUser = () => getSession()?.user ?? null;

export const login = async ({ email, password }) => {
  const data = await request("/auth/login/", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  return saveSession(data.user, {
    access: data.access || data.token,
    refresh: data.refresh,
    token: data.access || data.token,
  });
};

export const signup = async (payload) => {
  const data = await request("/auth/signup/", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return saveSession(data.user, {
    access: data.access || data.token,
    refresh: data.refresh,
    token: data.access || data.token,
  });
};

export const googleLogin = async (accessToken) => {
  const data = await request("/auth/google/", {
    method: "POST",
    body: JSON.stringify({ access_token: accessToken }),
  });
  return saveSession(data.user, {
    access: data.access || data.token,
    refresh: data.refresh,
    token: data.access || data.token,
  });
};

export const updateProfile = async (payload) => {
  const token = await getValidAccessToken();
  if (!token) {
    throw new Error("Please sign in again to update your profile.");
  }

  const updatedUser = await request("/auth/me/", {
    method: "PATCH",
    headers: buildAuthHeaders(token),
    body: JSON.stringify(payload),
  });

  const session = getSession();
  writeJson(SESSION_KEY, { ...(session || {}), user: updatedUser });
  return updatedUser;
};

export const logout = () => {
  localStorage.removeItem(SESSION_KEY);
};

let refreshPromise = null;

const isTokenExpiredError = (responseData = {}) => {
  const detail = responseData?.detail;
  const code = responseData?.code;
  return (
    code === "token_not_valid" ||
    (typeof detail === "string" &&
      (detail.toLowerCase().includes("token") || detail.toLowerCase().includes("expired")))
  );
};

const refreshAccessToken = async () => {
  const refresh = getStoredRefreshToken();
  if (!refresh) {
    throw new Error("Session expired. Please sign in again.");
  }

  const data = await request("/token/refresh/", {
    method: "POST",
    body: JSON.stringify({ refresh }),
  });

  const current = getSession() || {};
  const updated = {
    ...current,
    access: data.access || current.access || current.token,
    token: data.access || current.access || current.token,
    refresh: data.refresh || current.refresh,
  };
  writeJson(SESSION_KEY, updated);
  return updated.access;
};

export const getValidAccessToken = async () => {
  const access = getStoredToken();
  if (!access) return null;
  return access;
};

export const authenticatedRequest = async (path, options = {}) => {
  const requestOnce = async (token) => {
    const response = await fetch(`${apiConfig.baseUrl}${path}`, {
      ...options,
      headers: {
        ...buildAuthHeaders(token),
        ...(options.headers || {}),
      },
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    return { response, data };
  };

  let token = await getValidAccessToken();
  let { response, data } = await requestOnce(token);

  if (response.status === 401 && isTokenExpiredError(data)) {
    try {
      if (!refreshPromise) {
        refreshPromise = refreshAccessToken();
      }
      token = await refreshPromise;
      ({ response, data } = await requestOnce(token));
    } catch {
      logout();
      throw new Error("Session expired. Please sign in again.");
    } finally {
      refreshPromise = null;
    }
  }

  if (!response.ok) {
    const message =
      (typeof data?.detail === "string" && data.detail) ||
      (Array.isArray(data?.non_field_errors) && data.non_field_errors[0]) ||
      (data && typeof data === "object"
        ? Object.values(data).find((value) => Array.isArray(value) && value.length > 0)?.[0]
        : null) ||
      "Request failed. Please try again.";

    const error = new Error(message);
    error.status = response.status;
    error.responseData = data;
    throw error;
  }

  return data;
};
