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
};

type Employee = {
  id: string;
  firstName: string;
  lastName: string;
  employeeNumber: string;
  payFrequency?: string | null;
  terminationDate?: string | null;
  terminationReason?: string | null;
};

type ROE = {
  id: string;
  referenceNumber: string;
  issueDate: string;
  interruptionDate?: string | null;
  lastDayWorked?: string | null;
  reasonForLeaving: string;
  insurableEarnings: number | string;
  insurableHours: number | string;
  status: "DRAFT" | "GENERATED" | "SUBMITTED" | "AMENDED";
  employee: Employee;
};

const reasonOptions = [
  { value: "A00", label: "A00 — Shortage of work" },
  { value: "A01", label: "A01 — End of contract or season" },
  { value: "B00", label: "B00 — Strike or lockout" },
  { value: "D00", label: "D00 — Illness or injury" },
  { value: "E00", label: "E00 — Quit / resignation" },
  { value: "E05", label: "E05 — Voluntary retirement" },
  { value: "F00", label: "F00 — Maternity" },
  { value: "G00", label: "G00 — Mandatory retirement" },
  { value: "G07", label: "G07 — Retirement / workforce reduction" },
  { value: "H00", label: "H00 — Work-sharing" },
  { value: "J00", label: "J00 — Apprentice training" },
  { value: "K00", label: "K00 — Other" },
  { value: "M00", label: "M00 — Dismissal" },
  { value: "P00", label: "P00 — Parental" },
  { value: "Z00", label: "Z00 — Compassionate care" },
];

function money(value: number | string | null | undefined) {
  const amount = Number(value ?? 0);
  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
  }).format(Number.isFinite(amount) ? amount : 0);
}

