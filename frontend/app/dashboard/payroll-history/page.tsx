"use client";

import { preferredCompanyId, type CompanyAccess } from "@/lib/company";

import { useCompanyContext } from "@/lib/workspace";

import { apiFetch } from "@/lib/api";

import { useEffect, useMemo, useState } from "react";

const API = "/api";

type Company = CompanyAccess & {
  id: string;
  name: string;
};

type Employee = {
  employeeNumber?: string;
  firstName?: string;
  lastName?: string;
};

type Line = {
  id?: string;
  employeeId?: string;
  grossPay?: number | string;
  totalDeductions?: number | string;
  netPay?: number | string;
  employee?: Employee;
};

type Run = {
  id: string;
  name?: string;
  payPeriodStart: string;
  payPeriodEnd: string;
  payDate: string;
  frequency: string;
  status?: string;
  lines?: Line[];
  payRunLines?: Line[];
  company?: Company;
  employeeCount?: number;
  totalGross?: number | string;
  totalDeductions?: number | string;
  totalNet?: number | string;
  payslipsRestricted?: boolean;
};

function dateValue(value?: string | null) {
  return value ? value.slice(0, 10) : "-";
}

function money(value?: number | string) {
  return Number(value || 0).toLocaleString("en-CA", {
    style: "currency",
    currency: "CAD",
  });
}

function frequencyLabel(value?: string) {
  return String(value || "")
    .toLowerCase()
    .replaceAll("_", "-")
    .replace(/^./, (letter) => letter.toUpperCase());
}

function displayRunName(run: Run, companyName?: string) {
  const company = companyName || run.company?.name || "Company";
  const frequency = frequencyLabel(run.frequency);
  const start = dateValue(run.payPeriodStart);
  const end = dateValue(run.payPeriodEnd);

  if (start !== "-" && end !== "-") {
    return `${company} - ${frequency} ${start} - ${end}`;
  }

  return run.name || "Pay run";
}

function headers() {
  return {
    Authorization: `Bearer ${
      typeof window === "undefined"
        ? ""
        : localStorage.getItem("accessToken") || ""
    }`,
  };
}

