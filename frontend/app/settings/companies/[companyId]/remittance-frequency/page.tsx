"use client";

import { companyPermissions, type CompanyAccess } from "@/lib/company";

import { useCompanyContext } from "@/lib/workspace";

import { apiFetch } from "@/lib/api";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

const API = "/api";

type Company = CompanyAccess & {
  id: string;
  name: string;
  remittanceFrequency?: "MONTHLY" | "QUARTERLY" | null;
};

function errorMessage(data: unknown, fallback: string) {
  if (typeof data === "object" && data !== null && "message" in data) {
    const value = (data as { message?: unknown }).message;
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return value.join(", ");
  }
  return fallback;
}

export default function RemittanceFrequencyPage() {
  const params = useParams();
  const paramCompanyId = params.companyId;
  const companyId = Array.isArray(paramCompanyId)
    ? paramCompanyId[0]
    : String(paramCompanyId || "");
  useCompanyContext(companyId);

  const [companies, setCompanies] = useState<Company[]>([]);
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [draftFrequency, setDraftFrequency] = useState<"MONTHLY" | "QUARTERLY">("MONTHLY");

  function getHeaders(): Record<string, string> {
    const token = localStorage.getItem("accessToken");
    return token ? { Authorization: "Bearer " + token } : {};
  }

  const canEdit = companyPermissions(company || undefined).manageCompany;

  async function loadCompany(signal?: AbortSignal) {
    if (!companyId) return;
    setLoading(true);
    setError("");
    try {
      const [response, listResponse] = await Promise.all([
        apiFetch(API + "/companies/" + encodeURIComponent(companyId), { headers: getHeaders(), signal }),
        apiFetch(API + "/companies", { headers: getHeaders(), signal }),
      ]);
      const data: unknown = await response.json();
      setCompanies(await listResponse.json());
      if (!response.ok) {
        throw new Error(errorMessage(data, "Unable to load company"));
      }
      setCompany(data as Company);
      if ((data as Company).remittanceFrequency === "QUARTERLY") {
        setDraftFrequency("QUARTERLY");
      } else {
        setDraftFrequency("MONTHLY");
      }
    } catch (pageError) {
      if (signal?.aborted) return;
      setError(pageError instanceof Error ? pageError.message : "Unable to load company");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    setCompany(null); setMessage("");
    void loadCompany(controller.signal);
    return () => controller.abort();
  }, [companyId]);

  async function saveFrequency(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!companyId || !canEdit) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const response = await apiFetch(
        API + "/companies/" + encodeURIComponent(companyId) + "/remittance-frequency",
        {
          method: "PATCH",
          headers: {
            ...getHeaders(),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            remittanceFrequency: draftFrequency,
          }),
        }
      );

      const data: unknown = await response.json();
      if (!response.ok) {
        throw new Error(errorMessage(data, "Unable to update remittance frequency"));
      }

      setMessage("Remittance frequency updated successfully.");
      await loadCompany();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to update remittance frequency");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-100 text-slate-900 p-6">
        <p className="text-slate-600">Loading remittance frequency settings...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900">
      <header className="page-toolbar">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div>
            <a href="/dashboard" className="text-2xl font-bold text-blue-700">
              Company settings
            </a>
            <p className="text-sm text-slate-500">Remittance frequency</p>
          </div>
          <div className="flex items-center gap-3">
            <label className="text-sm text-slate-600">
              Company
              <select
                value={companyId}
                disabled={saving}
                onChange={(event) => {
                  if (event.target.value) {
                    window.location.href =
                      "/settings/companies/" + event.target.value + "/remittance-frequency";
                  }
                }}
                className="ml-2 rounded-lg border px-3 py-2 text-slate-900"
              >
                <option value="">Select company</option>
                {companies.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl p-6">
        <a
          href="/dashboard"
          className="text-sm font-medium text-blue-700 hover:underline"
        >
          Back to dashboard
        </a>

        <h1 className="mt-3 text-3xl font-bold">Remittance frequency</h1>
        <p className="mt-2 text-slate-600">
          Configure how often {company?.name ?? "this company"} must remit source deductions to the CRA.
        </p>

        {error && (
          <div className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
            {error}
          </div>
        )}

        {message && (
          <div className="mt-5 rounded-lg border border-green-200 bg-green-50 p-4 text-green-800">
            {message}
          </div>
        )}

        <section className="mt-8 rounded-xl bg-white p-6 shadow-sm">
          <h2 className="text-xl font-bold">CRA remittance schedule</h2>
          <p className="mt-1 text-sm text-slate-500">
            This setting determines how your withheld deductions are grouped for remittance.
            It does not change how individual pay runs are calculated.
          </p>

          {company && !canEdit && <p className="mt-4 text-sm text-slate-500">Only a company owner can change this schedule.</p>}
          <form onSubmit={saveFrequency} className="mt-6 grid gap-4 md:grid-cols-2">
            <label className="flex items-center gap-3 rounded-lg border p-4">
              <input
                type="radio"
                disabled={!canEdit || saving}
                name="remittanceFrequency"
                value="MONTHLY"
                checked={draftFrequency === "MONTHLY"}
                onChange={() => setDraftFrequency("MONTHLY")}
                className="h-4 w-4"
              />
              <div>
                <p className="font-semibold">Monthly</p>
                <p className="text-sm text-slate-600">
                  Remit all deductions withheld in a calendar month by the 15th of the following month.
                </p>
              </div>
            </label>

            <label className="flex items-center gap-3 rounded-lg border p-4">
              <input
                type="radio"
                disabled={!canEdit || saving}
                name="remittanceFrequency"
                value="QUARTERLY"
                checked={draftFrequency === "QUARTERLY"}
                onChange={() => setDraftFrequency("QUARTERLY")}
                className="h-4 w-4"
              />
              <div>
                <p className="font-semibold">Quarterly</p>
                <p className="text-sm text-slate-600">
                  Remit all deductions withheld in a calendar quarter by the 15th day after the quarter ends.
                </p>
              </div>
            </label>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={saving || !canEdit}
                className="rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white disabled:bg-slate-400"
              >
                {saving ? "Saving..." : "Save remittance frequency"}
              </button>
            </div>
          </form>
        </section>
      </section>
    </main>
  );
}
