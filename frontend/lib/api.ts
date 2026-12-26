import { AUTH_NOTICE_KEY, authNotice } from './auth-notice';

export function apiError(data: unknown, fallback: string): string {
  if (typeof data !== "object" || data === null || !("message" in data)) return fallback;
  const message = (data as { message?: unknown }).message;
  return Array.isArray(message) ? message.join(", ") : typeof message === "string" ? message : fallback;
}

export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (response.status === 401 && typeof window !== "undefined") {
    const body: unknown = await response.clone().json().catch(() => null);
    const notice = authNotice(body);
    localStorage.removeItem("accessToken"); localStorage.removeItem("payrollUser");
    sessionStorage.removeItem('engrave.activeCompanyId');
    if (notice) sessionStorage.setItem(AUTH_NOTICE_KEY, notice);
    window.location.assign("/");
  }
  if (response.status === 403 && typeof window !== "undefined") {
    const body = await response.clone().json().catch(() => null);
    if (apiError(body, "").includes("temporary password")) window.location.assign("/change-password");
  }
  if (!response.ok) {
    const body: unknown = await response.clone().json().catch(() => null);
    throw new Error(apiError(body, `Request failed (${response.status})`));
  }
  return response;
}
