"use client";
import { useEffect, useMemo, useSyncExternalStore } from "react";

export type WorkspaceUser = { id?: string; firstName?: string; lastName?: string; email?: string; role?: string };
const subscribe = (notify: () => void) => { window.addEventListener("storage", notify); window.addEventListener("engrave-user", notify); return () => { window.removeEventListener("storage", notify); window.removeEventListener("engrave-user", notify); }; };
export function useWorkspaceUser(): WorkspaceUser {
  const value = useSyncExternalStore(subscribe, () => localStorage.getItem("payrollUser") || "", () => "");
  return useMemo(() => { try { return JSON.parse(value) || {}; } catch { return {}; } }, [value]);
}
export function saveWorkspaceSession(session: {accessToken: string; user: WorkspaceUser}) {
  localStorage.setItem("accessToken", session.accessToken); localStorage.setItem("payrollUser", JSON.stringify(session.user));
  window.dispatchEvent(new Event("engrave-user"));
}
export function useCompanyContext(companyId?: string) {
  useEffect(() => {
    if (!companyId) return;
    sessionStorage.setItem("engrave.activeCompanyId", companyId);
    window.dispatchEvent(new CustomEvent("engrave-company", { detail: companyId }));
  }, [companyId]);
}
export function signOut() {
  localStorage.removeItem("accessToken"); localStorage.removeItem("payrollUser");
  sessionStorage.clear(); window.location.assign("/");
}
