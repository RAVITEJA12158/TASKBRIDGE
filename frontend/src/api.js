// Accept either an API origin or an origin ending in /api. This keeps the
// client from accidentally requesting /api/api/... when deployed settings
// include the API prefix.
export const API_BASE_URL = (import.meta.env.VITE_API_URL || "")
  .replace(/\/+$/, "")
  .replace(/\/api$/i, "");

let token = localStorage.getItem("tb_token");

export const getToken = () => token;
export const setToken = (t) => {
  token = t;
  if (t) localStorage.setItem("tb_token", t);
  else localStorage.removeItem("tb_token");
};

export async function api(path, { method = "GET", body, form } = {}) {
  let res;
  try {
    res = await fetch(`${API_BASE_URL}/api${path}`, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
      body: form || (body ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new Error("Can’t reach TaskBridge’s API. Start the backend and check VITE_API_URL if it runs on another address.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.headers.get("content-type")?.includes("application/json")) {
    throw new Error("TaskBridge received a page instead of an API response. Check that VITE_API_URL points to the backend origin.");
  }
  if (!res.ok) throw Object.assign(new Error(data.error || "Something went wrong"), { status: res.status });
  return data;
}

export async function apiFile(path) {
  const res = await fetch(`${API_BASE_URL}/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Could not open this file");
  }
  return res.blob();
}

export const inr = (paise) => "₹" + (paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
export const fileUrl = (id, download = false) => `${API_BASE_URL}/api/jobs/files/${id}?token=${encodeURIComponent(token || "")}${download ? "&download=1" : ""}`;
export const kb = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.ceil(n / 1024) + " KB");
export const day = (d) => new Date(d).toLocaleDateString();
