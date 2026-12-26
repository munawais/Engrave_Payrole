"use client";

import { companyPermissions, preferredCompanyId, type CompanyAccess } from "@/lib/company";

import { useCompanyContext } from "@/lib/workspace";

import { apiFetch } from "@/lib/api";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

type RemittanceFrequency = "MONTHLY" | "QUARTERLY";

type Company = CompanyAccess & {
  id: string;
  name: string;
  remittanceFrequency?: RemittanceFrequency | "PER_PAY_RUN" | null;
};

type Totals = {
  totalEmployeeCpp: number;
  totalEmployeeCpp2: number;
  totalEmployeeEi: number;
  totalFederalTax: number;
  totalProvincialTax: number;
  totalEmployerCpp: number;
  totalEmployerCpp2: number;
  totalEmployerEi: number;
  totalSourceDeductions: number;
  totalEmployerContributions: number;
  totalRemittance: number;
};

type PreviewLine = {
  id: string;
  payRunId: string;
  payRunName: string;
  payDate: string;
  payPeriodStart: string;
  payPeriodEnd: string;
  payRunStatus: string;
  employee: {
    employeeNumber?: string;
    firstName?: string;
    lastName?: string;
  };
  grossPay: number;
  cppEmployee: number;
  cpp2Employee: number;
  eiEmployee: number;
  federalTax: number;
  provincialTax: number;
  cppEmployer: number;
  cpp2Employer: number;
  eiEmployer: number;
};

type Preview = {
  companyId: string;
  periodStart: string;
  periodEnd: string;
  eligibleLineCount: number;
  totals: Totals;
  lines: PreviewLine[];
};

type Remittance = {
  id: string;
  periodStart: string;
  periodEnd: string;
  totalSourceDeductions: number;
  totalEmployerContributions: number;
  totalRemittance: number;
  status: string;
  paymentDate?: string | null;
  paymentMethod?: string | null;
  paymentReference?: string | null;
  lines?: unknown[];
};

const API = "/api";

