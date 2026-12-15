const BASE = (import.meta.env.VITE_API_URL || "http://localhost:8002").replace(/\/$/, "");

async function request(path, options = {}) {
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(sessionStorage.getItem("careboard_token") ? { Authorization: `Bearer ${sessionStorage.getItem("careboard_token")}` } : {}),
        ...options.headers,
      },
    });
  } catch {
    throw { message: "Cannot reach the server. Check your connection and try again.", errors: {} };
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith("/api/auth/")) {
    const role = sessionStorage.getItem("careboard_role");
    sessionStorage.clear();
    window.location.assign(role === "patient" ? "/patient-login" : "/admin-login");
  }
  if (!res.ok) {
    const message = data.message || (res.status === 404 && path.startsWith("/api/auth/")
      ? "The backend needs to be restarted from the updated project before sign-in can work."
      : data.detail || (res.status >= 500 ? `Server error (${res.status}). Check the backend logs and environment settings.` : "Something went wrong."));
    throw { message, errors: data.errors || {} };
  }
  return data;
}

export const api = {
  login: (body) => request("/api/auth/login", { method: "POST", body: JSON.stringify(body) }),
  register: (body) => request("/api/auth/register", { method: "POST", body: JSON.stringify(body) }),
  registerAdmin: (body) => request("/api/auth/register-admin", { method: "POST", body: JSON.stringify(body) }),
  requestInitialAdminCode: () => request("/api/auth/initial-admin-invitation", { method: "POST" }),
  inviteStaff: (body) => request("/api/admin/staff-invitations", { method: "POST", body: JSON.stringify(body) }),
  me: () => request("/api/auth/me"),
  myRecord: () => request("/api/patients/mine"),
  patientAccounts: () => request("/api/admin/patient-accounts"),
  linkPatient: (body) => request("/api/admin/patient-links", { method: "POST", body: JSON.stringify(body) }),
  options: () => request("/api/options"),
  list: (filters) => {
    const p = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => v && p.set(k, v));
    return request(`/api/patients?${p}`);
  },
  create: (body) => request("/api/patients", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) => request(`/api/patients/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  discharge: (id) => request(`/api/patients/${id}/discharge`, { method: "PATCH" }),
  remove: (id) => request(`/api/patients/${id}`, { method: "DELETE" }),
};