export default function PayrollHistoryPage() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState("");
  useCompanyContext(companyId);
  const [runs, setRuns] = useState<Run[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!localStorage.getItem("accessToken")) {
      window.location.href = "/";
      return;
    }

    apiFetch(`${API}/companies`, { headers: headers() })
      .then((response) => response.json())
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        setCompanies(list);
        if (list.length) {
          setCompanyId(preferredCompanyId(list));
        }
      })
      .catch(() => setError("Unable to load companies."));
  }, []);

  useEffect(() => {
    if (!companyId) return;

    const controller = new AbortController();
    setRuns([]); setLoading(true);
    setError("");

    apiFetch(`${API}/pay-runs?companyId=${encodeURIComponent(companyId)}&includeSamples=true`, {
      headers: headers(), signal: controller.signal,
    })
      .then((response) => response.json())
      .then((data) => setRuns(Array.isArray(data) ? data : []))
      .catch(() => { if (!controller.signal.aborted) setError("Unable to load payroll history."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [companyId]);

  const selectedCompany = companies.find((company) => company.id === companyId);
  const hasSamples = runs.some((run) => run.status === "SAMPLE");

  const visibleRuns = useMemo(() => {
    const query = search.trim().toLowerCase();

    return runs.filter((run) => {
      const matchesStatus =
        status === "ALL" ||
        String(run.status || "").toUpperCase() === status;

      const lines = run.lines || run.payRunLines || [];

      const employees = lines
        .map(
          (line) =>
            `${line.employee?.firstName || ""} ${
              line.employee?.lastName || ""
            } ${line.employee?.employeeNumber || ""}`
        )
        .join(" ")
        .toLowerCase();

      const displayName = displayRunName(run, selectedCompany?.name);

      const searchableText =
        `${displayName} ${run.name || ""} ${dateValue(run.payDate)} ${employees}`.toLowerCase();

      return matchesStatus && (!query || searchableText.includes(query));
    });
  }, [runs, search, status, selectedCompany?.name]);

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900">
      <div className="flex min-h-screen">
        

        <div className="min-w-0 flex-1">
          <header className="page-toolbar">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-blue-700">
                  Payroll history
                </h1>
                <p className="text-sm text-slate-500">
                  A clear record of every payday.
                </p>
              </div>

              <label className="text-sm text-slate-600">
                Company
                <select
                  value={companyId}
                  onChange={(event) =>
                    setCompanyId(event.currentTarget.value)
                  }
                  className="ml-2 rounded-lg border px-3 py-2 text-slate-900"
                >
                  <option value="">Select company</option>
                  {companies.map((company) => (
                    <option key={company.id} value={company.id}>
                      {company.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </header>

          <section className="mx-auto max-w-7xl p-6">
            {hasSamples && <p className="payslip-sample-note" role="note">Sample payroll history. These amounts are illustrative and no payment was made. Sample records are excluded from financial and tax totals.</p>}
            <div className="rounded-xl bg-white p-6 shadow-sm">
              <div className="grid gap-3 md:grid-cols-2">
                <input
                  value={search}
                  onChange={(event) => setSearch(event.currentTarget.value)}
                  placeholder="Search pay run, employee, number, or pay date"
                  className="rounded border p-3"
                />

                <select
                  value={status}
                  onChange={(event) => setStatus(event.currentTarget.value)}
                  className="rounded border p-3"
                >
                  <option value="ALL">All statuses</option>
                  <option value="DRAFT">Draft</option>
                  <option value="CALCULATED">Calculated</option>
                  <option value="FINALIZED">Finalized</option>
                  <option value="PAID">Paid</option>
                  {hasSamples && <option value="SAMPLE">Sample</option>}
                </select>
              </div>

              {error && (
                <p className="mt-5 rounded-lg bg-red-50 p-3 text-red-700">
                  {error}
                </p>
              )}

              {loading ? (
                <p className="mt-6 text-slate-500">Loading history...</p>
              ) : !visibleRuns.length ? (
                <p className="mt-6 rounded-lg bg-slate-50 p-4 text-slate-600">
                  No payroll history matches your filters.
                </p>
              ) : (
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full min-w-[1000px] text-left text-sm">
                    <thead>
                      <tr className="border-b text-slate-500">
                        <th className="px-3 py-3">Pay run</th>
                        <th className="px-3 py-3">Period</th>
                        <th className="px-3 py-3">Pay date</th>
                        <th className="px-3 py-3">Frequency</th>
                        <th className="px-3 py-3">Employees</th>
                        <th className="px-3 py-3">Gross</th>
                        <th className="px-3 py-3">Deductions</th>
                        <th className="px-3 py-3">Net</th>
                        <th className="px-3 py-3">Status</th>
                        <th className="px-3 py-3">Action</th>
                      </tr>
                    </thead>

                    <tbody>
                      {visibleRuns.map((run) => {
                        const lines = run.lines || run.payRunLines || [];

                        const gross = Number(run.totalGross ?? lines.reduce((sum, line) => sum + Number(line.grossPay || 0), 0));
                        const deductions = Number(run.totalDeductions ?? lines.reduce((sum, line) => sum + Number(line.totalDeductions || 0), 0));
                        const net = Number(run.totalNet ?? lines.reduce((sum, line) => sum + Number(line.netPay || 0), 0));

                        return (
                          <tr
                            key={run.id}
                            className="border-b align-top"
                          >
                            <td className="px-3 py-4 font-medium">
                              {displayRunName(run, selectedCompany?.name)}
                            </td>

                            <td className="px-3 py-4">
                              {dateValue(run.payPeriodStart)} -{" "}
                              {dateValue(run.payPeriodEnd)}
                            </td>

                            <td className="px-3 py-4">
                              {dateValue(run.payDate)}
                            </td>

                            <td className="px-3 py-4">
                              {frequencyLabel(run.frequency)}
                            </td>

                            <td className="px-3 py-4">
                              {run.employeeCount ?? (lines.length || "-")}
                            </td>

                            <td className="px-3 py-4">{money(gross)}</td>
                            <td className="px-3 py-4">
                              {money(deductions)}
                            </td>
                            <td className="px-3 py-4 text-green-700">
                              {money(net)}
                            </td>

                            <td className="px-3 py-4">
                              {run.status === "SAMPLE" ? "Sample" : run.status || "DRAFT"}
                            </td>

                            <td className="px-3 py-4">
                              <a
                                href={`/dashboard/pay-stubs?runId=${encodeURIComponent(
                                  run.id
                                )}`}
                                className="rounded border border-blue-300 px-3 py-1 text-blue-700"
                              >
                                {run.payslipsRestricted ? "Request payslip access" : "View payslips"}
                              </a>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