function headers() {
  const token =
    typeof window === "undefined" ? null : localStorage.getItem("accessToken");

  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function dateValue(value?: string | null) {
  return value ? value.slice(0, 10) : "";
}

function dateLabel(value?: string | null) {
  if (!value) return "-";

  const text = String(value);
  const dateOnly = text.match(/^\d{4}-\d{2}-\d{2}/)?.[0];

  if (dateOnly) {
    const [year, month, day] = dateOnly.split("-");
    return `${month}/${day}/${year}`;
  }

  const parsed = new Date(text);

  return Number.isNaN(parsed.getTime())
    ? text
    : parsed.toLocaleDateString("en-CA", {
        year: "numeric",
        month: "short",
        day: "2-digit",
      });
}

function money(value?: number | string | null) {
  return Number(value || 0).toLocaleString("en-CA", {
    style: "currency",
    currency: "CAD",
  });
}

function errorMessage(payload: unknown, fallback: string) {
  if (typeof payload === "object" && payload && "message" in payload) {
    const message = (payload as { message?: unknown }).message;
    return Array.isArray(message)
      ? message.join(", ")
      : String(message || fallback);
  }

  return fallback;
}

function monthInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function monthStart(monthValue: string) {
  if (!/^\d{4}-\d{2}$/.test(monthValue)) return "";
  return `${monthValue}-01`;
}

function monthEnd(monthValue: string) {
  if (!/^\d{4}-\d{2}$/.test(monthValue)) return "";
  const [year, month] = monthValue.split("-").map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return `${monthValue}-${String(lastDay).padStart(2, "0")}`;
}

function monthLabel(monthValue: string) {
  if (!/^\d{4}-\d{2}$/.test(monthValue)) return "Selected month";
  const [year, month] = monthValue.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("en-CA", {
    month: "long",
    year: "numeric",
  });
}

function quarterFromDate(date: Date) {
  const quarter = Math.floor(date.getMonth() / 3) + 1;
  return `${date.getFullYear()}-Q${quarter}`;
}

function quarterValues() {
  const currentYear = new Date().getFullYear();
  const years = [currentYear - 1, currentYear, currentYear + 1];
  const values: string[] = [];

  years.forEach((year) => {
    [1, 2, 3, 4].forEach((quarter) => {
      values.push(`${year}-Q${quarter}`);
    });
  });

  return values;
}

function quarterDates(value: string) {
  const match = value.match(/^(\d{4})-Q([1-4])$/);

  if (!match) {
    return {
      start: "",
      end: "",
    };
  }

  const year = Number(match[1]);
  const quarter = Number(match[2]);
  const startMonth = (quarter - 1) * 3;
  const start = new Date(year, startMonth, 1);
  const end = new Date(year, startMonth + 3, 0);

  return {
    start: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-01`,
    end: `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(
      end.getDate()
    ).padStart(2, "0")}`,
  };
}

function quarterLabel(value: string) {
  const match = value.match(/^(\d{4})-Q([1-4])$/);
  return match ? `Quarter ${match[2]}, ${match[1]}` : "Selected quarter";
}

function addDays(dateValueInput: string, days: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValueInput)) return "";

  const [year, month, day] = dateValueInput.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);

  return date.toISOString().slice(0, 10);
}

function monthlyDueDate(periodEnd: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(periodEnd)) return "";

  const [year, month] = periodEnd.split("-").map(Number);
  const dueDate = new Date(Date.UTC(year, month, 15));

  return dueDate.toISOString().slice(0, 10);
}

function quarterlyDueDate(periodEnd: string) {
  return addDays(periodEnd, 15);
}

function frequencyInfo(frequency?: Company["remittanceFrequency"]) {
  if (frequency === "QUARTERLY") {
    return {
      label: "Quarterly",
      description:
        "Review deductions for one calendar quarter at a time. The estimated due date shown is 15 days after the quarter ends.",
    };
  }

  if (frequency === "PER_PAY_RUN") {
    return {
      label: "Per pay run",
      description:
        "This company is configured for internal per-pay-run tracking. Use Advanced custom dates to review the pay-date range for the pay run you want to remit.",
    };
  }

  return {
    label: "Monthly",
    description:
      "Review deductions for one calendar month at a time. The estimated due date shown is the 15th of the following month.",
  };
}

export default function RemittancesPage() {
  const today = new Date();

  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState("");
  useCompanyContext(companyId);
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [selectedMonth, setSelectedMonth] = useState(monthInputValue(today));
  const [selectedQuarter, setSelectedQuarter] = useState(quarterFromDate(today));
  const [advancedMode, setAdvancedMode] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [remittances, setRemittances] = useState<Remittance[]>([]);
  const [loadingCompanies, setLoadingCompanies] = useState(true);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const previewRequest = useRef<AbortController | null>(null);

  const activeCompany = useMemo(
    () => companies.find((company) => company.id === companyId),
    [companies, companyId]
  );

  const permissions = companyPermissions(activeCompany);
  const remittanceFrequency = activeCompany?.remittanceFrequency || "MONTHLY";
  const schedule = frequencyInfo(remittanceFrequency);

  const suggestedPeriod = useMemo(() => {
    if (remittanceFrequency === "QUARTERLY") {
      return quarterDates(selectedQuarter);
    }

    if (remittanceFrequency === "PER_PAY_RUN") {
      return {
        start: periodStart,
        end: periodEnd,
      };
    }

    return {
      start: monthStart(selectedMonth),
      end: monthEnd(selectedMonth),
    };
  }, [
    remittanceFrequency,
    selectedMonth,
    selectedQuarter,
    periodStart,
    periodEnd,
  ]);

  const suggestedDueDate = useMemo(() => {
    if (remittanceFrequency === "QUARTERLY") {
      return quarterlyDueDate(suggestedPeriod.end);
    }

    if (remittanceFrequency === "MONTHLY") {
      return monthlyDueDate(suggestedPeriod.end);
    }

    return "";
  }, [remittanceFrequency, suggestedPeriod.end]);

  useEffect(() => {
    if (!advancedMode && remittanceFrequency !== "PER_PAY_RUN") {
      setPeriodStart(suggestedPeriod.start);
      setPeriodEnd(suggestedPeriod.end);
      setPreview(null);
    }
  }, [
    advancedMode,
    remittanceFrequency,
    suggestedPeriod.start,
    suggestedPeriod.end,
  ]);

  async function loadRemittances(selectedCompanyId: string, signal?: AbortSignal) {
    if (!selectedCompanyId) {
      setRemittances([]);
      return;
    }

    const response = await apiFetch(
      `${API}/remittances/company/${encodeURIComponent(selectedCompanyId)}`,
      { headers: headers(), signal }
    );

    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(errorMessage(payload, "Unable to load saved remittances."));
    }

    setRemittances(Array.isArray(payload) ? payload : []);
  }

  useEffect(() => {
    const token = localStorage.getItem("accessToken");

    if (!token) {
      window.location.href = "/";
      return;
    }

    apiFetch(`${API}/companies`, { headers: headers() })
      .then(async (response) => {
        const payload = await response.json().catch(() => null);

        if (!response.ok) {
          throw new Error(errorMessage(payload, "Unable to load companies."));
        }

        return payload;
      })
      .then((payload) => {
        const list = Array.isArray(payload) ? (payload as Company[]) : [];
        setCompanies(list);
        setCompanyId(preferredCompanyId(list));
      })
      .catch((loadError: Error) => setError(loadError.message))
      .finally(() => setLoadingCompanies(false));
  }, []);

  useEffect(() => {
    if (!companyId) return;

    setPreview(null);
    setNotice("");
    setError("");

    setRemittances([]);
    const controller = new AbortController();
    if (permissions.payrollRead) loadRemittances(companyId, controller.signal).catch((loadError: Error) => {
      if (!controller.signal.aborted) setError(loadError.message);
    });
    return () => controller.abort();
  }, [companyId, permissions.payrollRead]);

  useEffect(() => {
    previewRequest.current?.abort(); setLoadingPreview(false); setPreview(null);
    return () => previewRequest.current?.abort();
  }, [companyId, periodStart, periodEnd]);

  function handleCompanyChange(nextCompanyId: string) {
    setCompanyId(nextCompanyId);
    setPreview(null);
    setError("");
    setNotice("");
    setAdvancedMode(false);
  }

  function handleScheduleChange() {
    setPreview(null);
    setError("");
    setNotice("");
  }

  async function handlePreview(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setPreview(null);

    if (!companyId || !periodStart || !periodEnd) {
      setError("Choose a company and both remittance dates.");
      return;
    }

    if (periodStart > periodEnd) {
      setError("The remittance period start date must be on or before the end date.");
      return;
    }

    const controller = new AbortController();
    previewRequest.current?.abort(); previewRequest.current = controller;
    setLoadingPreview(true);

    try {
      const query = new URLSearchParams({
        companyId,
        periodStart,
        periodEnd,
      });

      const response = await apiFetch(`${API}/remittances/preview?${query}`, {
        headers: headers(), signal: controller.signal,
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          errorMessage(payload, "Unable to calculate remittance preview.")
        );
      }

      setPreview(payload as Preview);
    } catch (previewError) {
      if (controller.signal.aborted) return;
      setError(
        previewError instanceof Error
          ? previewError.message
          : "Unable to calculate remittance preview."
      );
    } finally {
      if (!controller.signal.aborted) setLoadingPreview(false);
    }
  }

  async function handleCreateDraft() {
    if (!preview || !permissions.approvePayroll) return;

    setCreating(true);
    setError("");
    setNotice("");

    try {
      const response = await apiFetch(`${API}/remittances`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          companyId,
          periodStart,
          periodEnd,
        }),
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          errorMessage(payload, "Unable to create remittance draft.")
        );
      }

      setNotice(
        "Your remittance draft is saved. No CRA payment or submission was made."
      );
      setPreview(null);
      await loadRemittances(companyId);
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : "Unable to create remittance draft."
      );
    } finally {
      setCreating(false);
    }
  }

  const selectionLabel =
    remittanceFrequency === "QUARTERLY"
      ? quarterLabel(selectedQuarter)
      : monthLabel(selectedMonth);

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900">
      <div className="flex min-h-screen">
        

        <div className="min-w-0 flex-1">
          <header className="page-toolbar">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-blue-700">Remittances</h1>
                <p className="text-sm text-slate-500">
                  Review payroll deductions, save drafts, and retain payment records.
                </p>
              </div>

              <a
                href="/dashboard"
                className="rounded-lg bg-slate-800 px-4 py-2 font-medium text-white hover:bg-slate-700"
              >
                Back to dashboard
              </a>
            </div>
          </header>

          <section className="mx-auto max-w-7xl p-6">
            <section className="rounded-xl border border-blue-200 bg-blue-50 p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">
                    CRA remittance schedule
                  </p>
                  <h2 className="mt-1 text-2xl font-bold text-blue-950">
                    {schedule.label}
                  </h2>
                  <p className="mt-2 max-w-3xl text-sm text-blue-900">
                    {schedule.description}
                  </p>
                </div>

                {companyId && (
                  <a
                    href={`/settings/companies/${companyId}/remittance-frequency`}
                    className="rounded-lg border border-blue-300 bg-white px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    Change schedule
                  </a>
                )}
              </div>

              {activeCompany && (
                <p className="mt-4 text-sm text-blue-900">
                  Active company:{" "}
                  <span className="font-semibold">{activeCompany.name}</span>
                </p>
              )}
            </section>

            <section className="mt-6 rounded-xl bg-white p-6 shadow-sm">
              <h2 className="text-xl font-bold">Create remittance preview</h2>
              <p className="mt-2 text-sm text-slate-600">
                Review unremitted finalized or paid payroll lines before creating a
                saved draft. Creating a draft does not submit a filing or
                transmit payment to CRA.
              </p>

              <form onSubmit={handlePreview} className="mt-5">
                <div className="grid gap-4 md:grid-cols-4">
                  <label className="text-sm font-medium text-slate-700 md:col-span-2">
                    Company
                    <select
                      value={companyId}
                      onChange={(event) =>
                        handleCompanyChange(event.currentTarget.value)
                      }
                      disabled={loadingCompanies || creating}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-slate-900"
                    >
                      <option value="">Select company</option>
                      {companies.map((company) => (
                        <option key={company.id} value={company.id}>
                          {company.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  {!advancedMode && remittanceFrequency === "MONTHLY" && (
                    <label className="text-sm font-medium text-slate-700 md:col-span-2">
                      Remittance month
                      <input
                        type="month"
                        value={selectedMonth}
                        onChange={(event) => {
                          setSelectedMonth(event.currentTarget.value);
                          handleScheduleChange();
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-slate-900"
                      />
                    </label>
                  )}

                  {!advancedMode && remittanceFrequency === "QUARTERLY" && (
                    <label className="text-sm font-medium text-slate-700 md:col-span-2">
                      Remittance quarter
                      <select
                        value={selectedQuarter}
                        onChange={(event) => {
                          setSelectedQuarter(event.currentTarget.value);
                          handleScheduleChange();
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-slate-900"
                      >
                        {quarterValues().map((quarter) => (
                          <option key={quarter} value={quarter}>
                            {quarterLabel(quarter)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {(advancedMode || remittanceFrequency === "PER_PAY_RUN") && (
                      <>
                        <label className="text-sm font-medium text-slate-700">
                          Period start
                          <input
                            type="date"
                            value={periodStart}
                            onChange={(event) => {
                              setPeriodStart(event.currentTarget.value);
                              handleScheduleChange();
                            }}
                            className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-slate-900"
                          />
                        </label>

                        <label className="text-sm font-medium text-slate-700">
                          Period end
                          <input
                            type="date"
                            value={periodEnd}
                            onChange={(event) => {
                              setPeriodEnd(event.currentTarget.value);
                              handleScheduleChange();
                            }}
                            className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-slate-900"
                          />
                        </label>
                      </>
                    )}
                </div>

                {!advancedMode && remittanceFrequency !== "PER_PAY_RUN" && (
                  <div className="mt-5 rounded-lg border border-blue-200 bg-blue-50 p-4">
                    <p className="text-sm font-semibold text-blue-950">
                      {selectionLabel}
                    </p>
                    <p className="mt-1 text-sm text-blue-900">
                      Included pay dates: {dateLabel(suggestedPeriod.start)} to{" "}
                      {dateLabel(suggestedPeriod.end)}
                    </p>
                    <p className="mt-1 text-sm text-blue-900">
                      Estimated CRA due date:{" "}
                      <span className="font-semibold">
                        {suggestedDueDate ? dateLabel(suggestedDueDate) : "-"}
                      </span>
                    </p>
                  </div>
                )}

                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={!permissions.payrollRead || loadingPreview || !companyId}
                    className="rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-blue-300"
                  >
                    {loadingPreview
                      ? "Calculating preview..."
                      : `Review ${advancedMode ? "custom" : selectionLabel} remittance`}
                  </button>

                  {remittanceFrequency !== "PER_PAY_RUN" && (
                    <button
                      type="button"
                      onClick={() => {
                        setAdvancedMode((current) => !current);
                        setPreview(null);
                        setError("");
                        setNotice("");
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {advancedMode ? "Use guided schedule" : "Advanced custom period"}
                    </button>
                  )}
                </div>

                {advancedMode && remittanceFrequency !== "PER_PAY_RUN" && (
                  <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4">
                    <div className="md:col-span-2">
                      <p className="font-semibold text-amber-900">
                        Advanced custom period
                      </p>
                      <p className="mt-1 text-sm text-amber-800">
                        Use custom dates only for corrections, historical catch-up
                        work, or testing. This may not match the company&apos;s normal
                        CRA remittance schedule.
                      </p>
                    </div>

                  </div>
                )}
              </form>

              {error && (
                <p className="mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                  {error}
                </p>
              )}

              {notice && (
                <p className="mt-5 rounded-lg bg-green-50 p-3 text-sm text-green-700">
                  {notice}
                </p>
              )}
            </section>

            {preview && (
              <section className="mt-6 rounded-xl bg-white p-6 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold">Preview summary</h2>
                    <p className="mt-1 text-sm text-slate-600">
                      {dateLabel(preview.periodStart)} to{" "}
                      {dateLabel(preview.periodEnd)} - {preview.eligibleLineCount}{" "}
                      eligible payroll line
                      {preview.eligibleLineCount === 1 ? "" : "s"}
                    </p>
                    {suggestedDueDate && !advancedMode && (
                      <p className="mt-1 text-sm text-slate-600">
                        Estimated CRA due date: {dateLabel(suggestedDueDate)}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleCreateDraft}
                    disabled={!permissions.approvePayroll || creating || !preview.eligibleLineCount}
                    className="rounded-lg bg-emerald-700 px-5 py-3 font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-emerald-300"
                  >
                    {creating ? "Saving draft..." : "Create draft remittance"}
                  </button>
                </div>

                {!preview.eligibleLineCount ? (
                  <p className="mt-5 rounded-lg bg-amber-50 p-4 text-amber-800">
                    No unremitted finalized or paid payroll lines were found for this
                    pay-date range. A payroll line already included in a saved
                    remittance is excluded from future previews.
                  </p>
                ) : (
                  <>
                    <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <div className="rounded-lg bg-slate-50 p-4">
                        <p className="text-sm text-slate-500">
                          Employee CPP / CPP2
                        </p>
                        <p className="mt-1 text-lg font-bold">
                          {money(
                            preview.totals.totalEmployeeCpp +
                              preview.totals.totalEmployeeCpp2
                          )}
                        </p>
                      </div>

                      <div className="rounded-lg bg-slate-50 p-4">
                        <p className="text-sm text-slate-500">Employee EI</p>
                        <p className="mt-1 text-lg font-bold">
                          {money(preview.totals.totalEmployeeEi)}
                        </p>
                      </div>

                      <div className="rounded-lg bg-slate-50 p-4">
                        <p className="text-sm text-slate-500">
                          Income tax withheld
                        </p>
                        <p className="mt-1 text-lg font-bold">
                          {money(
                            preview.totals.totalFederalTax +
                              preview.totals.totalProvincialTax
                          )}
                        </p>
                      </div>

                      <div className="rounded-lg bg-slate-50 p-4">
                        <p className="text-sm text-slate-500">
                          Source deductions
                        </p>
                        <p className="mt-1 text-lg font-bold">
                          {money(preview.totals.totalSourceDeductions)}
                        </p>
                      </div>

                      <div className="rounded-lg bg-slate-50 p-4">
                        <p className="text-sm text-slate-500">
                          Employer contributions
                        </p>
                        <p className="mt-1 text-lg font-bold">
                          {money(preview.totals.totalEmployerContributions)}
                        </p>
                      </div>

                      <div className="rounded-lg bg-blue-50 p-4">
                        <p className="text-sm text-blue-700">
                          Total remittance
                        </p>
                        <p className="mt-1 text-lg font-bold text-blue-900">
                          {money(preview.totals.totalRemittance)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-6 overflow-x-auto">
                      <table className="w-full min-w-[1000px] text-left text-sm">
                        <thead>
                          <tr className="border-b text-slate-500">
                            <th className="px-3 py-3">Employee</th>
                            <th className="px-3 py-3">Pay run</th>
                            <th className="px-3 py-3">Pay date</th>
                            <th className="px-3 py-3">Gross</th>
                            <th className="px-3 py-3">CPP / CPP2</th>
                            <th className="px-3 py-3">EI</th>
                            <th className="px-3 py-3">Tax</th>
                            <th className="px-3 py-3">Employer</th>
                          </tr>
                        </thead>

                        <tbody>
                          {preview.lines.map((line) => {
                            const employeeName =
                              `${line.employee.firstName || ""} ${
                                line.employee.lastName || ""
                              }`.trim() ||
                              line.employee.employeeNumber ||
                              "Employee";

                            const employeeCpp =
                              line.cppEmployee + line.cpp2Employee;

                            const tax =
                              line.federalTax + line.provincialTax;

                            const employer =
                              line.cppEmployer +
                              line.cpp2Employer +
                              line.eiEmployer;

                            return (
                              <tr key={line.id} className="border-b align-top">
                                <td className="px-3 py-4 font-medium">
                                  {employeeName}
                                  <div className="mt-1 text-xs text-slate-500">
                                    {line.employee.employeeNumber || "-"}
                                  </div>
                                </td>
                                <td className="px-3 py-4">{line.payRunName}</td>
                                <td className="px-3 py-4">
                                  {dateLabel(line.payDate)}
                                </td>
                                <td className="px-3 py-4">
                                  {money(line.grossPay)}
                                </td>
                                <td className="px-3 py-4">
                                  {money(employeeCpp)}
                                </td>
                                <td className="px-3 py-4">
                                  {money(line.eiEmployee)}
                                </td>
                                <td className="px-3 py-4">{money(tax)}</td>
                                <td className="px-3 py-4">
                                  {money(employer)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            )}

            <section className="mt-6 rounded-xl bg-white p-6 shadow-sm">
              <h2 className="text-xl font-bold">Saved remittances</h2>
              <p className="mt-2 text-sm text-slate-600">
                Use these records to trace and reconcile your remittances. A paid
                status records payment information only; it does not transmit money
                or file with CRA.
              </p>

              {!remittances.length ? (
                <p className="mt-5 rounded-lg bg-slate-50 p-4 text-slate-600">
                  No saved remittances for this company.
                </p>
              ) : (
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full min-w-[800px] text-left text-sm">
                    <thead>
                      <tr className="border-b text-slate-500">
                        <th className="px-3 py-3">Period</th>
                        <th className="px-3 py-3">Source deductions</th>
                        <th className="px-3 py-3">Employer contributions</th>
                        <th className="px-3 py-3">Total</th>
                        <th className="px-3 py-3">Status</th>
                        <th className="px-3 py-3">Payment</th>
                      </tr>
                    </thead>

                    <tbody>
                      {remittances.map((item) => (
                        <tr key={item.id} className="border-b">
                          <td className="px-3 py-4">
                            {dateLabel(item.periodStart)} to{" "}
                            {dateLabel(item.periodEnd)}
                          </td>
                          <td className="px-3 py-4">
                            {money(item.totalSourceDeductions)}
                          </td>
                          <td className="px-3 py-4">
                            {money(item.totalEmployerContributions)}
                          </td>
                          <td className="px-3 py-4 font-medium">
                            {money(item.totalRemittance)}
                          </td>
                          <td className="px-3 py-4">{item.status}</td>
                          <td className="px-3 py-4">
                            {item.paymentDate
                              ? `${dateLabel(item.paymentDate)}${
                                  item.paymentMethod
                                    ? ` - ${item.paymentMethod}`
                                    : ""
                                }`
                              : "Not recorded"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </section>
        </div>
      </div>
    </main>
  );
}
