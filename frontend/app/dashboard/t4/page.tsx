"use client";

import { companyPermissions, preferredCompanyId, type CompanyAccess } from "@/lib/company";

import { useCompanyContext } from "@/lib/workspace";

import { apiFetch } from "@/lib/api";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";

const API_URL = "/api";

type Company = CompanyAccess & {
  id: string;
  name: string;
  legalName?: string | null;
  craPayrollAccount?: string | null;
};

type Employee = {
  id: string;
  firstName: string;
  lastName: string;
  employeeNumber: string;
};

type T4Slip = {
  id: string;
  year: number;
  employmentIncome: number | string;
  cppContributions: number | string;
  cpp2Contributions: number | string;
  eiPremiums: number | string;
  incomeTaxDeducted: number | string;
  cppPensionableEarnings: number | string;
  cpp2PensionableEarnings: number | string;
  eiInsurableEarnings: number | string;
  status: "DRAFT" | "GENERATED" | "FILED" | "AMENDED";
  employee: Employee;
};

function money(value: number | string | null | undefined) {
  const amount = Number(value ?? 0);
  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
  }).format(Number.isFinite(amount) ? amount : 0);
}

function messageFrom(data: unknown, fallback: string) {
  if (
    typeof data === "object" &&
    data !== null &&
    "message" in data
  ) {
    const message = (data as { message?: unknown }).message;
    if (Array.isArray(message)) return message.join(", ");
    if (typeof message === "string") return message;
  }
  return fallback;
}