function dateValue(value?: string | null) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString("en-CA", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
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

export default function ROEPage() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState("");
  useCompanyContext(companyId);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [roes, setRoes] = useState<ROE[]>([]);
  const [employeeId, setEmployeeId] = useState("");
  const [reasonForLeaving, setReasonForLeaving] = useState("A00");
  const [interruptionDate, setInterruptionDate] = useState("");
  const [loadingCompanies, setLoadingCompanies] = useState(true);
  const [loadingEmployees, setLoadingEmployees] = useState(false);
  const [loadingRoes, setLoadingRoes] = useState(false);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [xmlRoe, setXmlRoe] = useState<ROE | null>(null);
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

      const requestedEmployee = new URLSearchParams(window.location.search).get("employeeId");
      const requestedCompany = requestedEmployee ? new URLSearchParams(window.location.search).get("companyId") : null;
      const initialCompany = list.find(company => company.id === preferredCompanyId(list, requestedCompany));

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

  async function loadEmployees(nextCompanyId = companyId, signal?: AbortSignal) {
    if (!nextCompanyId) {
      setEmployees([]);
      return;
    }

    setLoadingEmployees(true);

    try {
      const response = await apiFetch(
        `${API_URL}/employees?companyId=${encodeURIComponent(nextCompanyId)}`,
        { headers: authHeaders(), signal },
      );
      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(messageFrom(data, "Unable to load employees."));
      }

      const list = Array.isArray(data) ? (data as Employee[]) : [];
      setEmployees(list);
      const requestedId = new URLSearchParams(window.location.search).get("employeeId");
      const requested = list.find(employee => employee.id === requestedId);
      if (requested) {
        setEmployeeId(requested.id);
        setInterruptionDate(requested.terminationDate?.slice(0, 10) || "");
        const code = requested.terminationReason?.match(/^[A-Z]\d{2}/)?.[0];
        setReasonForLeaving(reasonOptions.some(reason => reason.value === code) ? code! : "A00");
      }
    } catch (loadError) {
      if (signal?.aborted) return;
      setEmployees([]);
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load employees.",
      );
    } finally {
      if (!signal?.aborted) setLoadingEmployees(false);
    }
  }

  async function loadRoes(nextCompanyId = companyId, signal?: AbortSignal) {
    if (!nextCompanyId) {
      setRoes([]);
      return;
    }

    setLoadingRoes(true);

    try {
      const response = await apiFetch(
        `${API_URL}/roe/company/${encodeURIComponent(nextCompanyId)}`,
        { headers: authHeaders(), signal },
      );
      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(messageFrom(data, "Unable to load ROEs."));
      }

      setRoes(Array.isArray(data) ? (data as ROE[]) : []);
    } catch (loadError) {
      if (signal?.aborted) return;
      setRoes([]);
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load ROEs.",
      );
    } finally {
      if (!signal?.aborted) setLoadingRoes(false);
    }
  }

  useEffect(() => {
    loadCompanies();
  }, []);

  useEffect(() => {
    setEmployees([]); setRoes([]); setXmlRoe(null); setXmlText("");
    setEmployeeId(""); setInterruptionDate(""); setMessage(""); setError("");
    if (!companyId || !permissions.peopleRead) return;
    const controller = new AbortController();
    void loadEmployees(companyId, controller.signal);
    void loadRoes(companyId, controller.signal);
    return () => controller.abort();
  }, [companyId, permissions.peopleRead]);

  async function createRoe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!companyId || !employeeId || !reasonForLeaving || !interruptionDate) {
      setError("Choose an employee, reason for leaving, and interruption date.");
      return;
    }

    setCreating(true);
    setMessage("");
    setError("");

    try {
      const response = await apiFetch(`${API_URL}/roe`, {
        method: "POST",
        headers: authHeaders(true),
        body: JSON.stringify({
          employeeId,
          reasonForLeaving,
          interruptionDate,
        }),
      });
      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(messageFrom(data, "Unable to create the ROE draft."));
      }

      setMessage("ROE draft was created and saved to the database.");
      setEmployeeId("");
      await loadRoes(companyId);
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : "Unable to create the ROE draft.",
      );
    } finally {
      setCreating(false);
    }
  }

  async function openXml(roe: ROE) {
    setLoadingXml(true);
    setXmlRoe(roe);
    setXmlText("");
    setError("");

    try {
      const response = await apiFetch(`${API_URL}/roe/${encodeURIComponent(roe.id)}/xml`, {
        headers: authHeaders(),
      });
      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(messageFrom(data, "Unable to load ROE XML preview."));
      }

      setXmlText(
        typeof data === "object" && data !== null && "xml" in data
          ? String((data as { xml?: unknown }).xml ?? "")
          : "",
      );
    } catch (xmlError) {
      setXmlRoe(null);
      setError(
        xmlError instanceof Error
          ? xmlError.message
          : "Unable to load ROE XML preview.",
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
              EMPLOYEE RECORDS
            </p>
            <h1 className="mt-1 text-3xl font-bold">Records of Employment</h1>
            <p className="mt-2 text-sm text-slate-600">
              Thoughtful support for every stage of employment. Prepare and review your ROE drafts.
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
          <h2 className="text-lg font-semibold">Create ROE draft</h2>
          <p className="mt-1 text-sm text-slate-600">
            This stores a draft ROE. It does not submit anything to Service Canada.
          </p>

          <div className="mt-5 max-w-xl">
            <label className="block">
              <span className="mb-2 block text-sm font-medium">Company</span>
              <select
                value={companyId}
                onChange={(event) => setCompanyId(event.target.value)}
                disabled={loadingCompanies || creating || companies.length === 0}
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

            {selectedCompany && (
              <p className="mt-3 text-sm text-slate-600">
                Active company: <span className="font-semibold text-slate-800">{selectedCompany.name}</span>
              </p>
            )}
          </div>

          {!permissions.peopleWrite && companyId && <p className="mt-4 text-sm text-slate-500">Your company role can view ROE drafts. A payroll or HR manager must create them.</p>}
          <form onSubmit={createRoe} className="mt-5 grid gap-4 md:grid-cols-2">
            <label className="block">
              <span className="mb-2 block text-sm font-medium">Employee</span>
              <select
                value={employeeId}
                onChange={(event) => setEmployeeId(event.target.value)}
                disabled={!companyId || loadingEmployees}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
              >
                <option value="">
                  {loadingEmployees ? "Loading employees…" : "Choose an employee"}
                </option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.firstName} {employee.lastName} ({employee.employeeNumber})
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-2 block text-sm font-medium">Reason for leaving</span>
              <select
                value={reasonForLeaving}
                onChange={(event) => setReasonForLeaving(event.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              >
                {reasonOptions.map((reason) => (
                  <option key={reason.value} value={reason.value}>
                    {reason.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-2 block text-sm font-medium">
                First day of interruption of earnings
              </span>
              <input
                type="date"
                value={interruptionDate}
                onChange={(event) => setInterruptionDate(event.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </label>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={!permissions.peopleWrite || creating || !companyId || !employeeId || !interruptionDate}
                className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:bg-blue-300"
              >
                {creating ? "Creating…" : "Create ROE draft"}
              </button>
            </div>
          </form>
        </section>

        <section className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-lg font-semibold">Saved ROEs</h2>
            <p className="mt-1 text-sm text-slate-600">
              These ROE drafts are loaded from the payroll database.
            </p>
          </div>

          {loadingRoes ? (
            <div className="px-5 py-8 text-sm text-slate-600">Loading ROEs…</div>
          ) : roes.length === 0 ? (
            <div className="px-5 py-8 text-sm text-slate-600">
              No ROEs are saved for this company yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Employee</th>
                    <th className="px-5 py-3">Reference</th>
                    <th className="px-5 py-3">Reason</th>
                    <th className="px-5 py-3">Interruption</th>
                    <th className="px-5 py-3">Insurable hours</th>
                    <th className="px-5 py-3">Insurable earnings</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {roes.map((roe) => (
                    <tr key={roe.id}>
                      <td className="px-5 py-4">
                        <div className="font-medium">
                          {roe.employee.firstName} {roe.employee.lastName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {roe.employee.employeeNumber}
                        </div>
                      </td>
                      <td className="px-5 py-4 font-mono text-xs">{roe.referenceNumber}</td>
                      <td className="px-5 py-4">{roe.reasonForLeaving}</td>
                      <td className="px-5 py-4">{dateValue(roe.interruptionDate)}</td>
                      <td className="px-5 py-4">{Number(roe.insurableHours ?? 0).toFixed(2)}</td>
                      <td className="px-5 py-4">{money(roe.insurableEarnings)}</td>
                      <td className="px-5 py-4">
                        <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
                          {roe.status}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <button
                          type="button"
                          onClick={() => openXml(roe)}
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

        {xmlRoe && (
          <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold">Development XML preview</h2>
                <p className="mt-1 text-sm text-slate-600">
                  {xmlRoe.employee.firstName} {xmlRoe.employee.lastName} · {xmlRoe.referenceNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setXmlRoe(null);
                  setXmlText("");
                }}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50"
              >
                Close
              </button>
            </div>

            <p className="mt-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
              This is a development preview only. It is not an ROE Web submission or proof of Service Canada filing.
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
