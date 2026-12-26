"use client";
import { FormEvent, useState } from "react";
import AuthShell from "@/components/auth-shell";
import { Icon } from "@/components/icon";
import { apiError } from "@/lib/api";
export default function ChangePasswordPage() {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (form.get("newPassword") !== form.get("confirmPassword")) { setError("Passwords do not match"); return; }
    setSaving(true); setError("");
    try {
      const response = await fetch("/api/auth/change-password", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("accessToken") || ""}` }, body: JSON.stringify({ currentPassword: form.get("currentPassword"), newPassword: form.get("newPassword") }) });
      const data = await response.json();
      if (!response.ok) throw new Error(apiError(data, "Unable to change password"));
      localStorage.setItem("accessToken", data.accessToken); localStorage.setItem("payrollUser", JSON.stringify(data.user));
      window.location.href = data.user?.role === "PLATFORM_ADMIN" ? "/admin/workspaces" : data.user?.role === "EMPLOYEE_SELF_SERVICE" ? "/employee/payslips" : "/dashboard";
    } catch (error) { setError(error instanceof Error ? error.message : "Unable to change password"); } finally { setSaving(false); }
  }
  return <AuthShell><div className="auth-form-heading"><span className="auth-form-kicker">A LITTLE EXTRA PEACE OF MIND</span><h2>A fresh start<span>.</span></h2><p>Choose a new password to keep your workspace yours.</p></div>{error && <p role="alert" className="ep-alert ep-alert-error">{error}</p>}<form onSubmit={save} className="auth-form"><label className="ep-field"><span>Current password</span><input name="currentPassword" type="password" required maxLength={72} autoComplete="current-password" placeholder="Your current password"/></label><label className="ep-field"><span>New password</span><input name="newPassword" type="password" required minLength={12} maxLength={72} autoComplete="new-password" placeholder="At least 12 characters"/></label><label className="ep-field"><span>Confirm new password</span><input name="confirmPassword" type="password" required minLength={12} maxLength={72} autoComplete="new-password" placeholder="Once more, please"/></label><button disabled={saving} className="ep-button ep-button-primary auth-submit">{saving ? "Saving…" : "Change password"}<Icon name="arrow" size={17}/></button></form></AuthShell>;
}
