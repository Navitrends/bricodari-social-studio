const TOKEN_KEY = "bss_token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export async function api(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`/api${path}`, { ...options, headers });
  if (res.status === 204) return null;

  let data = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { detail: text };
    }
  }

  if (!res.ok) {
    if (res.status === 401) {
      setToken("");
      window.dispatchEvent(new Event("bss:logout"));
    }
    const detail = data?.detail;
    const message =
      typeof detail === "string"
        ? detail
        : Array.isArray(detail)
          ? detail
              .map((d) => {
                const loc = Array.isArray(d.loc) ? d.loc.filter((x) => x !== "body").join(".") : "";
                const msg = d.msg || JSON.stringify(d);
                return loc ? `${loc}: ${msg}` : msg;
              })
              .join(" · ")
          : `Erreur ${res.status}`;
    throw new Error(message);
  }
  return data;
}
