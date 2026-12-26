"use client";

import { FormEvent, useState } from "react";

const API_URL = "http://localhost:3001/api";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          Array.isArray(data.message)
            ? data.message.join(", ")
            : data.message || "Invalid email or password.",
        );
      }

      localStorage.setItem("accessToken", data.accessToken);
      localStorage.setItem("payrollUser", JSON.stringify(data.user));

      window.location.href = "/dashboard";
    } catch (loginError) {
      setError(
        loginError instanceof Error
          ? loginError.message
          : "Unable to connect to the payroll server.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <div className="grid min-h-screen lg:grid-cols-2">
        <section className="hidden flex-col justify-between bg-blue-700 p-12 lg:flex">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-xl font-bold text-blue-700">
                P
              </div>
              <span className="text-2xl font-semibold">PayrollCloud</span>
            </div>

            <h1 className="mt-16 max-w-lg text-5xl font-bold leading-tight">
              Canadian payroll made simple.
            </h1>

            <p className="mt-6 max-w-md text-lg leading-8 text-blue-100">
              Manage companies, employees, pay runs, remittances, T4s, and
              ROEs from one secure workspace.
            </p>
          </div>

          <p className="text-sm text-blue-200">
            Secure payroll management for Canadian businesses
          </p>
        </section>

        <section className="flex items-center justify-center bg-slate-100 px-6 py-12 text-slate-900">
          <div className="w-full max-w-md">
            <div className="rounded-2xl bg-white p-8 shadow-xl">
              <h2 className="text-3xl font-bold">Welcome back</h2>
              <p className="mt-2 text-slate-500">
                Sign in to manage your payroll.
              </p>

              {error && (
                <div className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-8 space-y-5">
                <div>
                  <label
                    htmlFor="email"
                    className="mb-2 block text-sm font-medium"
                  >
                    Email address
                  </label>
                  <input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@company.com"
                    className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="password"
                    className="mb-2 block text-sm font-medium"
                  >
                    Password
                  </label>
                  <input
                    id="password"
                    type="password"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-lg bg-blue-700 px-4 py-3 font-semibold text-white hover:bg-blue-800 disabled:bg-blue-400"
                >
                  {loading ? "Signing in..." : "Sign in"}
                </button>
              </form>

              <p className="mt-6 text-center text-sm text-slate-500">
                PayrollCloud local development
              </p>
            </div>

            <p className="mt-6 text-center text-xs text-slate-500">
              © 2026 PayrollCloud
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}