export default function T4Page() {
  const currentYear = new Date().getFullYear();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState("");
  useCompanyContext(companyId);
  const [year, setYear] = useState(String(currentYear));
  const [slips, setSlips] = useState<T4Slip[]>([]);
  const [loadingCompanies, setLoadingCompanies] = useState(true);
  const [loadingSlips, setLoadingSlips] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [xmlSlip, setXmlSlip] = useState<T4Slip | null>(null);
  const [xmlText, setXmlText] = useState("");
  const [loadingXml, setLoadingXml] = useState(false);

  const selectedCompany = useMemo(
    () => companies.find((company) => company.id === companyId) ?? null,
    [companies, companyId],
  );

  const permissions = companyPermissions(selectedCompany || undefined);

  function authHeaders(json = false) {
    const token = localStorage.getItem("accessToken");
    return {
      ...(json ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }

  async function readJson(response: Response) {
    const text = await response.text();
    if (!text) return null;

    try {
      return JSON.parse(text);
    } catch {
      return { message: text };
    }
  }

  async function loadCompanies() {
    setLoadingCompanies(true);
    setError("");

    try {
      const response = await apiFetch(`${API_URL}/companies`, {
        headers: authHeaders(),
      });
      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(messageFrom(data, "Unable to load companies."));
      }

      const list = Array.isArray(data) ? (data as Company[]) : [];
      setCompanies(list);

      const initialCompany = list.find(company => company.id === preferredCompanyId(list));

      if (initialCompany) {
        setCompanyId(initialCompany.id);
      }
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load companies.",
      );
    } finally {
      setLoadingCompanies(false);
    }
  }

  async function loadSlips(nextCompanyId = companyId, nextYear = year, signal?: AbortSignal) {
    if (!nextCompanyId || !nextYear) {
      setSlips([]);
      return;
    }

    setLoadingSlips(true);
    setError("");

    try {
      const response = await apiFetch(
        `${API_URL}/t4/company/${encodeURIComponent(nextCompanyId)}/${encodeURIComponent(nextYear)}`,
        { headers: authHeaders(), signal },
      );
      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(messageFrom(data, "Unable to load T4 slips."));
      }

      setSlips(Array.isArray(data) ? (data as T4Slip[]) : []);
    } catch (loadError) {
      if (signal?.aborted) return;
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load T4 slips.",
      );
      setSlips([]);
    } finally {
      if (!signal?.aborted) setLoadingSlips(false);
    }
  }

  useEffect(() => {
    loadCompanies();
  }, []);

  useEffect(() => {
    setSlips([]); setXmlSlip(null); setXmlText(""); setMessage("");
    if (!companyId || !permissions.payrollRead) return;
    const controller = new AbortController();
    void loadSlips(companyId, year, controller.signal);
    return () => controller.abort();
  }, [companyId, year, permissions.payrollRead]);

  async function generateDrafts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const yearNumber = Number(year);
    if (!companyId) {
      setError("Choose a company first.");
      return;
    }

    if (!Number.isInteger(yearNumber) || yearNumber < 2000 || yearNumber > 2100) {
      setError("Enter a valid tax year.");
      return;
    }

    setGenerating(true);
    setMessage("");
    setError("");

    try {
      const response = await apiFetch(
        `${API_URL}/t4/generate/${encodeURIComponent(companyId)}/${yearNumber}`,
        {
          method: "POST",
          headers: authHeaders(),
        },
      );
      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(
          messageFrom(
            data,
            "Unable to generate T4 drafts. Ensure finalized payroll exists for this year.",
          ),
        );
      }

      const created = Array.isArray(data) ? data.length : 0;
      setMessage(
        created === 1
          ? "One T4 draft was generated or updated and saved to the database."
          : `${created} T4 drafts were generated or updated and saved to the database.`,
      );
      await loadSlips(companyId, year);
    } catch (generateError) {
      setError(
        generateError instanceof Error
          ? generateError.message
          : "Unable to generate T4 drafts.",
      );
    } finally {
      setGenerating(false);
    }
  }

  async function openXml(slip: T4Slip) {
    setLoadingXml(true);
    setXmlSlip(slip);
    setXmlText("");
    setError("");

    try {
      const response = await apiFetch(`${API_URL}/t4/${encodeURIComponent(slip.id)}/xml`, {
        headers: authHeaders(),
      });
      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(messageFrom(data, "Unable to load T4 XML preview."));
      }

      setXmlText(
        typeof data === "object" && data !== null && "xml" in data
          ? String((data as { xml?: unknown }).xml ?? "")
          : "",
      );
    } catch (xmlError) {
      setXmlSlip(null);
      setError(
        xmlError instanceof Error
          ? xmlError.message
          : "Unable to load T4 XML preview.",
      );
    } finally {
      setLoadingXml(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-6 text-slate-900 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">
              YEAR-END WORKSPACE
            </p>
            <h1 className="mt-1 text-3xl font-bold">T4 slips</h1>
            <p className="mt-2 text-sm text-slate-600">
              Bring your year-end paperwork into focus. Prepare and review your T4 drafts.
            </p>
          </div>

          <Link
            href="/dashboard"
            className="inline-flex w-fit items-center rounded-lg bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-900"
          >
            Back to dashboard
          </Link>
        </div>

        {message && (
          <div className="mb-5 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
            {message}
          </div>
        )}

        {error && (
          <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">T4 workspace</h2>
          <p className="mt-1 text-sm text-slate-600">
            Select a company and tax year. Generating a draft creates or updates one saved T4 slip per employee with eligible payroll.
          </p>

          <form
            onSubmit={generateDrafts}
            className="mt-5 grid gap-4 md:grid-cols-[minmax(0,1fr)_180px_auto]"
          >
            <label className="block">
              <span className="mb-2 block text-sm font-medium">Company</span>
              <select
                value={companyId}
                onChange={(event) => setCompanyId(event.target.value)}
                disabled={loadingCompanies || generating || companies.length === 0}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
              >
                <option value="">
                  {loadingCompanies ? "Loading companies…" : "Choose a company"}
                </option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-2 block text-sm font-medium">Tax year</span>
              <input
                type="number"
                min="2000"
                max="2100"
                value={year}
                onChange={(event) => setYear(event.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </label>

            <button
              type="submit"
              disabled={!permissions.approvePayroll || generating || !companyId}
              className="mt-7 h-fit rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:bg-blue-300"
            >
              {generating ? "Generating…" : "Generate T4 drafts"}
            </button>
          </form>

          {selectedCompany && (
            <p className="mt-4 text-sm text-slate-600">
              Active company: <span className="font-semibold text-slate-800">{selectedCompany.name}</span>
            </p>
          )}
        </section>

        <section className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-lg font-semibold">Saved T4 slips</h2>
            <p className="mt-1 text-sm text-slate-600">
              All your saved T4 slips, together in one place.
            </p>
          </div>

          {loadingSlips ? (
            <div className="px-5 py-8 text-sm text-slate-600">Loading T4 slips…</div>
          ) : slips.length === 0 ? (
            <div className="px-5 py-8 text-sm text-slate-600">
              No T4 slips are saved for this company and year yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Employee</th>
                    <th className="px-5 py-3">Employment income</th>
                    <th className="px-5 py-3">CPP / CPP2</th>
                    <th className="px-5 py-3">EI</th>
                    <th className="px-5 py-3">Income tax</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {slips.map((slip) => (
                    <tr key={slip.id}>
                      <td className="px-5 py-4">
                        <div className="font-medium">
                          {slip.employee.firstName} {slip.employee.lastName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {slip.employee.employeeNumber}
                        </div>
                      </td>
                      <td className="px-5 py-4">{money(slip.employmentIncome)}</td>
                      <td className="px-5 py-4">
                        {money(slip.cppContributions)}
                        <span className="block text-xs text-slate-500">
                          CPP2: {money(slip.cpp2Contributions)}
                        </span>
                      </td>
                      <td className="px-5 py-4">{money(slip.eiPremiums)}</td>
                      <td className="px-5 py-4">{money(slip.incomeTaxDeducted)}</td>
                      <td className="px-5 py-4">
                        <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
                          {slip.status}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <button
                          type="button"
                          onClick={() => openXml(slip)}
                          className="rounded-lg border border-blue-300 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                        >
                          Preview XML
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {xmlSlip && (
          <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold">Development XML preview</h2>
                <p className="mt-1 text-sm text-slate-600">
                  {xmlSlip.employee.firstName} {xmlSlip.employee.lastName} · {xmlSlip.year}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setXmlSlip(null);
                  setXmlText("");
                }}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50"
              >
                Close
              </button>
            </div>

            <p className="mt-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
              This is a development preview only. It is not a CRA filing submission.
            </p>

            <pre className="mt-4 max-h-96 overflow-auto rounded-lg bg-slate-950 p-4 text-xs leading-6 text-slate-100">
              {loadingXml ? "Loading XML…" : xmlText}
            </pre>
          </section>
        )}
      </div>
    </main>
  );
}
