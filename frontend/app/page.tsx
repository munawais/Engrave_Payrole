"use client";

import AuthShell from "@/components/auth-shell";
import { Icon } from "@/components/icon";
import { FormEvent, useEffect, useState } from "react";
import { AUTH_NOTICE_KEY, authNotice } from '@/lib/auth-notice';

const API_URL = "/api";

function errorMessage(payload: unknown, fallback: string) {
  if (typeof payload === "object" && payload !== null && "message" in payload) {
    const value = (payload as { message?: unknown }).message;

    if (Array.isArray(value)) {
      return value.join(", ");
    }

    if (typeof value === "string") {
      return value;
    }
  }

  return fallback;
}

export default function LoginPage() {
  const [hydrated, setHydrated] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setHydrated(true);
    const notice = sessionStorage.getItem(AUTH_NOTICE_KEY);
    if (notice) { setError(notice); sessionStorage.removeItem(AUTH_NOTICE_KEY); }
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hydrated || loading) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") || "");
    const password = String(form.get("password") || "");
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const data: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const notice = authNotice(data);
        if (notice) {
          localStorage.removeItem('accessToken'); localStorage.removeItem('payrollUser');
          sessionStorage.removeItem('engrave.activeCompanyId');
        }
        throw new Error(errorMessage(data, "Invalid email or password."));
      }

      const result = data as {
        accessToken?: unknown;
        user?: unknown;
      };

      if (typeof result.accessToken !== "string" || !result.accessToken) {
        throw new Error("The server did not return a valid access token.");
      }

      localStorage.setItem("accessToken", result.accessToken);
      localStorage.setItem("payrollUser", JSON.stringify(result.user || {}));

      sessionStorage.removeItem("engrave.activeCompanyId");
      const user = result.user as { mustChangePassword?: boolean; role?: string } | undefined;
      window.location.href = user?.mustChangePassword ? "/change-password" : user?.role === "PLATFORM_ADMIN" ? "/admin/workspaces" : user?.role === "EMPLOYEE_SELF_SERVICE" ? "/employee/payslips" : "/dashboard";
    } catch (loginError) {
      setError(
        loginError instanceof Error
          ? loginError.message
          : "Unable to connect to the payroll server."
      );
    } finally {
      setLoading(false);
    }
  }

  return <AuthShell>
    <div className="auth-form-heading"><span className="auth-form-kicker">YOUR NEXT GREAT PAYDAY STARTS HERE</span><h2>Welcome back<span>.</span></h2><p>A fresh start to a smoother workday.<br/>Sign in to your Engrave On Payrole workspace.</p></div>
    {error && <div role="alert" className="ep-alert ep-alert-error">{error}</div>}
    <form onSubmit={handleSubmit} method="post" action="/api/auth/login" className="auth-form">
      <label className="ep-field" htmlFor="email"><span>Work email</span><div className="input-with-icon"><Icon name="mail" size={18}/><input id="email" name="email" type="email" required defaultValue="" placeholder="you@company.com" autoComplete="email"/></div></label>
      <label className="ep-field" htmlFor="password"><span>Password</span><div className="input-with-icon"><Icon name="lock" size={18}/><input id="password" name="password" type={showPassword ? "text" : "password"} required defaultValue="" placeholder="Enter your password" autoComplete="current-password"/><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} className="input-eye" aria-pressed={showPassword} disabled={!hydrated} onClick={() => setShowPassword(!showPassword)}><Icon name={showPassword ? "eye-off" : "eye"} size={18}/></button></div></label>
      <div className="auth-form-note"><Icon name="shield" size={15}/>A private space for your people and payroll.</div>
      <button type="submit" className="ep-button ep-button-primary auth-submit" disabled={loading || !hydrated}>{!hydrated ? "Preparing sign-in…" : loading ? <><span className="button-spinner"/>Signing you in…</> : <>Sign in<Icon name="arrow" size={18}/></>}</button>
      <noscript><p role="alert" className="ep-alert ep-alert-error">Enable JavaScript in your browser to sign in.</p></noscript>
    </form>
    <p className="auth-access-note"><Icon name="building" size={16}/><span>Need access? Your administrator creates your workspace and provides your sign-in details.</span></p>
  </AuthShell>;
}
