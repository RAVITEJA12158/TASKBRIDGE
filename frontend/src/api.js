let token = localStorage.getItem("tb_token");

export const getToken = () => token;
export const setToken = (t) => {
  token = t;
  if (t) localStorage.setItem("tb_token", t);
  else localStorage.removeItem("tb_token");
};

export async function api(path, { method = "GET", body, form } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: form || (body ? JSON.stringify(body) : undefined),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong");
  return data;
}

export async function apiFile(path) {
  const res = await fetch(`/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Could not open this file");
  }
  return res.blob();
}

export const inr = (paise) => "₹" + (paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
export const fileUrl = (id, download = false) => `/api/jobs/files/${id}?token=${encodeURIComponent(token || "")}${download ? "&download=1" : ""}`;
export const kb = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.ceil(n / 1024) + " KB");
export const day = (d) => new Date(d).toLocaleDateString();
