"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import TimeEntryPanel from "./time-entry-panel";
import PayPeriodHoursPanel from "./pay-period-hours-panel";

const API = "http://localhost:3001/api";
const PAY_PERIOD_STORAGE_KEY = "payrollcloud.activePayPeriod";

type Company = { id: string; name: string; province?: string };
type Employee = {
  id: string;
  employeeNumber: string;
  sin?: string;
  firstName: string;
  lastName: string;
  email?: string;
  province: string;
  hireDate?: string;
  terminationDate?: string | null;
  terminationReason?: string | null;
  isActive?: boolean;
  payType: string;
  payFrequency: string;
  salaryRate?: number;
  hourlyRate?: number;
  commissionRate?: number;
  vacationPercent?: number;
};
type PayRun = {
  id: string;
  name: string;
  payPeriodStart: string;
  payPeriodEnd: string;
  payDate: string;
  frequency: string;
  status?: string;
  finalizedAt?: string | null;
  finalizedBy?: string | null;
  paidAt?: string | null;
  paidBy?: string | null;
  paymentDate?: string | null;
  paymentMethod?: string | null;
  paymentReference?: string | null;
  totalGross?: number | string;
  totalDeductions?: number | string;
  totalNet?: number | string;
  totalRegularHours?: number | string;
  totalOvertimeHours?: number | string;
  totalHours?: number | string;
  employeeCount?: number;
};
type RuleSet = {
  id?: string;
  ruleSetId?: string;
  province?: string;
  version?: string;
  effectiveFrom?: string;
  effectiveTo?: string | null;
};
type PayRunLine = {
  id?: string;
  employeeId?: string;
  employeeName?: string;
  province?: string;
  regularHours?: number | string;
  overtimeHours?: number | string;
  grossPay?: number | string;
  federalTax?: number | string;
  provincialTax?: number | string;
  totalDeductions?: number | string;
  netPay?: number | string;
  employee?: Employee;
  ruleSet?: RuleSet;
  ruleSetId?: string;
};
type PayRunDetails = PayRun & { lines?: PayRunLine[]; payRunLines?: PayRunLine[] };
type SavedPayPeriod = {
  companyId: string;
  start: string;
  end: string;
  payDate: string;
  frequency: string;
};
type HoursSummary = {
  employeeId: string;
  regularHours: number;
  overtimeHours: number;
  totalHours: number;
  hasInvalidHours: boolean;
};
type HoursRecord = Record<string, unknown> & {
  employeeId?: string;
  employee?: { id?: string };
  regularHours?: unknown;
  overtimeHours?: unknown;
  regular?: unknown;
  overtime?: unknown;
  totalHours?: unknown;
  total?: unknown;
};

const provinces = ["NB", "NL", "NS", "PE", "ON", "QC", "AB", "BC", "MB", "SK", "YT", "NT", "NU"];

// Minimum wage rates as of September 2026 (general hourly rates)
// Sources: provincial government pages and Canadian payroll summaries [web:318][web:366][web:371][web:378][web:379][web:383][web:384][web:386][web:388][web:391][web:395]
const MINIMUM_WAGE_BY_PROVINCE: Record<string, number> = {
  AB: 15.00, // Alberta, unchanged since 2018 [web:386]
  BC: 18.25, // British Columbia, effective 1 June 2026 [web:384]
  MB: 16.40, // Manitoba, effective 1 October 2026 [web:388][web:391]
  NB: 15.90, // New Brunswick, effective 1 April 2026 [web:318][web:366]
  NL: 16.35, // Newfoundland and Labrador, effective 1 April 2026 [web:318][web:366]
  NS: 17.00, // Nova Scotia, effective 1 October 2026 [web:318][web:371]
  NT: 17.20, // Northwest Territories, effective 1 September 2026 [web:395]
  NU: 20.17, // Nunavut, effective 1 September 2026 [web:395]
  ON: 17.95, // Ontario, effective 1 October 2026 [web:378][web:391]
  PE: 17.30, // Prince Edward Island, effective 1 October 2026 [web:388][web:391]
  QC: 16.60, // Quebec, effective 1 May 2026 [web:379]
  SK: 15.70, // Saskatchewan, effective 1 October 2026 [web:391]
  YT: 18.51, // Yukon, effective 1 April 2026 [web:395]
};

function dateValue(value?: string | null) {
  return value ? value.slice(0, 10) : "";
}

function money(value?: number | string) {
  return Number(value || 0).toLocaleString("en-CA", { style: "currency", currency: "CAD" });
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function addDays(value: string, days: number) {
  if (!validDate(value)) return "";
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function automaticEnd(start: string, frequency: string) {
  if (frequency === "DAILY") return addDays(start, 0);
  if (frequency === "WEEKLY") return addDays(start, 6);
  if (frequency === "BI_WEEKLY") return addDays(start, 13);
  return "";
}

function daysInclusive(start: string, end: string) {
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  return Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86400000) + 1;
}

function frequencyLabel(value: string) {
  return value.toLowerCase().replaceAll("_", "-").replace(/^./, (letter) => letter.toUpperCase());
}

function displayDate(value: string) {
  if (!validDate(value)) return "";
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
}

function safeName(run: PayRun, company?: string) {
  if (run.name && !run.name.includes("Invalid Date")) {
    // Repair any old stored names that still have quote-like separators
    return run.name.replace(/["']/g, "-");
  }
  const start = displayDate(dateValue(run.payPeriodStart));
  const end = displayDate(dateValue(run.payPeriodEnd));
  return start && end
    ? `${company || "Company"} - ${frequencyLabel(run.frequency)} ${start} - ${end}`
    : run.name || "Pay run";
}

function numericHours(value: unknown) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}

function readSavedPayPeriod(companyId: string): SavedPayPeriod | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PAY_PERIOD_STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as SavedPayPeriod;
    if (
      saved.companyId !== companyId ||
      !validDate(saved.start) ||
      !validDate(saved.end) ||
      !validDate(saved.payDate) ||
      !saved.frequency
    )
      return null;
    return saved;
  } catch {
    return null;
  }
}

function Sidebar({ companyId }: { companyId: string }) {
  return (
    <aside className="hidden w-64 shrink-0 bg-slate-950 text-white lg:block">
      <div className="border-b border-slate-800 px-6 py-5">
        <div className="text-xl font-bold text-blue-400">PayrollCloud</div>
        <div className="mt-1 text-xs text-slate-400">
          Canadian payroll workspace
        </div>
      </div>

      <nav className="space-y-1 p-4">
        <a
          href="/dashboard"
          className="block rounded-lg bg-blue-700 px-4 py-3 font-medium"
        >
          Dashboard
        </a>

        <a
          href="/dashboard/employees"
          className="block rounded-lg px-4 py-3 text-slate-300 hover:bg-slate-800"
        >
          Employees
        </a>

        <a
          href="#time-entries"
          className="block rounded-lg px-4 py-3 text-slate-300 hover:bg-slate-800"
        >
          Time entries
        </a>

        <a
          href="#pay-period-hours"
          className="block rounded-lg px-4 py-3 text-slate-300 hover:bg-slate-800"
        >
          Pay-period hours
        </a>

        <a
          href="#pay-runs"
          className="block rounded-lg px-4 py-3 text-slate-300 hover:bg-slate-800"
        >
          Pay runs
        </a>

        <a
          href="/dashboard/pay-stubs"
          className="block rounded-lg px-4 py-3 text-slate-300 hover:bg-slate-800"
        >
          Pay stubs
        </a>

        <a
          href="/dashboard/payroll-history"
          className="block rounded-lg px-4 py-3 text-slate-300 hover:bg-slate-800"
        >
          Payroll history
        </a>

        <a
          href="/dashboard/remittances"
          className="block rounded-lg px-4 py-3 text-slate-300 hover:bg-slate-800"
        >
          Remittances
        </a>

        <a
          href="/dashboard/t4"
          className="block rounded-lg px-4 py-3 text-slate-300 hover:bg-slate-800"
        >
          T4s
        </a>

        <a
          href="/dashboard/roe"
          className="block rounded-lg px-4 py-3 text-slate-300 hover:bg-slate-800"
        >
          ROEs
        </a>

        <div className="mt-5 border-t border-slate-800 pt-4">
          <div className="px-4 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Settings
          </div>

          {companyId ? (
            <>
              <a
                href={`/settings/companies/${companyId}/members`}
                className="block rounded-lg px-4 py-3 text-slate-300 hover:bg-slate-800"
              >
                Company members
              </a>

              <a
                href={`/settings/companies/${companyId}/remittance-frequency`}
                className="block rounded-lg px-4 py-3 text-slate-300 hover:bg-slate-800"
              >
                Remittance frequency
              </a>
            </>
          ) : (
            <>
              <span className="block cursor-not-allowed rounded-lg px-4 py-3 text-slate-600">
                Company members
              </span>

              <span className="block cursor-not-allowed rounded-lg px-4 py-3 text-slate-600">
                Remittance frequency
              </span>
            </>
          )}
        </div>
      </nav>
    </aside>
  );
}
export default function DashboardPage() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [payRuns, setPayRuns] = useState<PayRun[]>([]);
  const [companyId, setCompanyId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [showCompanyForm, setShowCompanyForm] = useState(false);
  const [showEmployeeForm, setShowEmployeeForm] = useState(false);
  const [showPeriodForm, setShowPeriodForm] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [activeStart, setActiveStart] = useState("");
  const [activeEnd, setActiveEnd] = useState("");
  const [activePayDate, setActivePayDate] = useState("");
  const [activeFrequency, setActiveFrequency] = useState("BI_WEEKLY");
  const [periodDraftStart, setPeriodDraftStart] = useState("");
  const [periodDraftEnd, setPeriodDraftEnd] = useState("");
  const [periodDraftPayDate, setPeriodDraftPayDate] = useState("");
  const [periodDraftFrequency, setPeriodDraftFrequency] = useState("BI_WEEKLY");
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("ALL");
  const [hoursByEmployee, setHoursByEmployee] = useState<Record<string, HoursSummary>>({});
  const [loadingHours, setLoadingHours] = useState(false);
  const [savingCompany, setSavingCompany] = useState(false);
  const [savingEmployee, setSavingEmployee] = useState(false);
  const [savingPeriod, setSavingPeriod] = useState(false);
  const [savingPayRun, setSavingPayRun] = useState(false);
  const [calculatingPayRunId, setCalculatingPayRunId] = useState<string | null>(null);
  const [finalizingPayRunId, setFinalizingPayRunId] = useState<string | null>(null);
  const [payingPayRunId, setPayingPayRunId] = useState<string | null>(null);
  const [paymentRun, setPaymentRun] = useState<PayRun | null>(null);
  const [paymentDateDraft, setPaymentDateDraft] = useState("");
  const [paymentMethodDraft, setPaymentMethodDraft] = useState("TEST");
  const [paymentReferenceDraft, setPaymentReferenceDraft] = useState("");
  const [payRunDetails, setPayRunDetails] = useState<PayRunDetails | null>(null);
  const [loadingPayRunDetailsId, setLoadingPayRunDetailsId] = useState<string | null>(null);

  const selectedCompany = companies.find((company) => company.id === companyId);
  const token = () => localStorage.getItem("accessToken");
  const authHeaders = () => ({ Authorization: `Bearer ${token()}` });

  useEffect(() => {
    if (!token()) {
      window.location.href = "/";
      return;
    }
    fetch(`${API}/companies`, { headers: authHeaders() })
      .then((response) => response.json())
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        setCompanies(list);
        if (list.length) setCompanyId(list[0].id);
      })
      .catch(() => setError("Unable to load companies."));
  }, []);

  useEffect(() => {
    if (!companyId) {
      setEmployees([]);
      setPayRuns([]);
      setPayRunDetails(null);
      return;
    }
    const headers = authHeaders();
    fetch(`${API}/employees?companyId=${companyId}`, { headers })
      .then((response) => response.json())
      .then((data) => setEmployees(Array.isArray(data) ? data : []))
      .catch(() => setError("Unable to load employees."));
    fetch(`${API}/pay-runs?companyId=${companyId}`, { headers })
      .then((response) => response.json())
      .then((data) => setPayRuns(Array.isArray(data) ? data : []))
      .catch(() => setError("Unable to load pay runs."));
    setPayRunDetails(null);
  }, [companyId]);

  useEffect(() => {
    if (!companyId) return;
    fetch(`${API}/company-pay-periods/active?companyId=${encodeURIComponent(companyId)}`, {
      headers: authHeaders(),
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error("Unable to load active pay period.");
        return data;
      })
      .then((data) => {
        if (!data) {
          const saved = readSavedPayPeriod(companyId);
          if (saved) {
            setActiveStart(saved.start);
            setActiveEnd(saved.end);
            setActivePayDate(saved.payDate);
            setActiveFrequency(saved.frequency);
          }
          return;
        }
        setActiveStart(dateValue(data.startDate));
        setActiveEnd(dateValue(data.endDate));
        setActivePayDate(dateValue(data.payDate));
        setActiveFrequency(data.frequency);
      })
      .catch(() => setError("Unable to load active pay period."));
  }, [companyId]);

  async function loadPayPeriodHours() {
    if (!companyId || !activeStart || !activeEnd) {
      setHoursByEmployee({});
      return;
    }
    setLoadingHours(true);
    try {
      const response = await fetch(
        `${API}/pay-period-hours?companyId=${encodeURIComponent(companyId)}&payPeriodStart=${encodeURIComponent(
          activeStart
        )}&payPeriodEnd=${encodeURIComponent(activeEnd)}`,
        { headers: authHeaders() }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to load pay-period hours.");
      const records: HoursRecord[] = Array.isArray(data)
        ? data
        : Array.isArray(data?.items)
        ? data.items
        : Array.isArray(data?.data)
        ? data.data
        : [];
      const normalized: Record<string, HoursSummary> = {};
      records.forEach((item) => {
        const employeeId = item.employeeId || item.employee?.id;
        if (!employeeId) return;
        const regularRaw = item.regularHours ?? item.regular ?? 0;
        const overtimeRaw = item.overtimeHours ?? item.overtime ?? 0;
        const regularHours = numericHours(regularRaw);
        const overtimeHours = numericHours(overtimeRaw);
        const invalid =
          (typeof regularRaw === "string" &&
            regularRaw.trim() !== "" &&
            !Number.isFinite(Number(regularRaw))) ||
          (typeof overtimeRaw === "string" &&
            overtimeRaw.trim() !== "" &&
            !Number.isFinite(Number(overtimeRaw))) ||
          regularHours < 0 ||
          overtimeHours < 0;
        normalized[employeeId] = {
          employeeId,
          regularHours,
          overtimeHours,
          totalHours: regularHours + overtimeHours,
          hasInvalidHours: invalid,
        };
      });
      setHoursByEmployee(normalized);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load pay-period hours.");
    } finally {
      setLoadingHours(false);
    }
  }

  useEffect(() => {
    loadPayPeriodHours();
  }, [companyId, activeStart, activeEnd]);

  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(
    today.getDate()
  ).padStart(2, "0")}`;
  const activePeriodExpired = Boolean(activeEnd && activeEnd < todayIso);

  const employeeEligibility = useMemo(
    () =>
      employees.map((employee) => {
        const hire = dateValue(employee.hireDate);
        const termination = dateValue(employee.terminationDate);
        if (!activeStart || !activeEnd)
          return { employee, eligible: false, reason: "Select a pay period first" };
        if (hire && hire > activeEnd)
          return { employee, eligible: false, reason: "Hired after period end" };
        if (employee.isActive === false && termination && termination < activeStart)
          return { employee, eligible: false, reason: "Inactive before period" };
        return { employee, eligible: true, reason: "Eligible" };
      }),
    [employees, activeStart, activeEnd]
  );

  const eligibleIds = useMemo(
    () => employeeEligibility.filter((item) => item.eligible).map((item) => item.employee.id),
    [employeeEligibility]
  );

  const readiness = useMemo(
    () =>
      employeeEligibility.map((item) => {
        const hours =
          hoursByEmployee[item.employee.id] ||
          ({
            employeeId: item.employee.id,
            regularHours: 0,
            overtimeHours: 0,
            totalHours: 0,
            hasInvalidHours: false,
          } as HoursSummary);
        const status = !item.eligible
          ? "Not eligible"
          : hours.hasInvalidHours
          ? "Invalid hours"
          : hours.totalHours > 0
          ? "Ready"
          : "Missing hours";
        return { ...item, hours, status };
      }),
    [employeeEligibility, hoursByEmployee]
  );

  const visibleEmployees = useMemo(
    () =>
      readiness.filter(({ employee, eligible }) => {
        const query = employeeSearch.trim().toLowerCase();
        const matches =
          !query ||
          `${employee.firstName} ${employee.lastName} ${employee.employeeNumber}`
            .toLowerCase()
            .includes(query);
        const filter =
          employeeFilter === "ALL" ||
          (employeeFilter === "ELIGIBLE" && eligible) ||
          (employeeFilter === "INELIGIBLE" && !eligible) ||
          (employeeFilter === "SELECTED" && selectedEmployeeIds.includes(employee.id));
        return matches && filter;
      }),
    [readiness, employeeSearch, employeeFilter, selectedEmployeeIds]
  );

  const readyEligibleIds = useMemo(
    () =>
      readiness
        .filter((item) => item.eligible && item.status === "Ready")
        .map((item) => item.employee.id),
    [readiness]
  );

  const selectedMissing = useMemo(
    () =>
      readiness.filter(
        (item) =>
          selectedEmployeeIds.includes(item.employee.id) &&
          (!item.eligible || item.status !== "Ready")
      ),
    [readiness, selectedEmployeeIds]
  );

  const eligibleMissing = useMemo(
    () => readiness.filter((item) => item.eligible && item.status !== "Ready"),
    [readiness]
  );

  useEffect(() => {
    const allowed = new Set(eligibleIds);
    setSelectedEmployeeIds((current) => current.filter((id) => allowed.has(id)));
  }, [eligibleIds]);

  function openPeriodForm() {
    setPeriodDraftStart(activeStart);
    setPeriodDraftEnd(activeEnd);
    setPeriodDraftPayDate(activePayDate);
    setPeriodDraftFrequency(activeFrequency);
    setError("");
    setMessage("");
    setShowPeriodForm(true);
  }

  function validatePeriod(
    start: string,
    end: string,
    payDate: string,
    frequency: string
  ) {
    if (!start || !validDate(start)) return "Select a valid pay-period start date.";
    if (!end || !validDate(end)) return "Select a valid pay-period end date.";
    if (!payDate || !validDate(payDate)) return "Select a valid pay date.";
    if (start > end) return "Pay-period start must be on or before the end date.";
    const days = daysInclusive(start, end);
    const expected =
      frequency === "DAILY" ? 1 : frequency === "WEEKLY" ? 7 : frequency === "BI_WEEKLY" ? 14 : 0;
    if (expected && days !== expected)
      return `${frequencyLabel(frequency)} periods must be exactly ${expected} calendar days. Your selected dates contain ${days} days.`;
    if (payDate < end) return "Pay date must be on or after the pay-period end.";
    return "";
  }

  async function applyPeriod(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validation = validatePeriod(
      periodDraftStart,
      periodDraftEnd,
      periodDraftPayDate,
      periodDraftFrequency
    );
    if (validation) {
      setMessage("");
      setError(validation);
      return;
    }
    setSavingPeriod(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`${API}/company-pay-periods`, {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId,
          startDate: periodDraftStart,
          endDate: periodDraftEnd,
          payDate: periodDraftPayDate,
          frequency: periodDraftFrequency,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to save pay period.");
      setActiveStart(dateValue(data.startDate) || periodDraftStart);
      setActiveEnd(dateValue(data.endDate) || periodDraftEnd);
      setActivePayDate(dateValue(data.payDate) || periodDraftPayDate);
      setActiveFrequency(data.frequency || periodDraftFrequency);
      setShowPeriodForm(false);
      setSelectedEmployeeIds([]);
      setMessage("Pay period saved to the database and applied.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save pay period.");
    } finally {
      setSavingPeriod(false);
    }
  }

  function focusHours(employeeId: string) {
    document.getElementById(`hours-${employeeId}`)?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
    document.getElementById("pay-period-hours")?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  }

  function selectAllEligible() {
    setSelectedEmployeeIds(eligibleIds);
  }

  function selectVisible() {
    setSelectedEmployeeIds((current) =>
      Array.from(
        new Set([
          ...current,
          ...visibleEmployees.filter((item) => item.eligible).map((item) => item.employee.id),
        ])
      )
    );
  }

  function toggleEmployee(id: string) {
    setSelectedEmployeeIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  }

  async function createPayRun() {
    if (!activeStart || !activeEnd || !activePayDate) {
      setError("Apply a pay period before creating a payroll run.");
      return;
    }
    if (
      !selectedEmployeeIds.length ||
      selectedEmployeeIds.some((id) => !eligibleIds.includes(id))
    ) {
      setError("Select at least one eligible employee.");
      return;
    }
    setSavingPayRun(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`${API}/pay-runs`, {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId,
          name: `${selectedCompany?.name || "Company"} - ${frequencyLabel(activeFrequency)} ${displayDate(
            activeStart
          )} - ${displayDate(activeEnd)}`,
          payPeriodStart: activeStart,
          payPeriodEnd: activeEnd,
          payDate: activePayDate,
          frequency: activeFrequency,
          employeeIds: selectedEmployeeIds,
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          Array.isArray(data.message) ? data.message.join(", ") : data.message || "Unable to create pay run."
        );
      setPayRuns((current) => [data, ...current]);
      setSelectedEmployeeIds([]);
      setError("");
      setMessage("Pay run created. Click Calculate to process it.");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to create pay run.");
    } finally {
      setSavingPayRun(false);
    }
  }

  async function finalizePayRun(run: PayRun) {
    if (String(run.status || "").toUpperCase() !== "CALCULATED") {
      setError("Only a calculated pay run can be finalized.");
      return;
    }
    if (
      !window.confirm(
        `Finalize ${safeName(run, selectedCompany?.name)}? This marks the calculated payroll as approved.`
      )
    )
      return;
    setFinalizingPayRunId(run.id);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`${API}/pay-runs/${run.id}/finalize`, {
        method: "POST",
        headers: authHeaders(),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          Array.isArray(data.message) ? data.message.join(", ") : data.message || "Unable to finalize pay run."
        );
      setPayRuns((current) => current.map((item) => (item.id === data.id ? data : item)));
      setPayRunDetails((current) => (current?.id === data.id ? data : current));
      setMessage("Pay run finalized successfully.");
    } catch (finalizeError) {
      setError(finalizeError instanceof Error ? finalizeError.message : "Unable to finalize pay run.");
    } finally {
      setFinalizingPayRunId(null);
    }
  }

  function openPaymentDialog(run: PayRun) {
    setPaymentRun(run);
    setPaymentDateDraft(dateValue(run.payDate) || todayIso);
    setPaymentMethodDraft("TEST");
    setPaymentReferenceDraft(`TEST-${dateValue(run.payDate) || todayIso}`);
    setError("");
    setMessage("");
  }

  async function markPayRunPaid(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paymentRun) return;
    if (!paymentDateDraft || !validDate(paymentDateDraft)) {
      setError("Enter a valid payment date.");
      return;
    }
    if (
      !window.confirm(
        `Record test payment for ${safeName(
          paymentRun,
          selectedCompany?.name
        )}? This only records PAID in the database and does not send money.`
      )
    )
      return;
    setPayingPayRunId(paymentRun.id);
    setError("");
    try {
      const response = await fetch(`${API}/pay-runs/${paymentRun.id}/mark-paid`, {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentDate: paymentDateDraft,
          paymentMethod: paymentMethodDraft,
          paymentReference: paymentReferenceDraft || undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          Array.isArray(data.message) ? data.message.join(", ") : data.message || "Unable to record test payment."
        );
      setPayRuns((current) => current.map((item) => (item.id === data.id ? data : item)));
      setPayRunDetails((current) => (current?.id === data.id ? data : current));
      setPaymentRun(null);
      setMessage("Test payment recorded and pay run marked PAID in the database.");
    } catch (paymentError) {
      setError(paymentError instanceof Error ? paymentError.message : "Unable to record test payment.");
    } finally {
      setPayingPayRunId(null);
    }
  }

  async function viewPayRunDetails(run: PayRun) {
    setLoadingPayRunDetailsId(run.id);
    setPayRunDetails(null);
    setError("");
    try {
      const response = await fetch(`${API}/pay-runs/${run.id}`, { headers: authHeaders() });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          Array.isArray(data.message) ? data.message.join(", ") : data.message || "Unable to load pay-run details."
        );
      setPayRunDetails(data);
    } catch (detailsError) {
      setError(detailsError instanceof Error ? detailsError.message : "Unable to load pay-run details.");
    } finally {
      setLoadingPayRunDetailsId(null);
    }
  }

  async function calculatePayRun(run: PayRun) {
    setCalculatingPayRunId(run.id);
    setError("");
    try {
      const response = await fetch(`${API}/pay-runs/${run.id}/calculate`, {
        method: "POST",
        headers: authHeaders(),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to calculate pay run.");
      setPayRuns((current) => current.map((item) => (item.id === data.id ? data : item)));
      setError("");
      setMessage("Pay run calculated successfully.");
    } catch (calculateError) {
      setError(calculateError instanceof Error ? calculateError.message : "Unable to calculate pay run.");
    } finally {
      setCalculatingPayRunId(null);
    }
  }

  const detailLines = payRunDetails?.lines || payRunDetails?.payRunLines || [];

  // Placeholder handlers referenced in JSX but not in earlier snippets
  async function createCompany(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingCompany(true);
    setError("");
    setMessage("");
    const form = event.currentTarget;
    const formData = new FormData(form);
    try {
      const response = await fetch(`${API}/companies`, {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.get("companyName"),
          legalName: formData.get("legalName") || undefined,
          craPayrollAccount: formData.get("craPayrollAccount") || undefined,
          province: formData.get("companyProvince"),
          address: formData.get("address") || undefined,
          city: formData.get("city") || undefined,
          postalCode: formData.get("postalCode") || undefined,
          phone: formData.get("phone") || undefined,
          email: formData.get("companyEmail") || undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to create company.");
      setCompanies((current) => [...current, data]);
      setCompanyId(data.id);
      setShowCompanyForm(false);
      setMessage("Company created successfully.");
      form.reset();
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Unable to create company.");
    } finally {
      setSavingCompany(false);
    }
  }

  function isValidSin(sin: string): boolean {
    if (!/^\d{9}$/.test(sin)) return false;

    const digits = sin.split("").map(Number);
    const sum = digits.reduce((total, digit, index) => {
      if (index % 2 === 1) {
        const doubled = digit * 2;
        return total + (doubled > 9 ? doubled - 9 : doubled);
      }
      return total + digit;
    }, 0);

    return sum % 10 === 0;
  }

  async function saveEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingEmployee(true);
    setError("");
    setMessage("");
    const form = event.currentTarget;
    const formData = new FormData(form);
    const sinRaw = String(formData.get("sin") || "").replace(/\D/g, "").slice(0, 9);

    if (sinRaw.length !== 9) {
      setError("Enter a 9-digit SIN.");
      setSavingEmployee(false);
      return;
    }

    if (!isValidSin(sinRaw)) {
      setError("Enter a valid 9-digit SIN.");
      setSavingEmployee(false);
      return;
    }

    const payload: any = {
      companyId,
      employeeNumber: String(formData.get("employeeNumber") || "").trim() || undefined,
      sin: sinRaw,
      firstName: formData.get("firstName"),
      lastName: formData.get("lastName"),
      email: formData.get("email") || undefined,
      hireDate: formData.get("hireDate"),
      province: formData.get("province"),
      payType: formData.get("payType"),
      payFrequency: formData.get("payFrequency"),
    };
    if (formData.get("salaryRate")) payload.salaryRate = Number(formData.get("salaryRate"));
    if (formData.get("hourlyRate")) payload.hourlyRate = Number(formData.get("hourlyRate"));
    if (formData.get("commissionRate")) payload.commissionRate = Number(formData.get("commissionRate"));
    if (formData.get("vacationPercent")) payload.vacationPercent = Number(formData.get("vacationPercent"));

    // Minimum wage check for hourly employees
    const payType = String(formData.get("payType") || "HOURLY");
    const hourlyRateRaw = formData.get("hourlyRate");
    const province = String(formData.get("province") || "");
    if ((payType === "HOURLY" || payType === "MIXED") && hourlyRateRaw) {
      const hourlyRate = Number(hourlyRateRaw);
      const minWage = MINIMUM_WAGE_BY_PROVINCE[province];
      if (minWage && Number.isFinite(hourlyRate) && hourlyRate < minWage) {
        setError(
          `Hourly rate ${money(hourlyRate)} is below the ${province} minimum wage of ${money(minWage)}.`
        );
        setSavingEmployee(false);
        return;
      }
    }

    try {
      let response: Response;
      let data: any;
      if (editingEmployee) {
        response = await fetch(`${API}/employees/${editingEmployee.id}`, {
          method: "PUT",
          headers: { ...authHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        data = await response.json();
      } else {
        response = await fetch(`${API}/employees`, {
          method: "POST",
          headers: { ...authHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        data = await response.json();
      }
      if (!response.ok) throw new Error(data.message || "Unable to save employee.");
      setEmployees((current) =>
        editingEmployee
          ? current.map((e) => (e.id === data.id ? data : e))
          : [...current, data]
      );
      setShowEmployeeForm(false);
      setEditingEmployee(null);
      setMessage(editingEmployee ? "Employee updated successfully." : "Employee created successfully.");
      form.reset();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save employee.");
    } finally {
      setSavingEmployee(false);
    }
  }

  function startEditingEmployee(employee: Employee) {
    setEditingEmployee(employee);
    setShowEmployeeForm(true);
    setError("");
    setMessage("");
  }

  async function deleteEmployee(employee: Employee) {
    if (!window.confirm(`Delete ${employee.firstName} ${employee.lastName}? This cannot be undone.`)) return;
    setError("");
    setMessage("");
    try {
      const response = await fetch(`${API}/employees/${employee.id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.message || "Unable to delete employee.");
      }
      setEmployees((current) => current.filter((e) => e.id !== employee.id));
      setMessage("Employee deleted successfully.");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Unable to delete employee.");
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900">
      <div className="flex min-h-screen">
        <Sidebar companyId={companyId} />
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-10 border-b bg-white px-6 py-4 shadow-sm">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-blue-700">PayrollCloud</h1>
                <p className="text-sm text-slate-500">Dashboard</p>
              </div>
              <div className="flex items-center gap-3">
                <label className="text-sm text-slate-600">
                  Active company
                  <select
                    value={companyId}
                    onChange={(event) => setCompanyId(event.target.value)}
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
                <button
                  onClick={() => {
                    localStorage.removeItem("accessToken");
                    sessionStorage.clear();
                    window.location.href = "/";
                  }}
                  className="rounded-lg border px-4 py-2 text-sm"
                >
                  Sign out
                </button>
              </div>
            </div>
          </header>

          <section className="mx-auto max-w-7xl p-6">
            <h2 className="text-3xl font-bold">Dashboard</h2>
            <p className="mt-2 text-slate-500">
              Select a pay period once, then enter and review hours before creating payroll.
            </p>
            {message && (
              <p className="mt-5 rounded-lg bg-green-50 p-3 text-green-700">{message}</p>
            )}
            {error && (
              <p className="mt-5 rounded-lg bg-red-50 p-3 text-red-700">{error}</p>
            )}

            <div className="mt-8 rounded-xl border border-blue-200 bg-blue-50 p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-xl font-bold text-blue-900">Active pay period</h3>
                  <p className="mt-1 text-sm text-blue-800">
                    Choose frequency and dates once. The same period is used everywhere.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={showPeriodForm ? () => setShowPeriodForm(false) : openPeriodForm}
                  disabled={!companyId}
                  className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:bg-slate-400"
                >
                  {showPeriodForm ? "Close" : activeStart ? "Change pay period" : "Select pay period"}
                </button>
              </div>

              {activeStart && activeEnd ? (
                <>
                  <p
                    className={`mt-4 rounded-lg p-4 font-semibold ${
                      activePeriodExpired ? "bg-red-100 text-red-800" : "bg-white text-blue-900"
                    }`}
                  >
                    {frequencyLabel(activeFrequency)}: {activeStart} - {activeEnd} / Pay date:{" "}
                    {activePayDate}
                  </p>
                  <p
                    className={`mt-3 rounded-lg p-3 text-sm ${
                      activePeriodExpired ? "bg-red-50 text-red-800" : "bg-green-50 text-green-800"
                    }`}
                  >
                    {activePeriodExpired
                      ? "Expired period - select a new period before creating a pay run."
                      : "Selected pay period is current."}
                  </p>
                </>
              ) : (
                <p className="mt-4 rounded-lg bg-white p-4 text-slate-600">
                  No active pay period selected.
                </p>
              )}

              {showPeriodForm && (
                <form
                  onSubmit={applyPeriod}
                  className="mt-5 grid gap-4 rounded-lg bg-white p-5 md:grid-cols-2"
                >
                  <label className="flex flex-col gap-1 text-sm font-medium">
                    Pay frequency
                    <select
                      value={periodDraftFrequency}
                      onChange={(event) => {
                        const frequency = event.currentTarget.value;
                        setPeriodDraftFrequency(frequency);
                        const end = automaticEnd(periodDraftStart, frequency);
                        if (end) setPeriodDraftEnd(end);
                      }}
                      className="rounded border p-3"
                    >
                      <option value="DAILY">Daily</option>
                      <option value="WEEKLY">Weekly</option>
                      <option value="BI_WEEKLY">Bi-weekly</option>
                      <option value="SEMI_MONTHLY">Semi-monthly</option>
                      <option value="MONTHLY">Monthly</option>
                    </select>
                  </label>
                  <p className="rounded border bg-blue-50 p-3 text-sm text-blue-900">
                    {periodDraftFrequency === "WEEKLY"
                      ? "Weekly periods must contain exactly 7 calendar days."
                      : periodDraftFrequency === "BI_WEEKLY"
                      ? "Bi-weekly periods must contain exactly 14 calendar days."
                      : periodDraftFrequency === "DAILY"
                      ? "Daily periods must contain exactly 1 calendar day."
                      : "Choose the company's defined period dates."}
                  </p>
                  <label className="flex flex-col gap-1 text-sm font-medium">
                    Period start
                    <input
                      type="date"
                      required
                      value={periodDraftStart}
                      onChange={(event) => {
                        const start = event.currentTarget.value;
                        setPeriodDraftStart(start);
                        const end = automaticEnd(start, periodDraftFrequency);
                        if (end) setPeriodDraftEnd(end);
                      }}
                      className="rounded border p-3"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium">
                    Period end
                    <input
                      type="date"
                      required
                      value={periodDraftEnd}
                      onChange={(event) => setPeriodDraftEnd(event.currentTarget.value)}
                      className="rounded border p-3"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium">
                    Pay date
                    <input
                      type="date"
                      required
                      value={periodDraftPayDate}
                      onChange={(event) => setPeriodDraftPayDate(event.currentTarget.value)}
                      className="rounded border p-3"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={savingPeriod}
                    className="self-end rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white disabled:bg-slate-400"
                  >
                    {savingPeriod ? "Applying..." : "Apply pay period"}
                  </button>
                </form>
              )}
            </div>

            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl bg-white p-5 shadow-sm">
                <p className="text-sm text-slate-500">Companies</p>
                <p className="mt-2 text-3xl font-bold">{companies.length}</p>
              </div>
              <div className="rounded-xl bg-white p-5 shadow-sm">
                <p className="text-sm text-slate-500">Employees</p>
                <p className="mt-2 text-3xl font-bold">{employees.length}</p>
              </div>
              <div className="rounded-xl bg-white p-5 shadow-sm">
                <p className="text-sm text-slate-500">Pay runs</p>
                <p className="mt-2 text-3xl font-bold">{payRuns.length}</p>
              </div>
              <div className="rounded-xl bg-white p-5 shadow-sm">
                <p className="text-sm text-slate-500">Active company</p>
                <p className="mt-2 truncate text-lg font-bold">
                  {selectedCompany?.name || "None"}
                </p>
              </div>
            </div>

            <div className="mt-8 rounded-xl bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-xl font-bold">Companies</h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowCompanyForm(!showCompanyForm);
                    setError("");
                    setMessage("");
                  }}
                  className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white"
                >
                  {showCompanyForm ? "Close" : "Add company"}
                </button>
              </div>
              {showCompanyForm && (
                <form
                  onSubmit={createCompany}
                  className="mt-6 grid gap-4 rounded-lg bg-blue-50 p-5 md:grid-cols-2"
                >
                  <input
                    name="companyName"
                    required
                    placeholder="Company name *"
                    className="rounded border p-3"
                  />
                  <select
                    name="companyProvince"
                    required
                    defaultValue=""
                    className="rounded border p-3"
                  >
                    <option value="">Select province *</option>
                    {provinces.map((province) => (
                      <option key={province} value={province}>
                        {province}
                      </option>
                    ))}
                  </select>
                  <input name="legalName" placeholder="Legal name" className="rounded border p-3" />
                  <input
                    name="craPayrollAccount"
                    placeholder="CRA payroll account"
                    className="rounded border p-3"
                  />
                  <input name="address" placeholder="Address" className="rounded border p-3" />
                  <input name="city" placeholder="City" className="rounded border p-3" />
                  <input name="postalCode" placeholder="Postal code" className="rounded border p-3" />
                  <input name="phone" placeholder="Phone" className="rounded border p-3" />
                  <input
                    name="companyEmail"
                    type="email"
                    placeholder="Company email"
                    className="rounded border p-3"
                  />
                  <button
                    disabled={savingCompany}
                    className="rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white md:col-span-2"
                  >
                    {savingCompany ? "Saving..." : "Save company"}
                  </button>
                </form>
              )}
            </div>

            <div className="mt-8 rounded-xl bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-xl font-bold">Employees</h3>
                <button
                  type="button"
                  onClick={() => {
                    setEditingEmployee(null);
                    setShowEmployeeForm(true);
                    setError("");
                    setMessage("");
                  }}
                  disabled={!companyId}
                  className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:bg-slate-400"
                >
                  Add employee
                </button>
              </div>
              {showEmployeeForm && (
                <form
                  id="employee-form"
                  onSubmit={saveEmployee}
                  className="mt-6 grid gap-4 rounded-lg bg-blue-50 p-5 md:grid-cols-2"
                >
                  <div className="flex items-center justify-between md:col-span-2">
                    <h4 className="font-semibold">
                      {editingEmployee
                        ? `Edit ${editingEmployee.firstName} ${editingEmployee.lastName}`
                        : "New employee"}
                    </h4>
                    {editingEmployee && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingEmployee(null);
                          setShowEmployeeForm(false);
                        }}
                        className="rounded border px-3 py-1 text-sm"
                      >
                        Cancel edit
                      </button>
                    )}
                  </div>
                  <input
                    name="employeeNumber"
                    defaultValue={editingEmployee?.employeeNumber || ""}
                    placeholder="Employee number (automatic if blank)"
                    className="rounded border p-3"
                  />
                  <input
                    name="sin"
                    required
                    defaultValue={editingEmployee?.sin || ""}
                    placeholder="SIN (9 digits) *"
                    inputMode="numeric"
                    maxLength={9}
                    pattern="[0-9]{9}"
                    onChange={(event) => {
                      const input = event.currentTarget;
                      input.value = input.value.replace(/\D/g, "").slice(0, 9);

                      if (!input.value) {
                        input.setCustomValidity("Enter a 9-digit SIN.");
                        return;
                      }

                      if (input.value.length !== 9) {
                        input.setCustomValidity("Enter a 9-digit SIN.");
                        return;
                      }

                      input.setCustomValidity(
                        isValidSin(input.value) ? "" : "Enter a valid 9-digit SIN."
                      );

                      if (isValidSin(input.value)) {
                        setError("");
                      }
                    }}
                    className="rounded border p-3"
                  />
                  <input
                    name="firstName"
                    required
                    defaultValue={editingEmployee?.firstName || ""}
                    placeholder="First name *"
                    className="rounded border p-3"
                  />
                  <input
                    name="lastName"
                    required
                    defaultValue={editingEmployee?.lastName || ""}
                    placeholder="Last name *"
                    className="rounded border p-3"
                  />
                  <input
                    name="email"
                    type="email"
                    defaultValue={editingEmployee?.email || ""}
                    placeholder="Email"
                    className="rounded border p-3"
                  />
                  <input
                    name="hireDate"
                    type="date"
                    required
                    defaultValue={dateValue(editingEmployee?.hireDate)}
                    className="rounded border p-3"
                  />
                  <select
                    name="province"
                    required
                    defaultValue={editingEmployee?.province || ""}
                    className="rounded border p-3"
                  >
                    <option value="">Select province *</option>
                    {provinces.map((province) => (
                      <option key={province} value={province}>
                        {province}
                      </option>
                    ))}
                  </select>
                  <select
                    name="payType"
                    defaultValue={editingEmployee?.payType || "HOURLY"}
                    className="rounded border p-3"
                  >
                    <option value="SALARY">Salary</option>
                    <option value="HOURLY">Hourly</option>
                    <option value="COMMISSION">Commission</option>
                    <option value="MIXED">Mixed</option>
                  </select>
                  <select
                    name="payFrequency"
                    defaultValue={editingEmployee?.payFrequency || "BI_WEEKLY"}
                    className="rounded border p-3"
                  >
                    <option value="DAILY">Daily</option>
                    <option value="WEEKLY">Weekly</option>
                    <option value="BI_WEEKLY">Bi-weekly</option>
                    <option value="SEMI_MONTHLY">Semi-monthly</option>
                    <option value="MONTHLY">Monthly</option>
                  </select>
                  <input
                    name="salaryRate"
                    type="number"
                    step="0.01"
                    defaultValue={editingEmployee?.salaryRate ?? ""}
                    placeholder="Salary rate"
                    className="rounded border p-3"
                  />
                  <input
                    name="hourlyRate"
                    type="number"
                    step="0.01"
                    defaultValue={editingEmployee?.hourlyRate ?? ""}
                    placeholder="Hourly rate"
                    className="rounded border p-3"
                  />
                  <input
                    name="commissionRate"
                    type="number"
                    step="0.01"
                    defaultValue={editingEmployee?.commissionRate ?? ""}
                    placeholder="Commission rate"
                    className="rounded border p-3"
                  />
                  <input
                    name="vacationPercent"
                    type="number"
                    step="0.01"
                    defaultValue={editingEmployee?.vacationPercent ?? 4}
                    placeholder="Vacation percent"
                    className="rounded border p-3"
                  />
                  <button
                    disabled={savingEmployee}
                    className="rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white md:col-span-2"
                  >
                    {savingEmployee
                      ? "Saving..."
                      : editingEmployee
                      ? "Update employee"
                      : "Save employee"}
                  </button>
                </form>
              )}
              {employees.length === 0 ? (
                <p className="mt-6 text-slate-500">No employees found for this company.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="mt-6 w-full min-w-[720px] text-left text-sm">
                    <thead>
                      <tr className="border-b text-slate-500">
                        <th className="px-3 py-3">Employee</th>
                        <th className="px-3 py-3">Number</th>
                        <th className="px-3 py-3">Pay type</th>
                        <th className="px-3 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {employees.map((employee) => (
                        <tr key={employee.id} className="border-b">
                          <td className="px-3 py-4">
                            {employee.firstName} {employee.lastName}
                          </td>
                          <td className="px-3 py-4">{employee.employeeNumber}</td>
                          <td className="px-3 py-4">{employee.payType}</td>
                          <td className="px-3 py-4">
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => startEditingEmployee(employee)}
                                className="rounded border border-blue-300 px-3 py-1 text-blue-700"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteEmployee(employee)}
                                className="rounded border border-red-300 px-3 py-1 text-red-700"
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div id="time-entries">
              <TimeEntryPanel
                employees={employees}
                payPeriodStart={activeStart}
                payPeriodEnd={activeEnd}
              />
            </div>
            <div id="pay-period-hours">
              <PayPeriodHoursPanel
                employees={employees}
                payPeriodStart={activeStart}
                payPeriodEnd={activeEnd}
              />
            </div>

            <div id="pay-runs" className="mt-8 rounded-xl bg-white p-6 shadow-sm">
              <h3 className="text-xl font-bold">Pay runs</h3>
              <p className="mt-1 text-sm text-slate-500">
                Pay runs for {selectedCompany?.name || "the selected company"}.
              </p>
              {activeStart && activeEnd ? (
                <p className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
                  Current selected period:{" "}
                  <span className="font-semibold">
                    {activeStart} - {activeEnd}
                  </span>{" "}
                  / Pay date: <span className="font-semibold">{activePayDate}</span> /{" "}
                  {frequencyLabel(activeFrequency)}
                </p>
              ) : (
                <p className="mt-4 rounded-lg bg-amber-50 p-4 text-amber-800">
                  Select a new pay period before creating payroll.
                </p>
              )}
              {activePeriodExpired && (
                <p className="mt-3 rounded-lg bg-red-50 p-4 text-red-800">
                  Expired period. Select a new period before creating a pay run.
                </p>
              )}

              <div className="mt-5 rounded-lg border border-blue-200 bg-white p-4">
                <h4 className="font-semibold">Payroll readiness for the current period</h4>
                <p className="text-sm text-slate-500">
                  Review saved hours before selecting employees for the pay run.
                </p>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg bg-green-50 p-3 text-green-800">
                    <span className="text-2xl font-bold">
                      {readiness.filter((item) => item.status === "Ready").length}
                    </span>
                    <br />
                    Ready
                  </div>
                  <div className="rounded-lg bg-amber-50 p-3 text-amber-800">
                    <span className="text-2xl font-bold">{eligibleMissing.length}</span>
                    <br />
                    Missing hours
                  </div>
                  <div className="rounded-lg bg-blue-50 p-3 text-blue-800">
                    <span className="text-2xl font-bold">{selectedEmployeeIds.length}</span>
                    <br />
                    Selected
                  </div>
                </div>
                {selectedMissing.length > 0 && (
                  <p className="mt-4 rounded-lg bg-red-50 p-3 text-red-800">
                    Before creating the pay run, enter valid hours for:{" "}
                    {selectedMissing
                      .map((item) => `${item.employee.firstName} ${item.employee.lastName}`)
                      .join(", ")}
                    .
                  </p>
                )}
                {selectedMissing.length === 0 && eligibleMissing.length > 0 && (
                  <p className="mt-4 rounded-lg bg-amber-50 p-3 text-amber-800">
                    Some eligible employees have no hours entered for this period:{" "}
                    {eligibleMissing
                      .map((item) => `${item.employee.firstName} ${item.employee.lastName}`)
                      .join(", ")}
                    .
                  </p>
                )}

                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <input
                    value={employeeSearch}
                    onChange={(event) => setEmployeeSearch(event.target.value)}
                    placeholder="Search name or employee number"
                    className="rounded border p-3"
                  />
                  <select
                    value={employeeFilter}
                    onChange={(event) => setEmployeeFilter(event.target.value)}
                    className="rounded border p-3"
                  >
                    <option value="ALL">All employees</option>
                    <option value="ELIGIBLE">Eligible</option>
                    <option value="INELIGIBLE">Not eligible</option>
                    <option value="SELECTED">Selected</option>
                  </select>
                </div>

                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[1000px] text-left text-sm">
                    <thead>
                      <tr className="border-b text-slate-500">
                        <th className="px-3 py-3">Include</th>
                        <th className="px-3 py-3">Employee</th>
                        <th className="px-3 py-3">Number</th>
                        <th className="px-3 py-3">Regular</th>
                        <th className="px-3 py-3">Overtime</th>
                        <th className="px-3 py-3">Total</th>
                        <th className="px-3 py-3">Status</th>
                        <th className="px-3 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleEmployees.map(({ employee, eligible, reason, hours, status }) => (
                        <tr key={employee.id} className="border-b">
                          <td className="px-3 py-3">
                            <input
                              type="checkbox"
                              checked={selectedEmployeeIds.includes(employee.id)}
                              disabled={!eligible || status !== "Ready"}
                              onChange={() => toggleEmployee(employee.id)}
                              className="h-4 w-4"
                            />
                          </td>
                          <td className="px-3 py-3 font-medium">
                            {employee.firstName} {employee.lastName}
                          </td>
                          <td className="px-3 py-3">{employee.employeeNumber}</td>
                          <td className="px-3 py-3">
                            {eligible ? hours.regularHours.toFixed(2) : "-"}
                          </td>
                          <td className="px-3 py-3">
                            {eligible ? hours.overtimeHours.toFixed(2) : "-"}
                          </td>
                          <td className="px-3 py-3">
                            {eligible ? hours.totalHours.toFixed(2) : "-"}
                          </td>
                          <td
                            className={`px-3 py-3 font-medium ${
                              status === "Ready"
                                ? "text-green-700"
                                : status === "Not eligible"
                                ? "text-red-700"
                                : "text-amber-700"
                            }`}
                          >
                            {status === "Missing hours"
                              ? "Missing hours"
                              : status === "Ready"
                              ? "Ready"
                              : reason}
                          </td>
                          <td className="px-3 py-3">
                            {eligible && status !== "Ready" ? (
                              <button
                                type="button"
                                onClick={() => focusHours(employee.id)}
                                className="rounded border border-amber-300 px-3 py-1 text-amber-800"
                              >
                                Enter hours
                              </button>
                            ) : status === "Ready" ? (
                              <button
                                type="button"
                                onClick={() => focusHours(employee.id)}
                                className="rounded border border-blue-300 px-3 py-1 text-blue-700"
                              >
                                Edit hours
                              </button>
                            ) : (
                              "-"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {loadingHours && (
                    <p className="py-3 text-sm text-slate-500">Refreshing saved hours...</p>
                  )}
                  {!visibleEmployees.length && (
                    <p className="py-4 text-sm text-slate-500">No employees match.</p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={selectAllEligible}
                    disabled={!activeStart || activePeriodExpired || loadingHours}
                    className="rounded border border-blue-300 px-3 py-2 text-sm text-blue-700 disabled:opacity-50"
                  >
                    Select all eligible
                  </button>
                  <button
                    type="button"
                    onClick={selectVisible}
                    disabled={!activeStart || activePeriodExpired || loadingHours}
                    className="rounded border border-blue-300 px-3 py-2 text-sm text-blue-700 disabled:opacity-50"
                  >
                    Select visible
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedEmployeeIds([])}
                    className="rounded border px-3 py-2 text-sm"
                  >
                    Clear
                  </button>
                </div>

                <button
                  type="button"
                  onClick={createPayRun}
                  disabled={
                    savingPayRun || activePeriodExpired || !activeStart || !selectedEmployeeIds.length
                  }
                  className="mt-5 rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white disabled:bg-slate-400"
                >
                  {activePeriodExpired
                    ? "Select new period first"
                    : savingPayRun
                    ? "Creating..."
                    : "Create pay run from selected period"}
                </button>
              </div>

              {payRuns.length === 0 ? (
                <p className="mt-6 text-slate-500">No pay runs found for this company.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="mt-6 w-full min-w-[1280px] text-left text-sm">
                    <thead>
                      <tr className="border-b text-slate-500">
                        <th className="px-3 py-3">Company</th>
                        <th className="px-3 py-3">Pay run</th>
                        <th className="px-3 py-3">Period</th>
                        <th className="px-3 py-3">Employees</th>
                        <th className="px-3 py-3">Regular</th>
                        <th className="px-3 py-3">Overtime</th>
                        <th className="px-3 py-3">Total hours</th>
                        <th className="px-3 py-3">Gross / deductions / net</th>
                        <th className="px-3 py-3">Status</th>
                        <th className="px-3 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payRuns.map((run) => {
                        const status = String(run.status || "").toUpperCase();
                        return (
                          <tr key={run.id} className="border-b align-top">
                            <td className="px-3 py-4">{selectedCompany?.name}</td>
                            <td className="px-3 py-4">{safeName(run, selectedCompany?.name)}</td>
                            <td className="px-3 py-4">
                              {dateValue(run.payPeriodStart)} - {dateValue(run.payPeriodEnd)}
                              <br />
                              Pay date: {dateValue(run.payDate)}
                            </td>
                            <td className="px-3 py-4">{run.employeeCount ?? "-"}</td>
                            <td className="px-3 py-4">{run.totalRegularHours ?? "-"}</td>
                            <td className="px-3 py-4">{run.totalOvertimeHours ?? "-"}</td>
                            <td className="px-3 py-4">{run.totalHours ?? "-"}</td>
                            <td className="px-3 py-4">
                              {money(run.totalGross)}
                              <br />
                              {money(run.totalDeductions)}
                              <br />
                              {money(run.totalNet)}
                            </td>
                            <td className="px-3 py-4">
                              {run.status || "Created"}
                              {run.finalizedAt && (
                                <div className="mt-1 text-xs text-slate-500">
                                  Finalized {dateValue(run.finalizedAt)}
                                </div>
                              )}
                              {run.paidAt && (
                                <div className="mt-1 text-xs text-green-700">
                                  Paid {dateValue(run.paymentDate || run.paidAt)} /{" "}
                                  {run.paymentMethod || "TEST"}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-4">
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => viewPayRunDetails(run)}
                                  disabled={loadingPayRunDetailsId === run.id}
                                  className="rounded border border-blue-300 px-3 py-1 text-blue-700"
                                >
                                  {loadingPayRunDetailsId === run.id ? "Loading..." : "View details"}
                                </button>
                                {status === "DRAFT" && (
                                  <button
                                    type="button"
                                    onClick={() => calculatePayRun(run)}
                                    disabled={calculatingPayRunId === run.id}
                                    className="rounded border border-green-300 px-3 py-1 text-green-700"
                                  >
                                    {calculatingPayRunId === run.id ? "Calculating..." : "Calculate"}
                                  </button>
                                )}
                                {status === "CALCULATED" && (
                                  <button
                                    type="button"
                                    onClick={() => finalizePayRun(run)}
                                    disabled={finalizingPayRunId === run.id}
                                    className="rounded border border-purple-300 px-3 py-1 text-purple-700"
                                  >
                                    {finalizingPayRunId === run.id
                                      ? "Finalizing..."
                                      : "Finalize payroll"}
                                  </button>
                                )}
                                {status === "FINALIZED" && (
                                  <button
                                    type="button"
                                    onClick={() => openPaymentDialog(run)}
                                    className="rounded border border-orange-300 px-3 py-1 text-orange-700"
                                  >
                                    Record test payment
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {paymentRun && (
                <form
                  onSubmit={markPayRunPaid}
                  className="mt-6 rounded-xl border border-orange-200 bg-orange-50 p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h4 className="text-xl font-bold text-orange-900">Record test payment</h4>
                      <p className="mt-1 text-sm text-orange-800">
                        {safeName(paymentRun, selectedCompany?.name)}
                      </p>
                      <p className="mt-1 text-sm text-orange-800">
                        This records PAID in the database only. It does not send money.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPaymentRun(null)}
                      className="rounded border bg-white px-3 py-1 text-sm"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="mt-4 grid gap-4 md:grid-cols-3">
                    <label className="flex flex-col gap-1 text-sm font-medium">
                      Payment date
                      <input
                        type="date"
                        required
                        value={paymentDateDraft}
                        onChange={(event) => setPaymentDateDraft(event.currentTarget.value)}
                        className="rounded border p-3"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-sm font-medium">
                      Payment method
                      <select
                        value={paymentMethodDraft}
                        onChange={(event) => setPaymentMethodDraft(event.currentTarget.value)}
                        className="rounded border p-3"
                      >
                        <option value="TEST">TEST</option>
                        <option value="DIRECT_DEPOSIT">Direct deposit</option>
                        <option value="CHEQUE">Cheque</option>
                        <option value="CASH">Cash</option>
                        <option value="OTHER">Other</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-sm font-medium">
                      Payment reference
                      <input
                        value={paymentReferenceDraft}
                        onChange={(event) => setPaymentReferenceDraft(event.currentTarget.value)}
                        placeholder="Optional reference"
                        className="rounded border p-3"
                      />
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={payingPayRunId === paymentRun.id}
                    className="mt-4 rounded-lg bg-orange-700 px-5 py-3 font-semibold text-white disabled:bg-slate-400"
                  >
                    {payingPayRunId === paymentRun.id ? "Recording..." : "Mark test payment paid"}
                  </button>
                </form>
              )}

              {payRunDetails && (
                <div
                  className="mt-6 rounded-xl border border-blue-200 bg-blue-50 p-5"
                  data-testid="pay-run-details"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h4 className="text-xl font-bold text-blue-900">Pay-run details</h4>
                      <p className="mt-1 text-sm text-blue-800">
                        Read-only information returned by the API.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPayRunDetails(null)}
                      className="rounded border border-blue-300 bg-white px-3 py-1 text-sm text-blue-700"
                    >
                      Close
                    </button>
                  </div>
                  <div className="mt-4 grid gap-3 text-sm md:grid-cols-3">
                    <p>
                      <span className="font-semibold">Pay-run ID:</span> {payRunDetails.id}
                    </p>
                    <p>
                      <span className="font-semibold">Status:</span>{" "}
                      {payRunDetails.status || "-"}
                    </p>
                    <p>
                      <span className="font-semibold">Finalized:</span>{" "}
                      {payRunDetails.finalizedAt
                        ? `${dateValue(payRunDetails.finalizedAt)}${
                            payRunDetails.finalizedBy
                              ? ` by ${payRunDetails.finalizedBy}`
                              : ""
                          }`
                        : "Not finalized"}
                    </p>
                    <p>
                      <span className="font-semibold">Paid:</span>{" "}
                      {payRunDetails.paidAt
                        ? `${dateValue(payRunDetails.paymentDate || payRunDetails.paidAt)} / ${
                            payRunDetails.paymentMethod || "TEST"
                          }${
                            payRunDetails.paymentReference
                              ? ` / ${payRunDetails.paymentReference}`
                              : ""
                          }`
                        : "Not paid"}
                    </p>
                    <p>
                      <span className="font-semibold">Frequency:</span>{" "}
                      {frequencyLabel(payRunDetails.frequency)}
                    </p>
                    <p>
                      <span className="font-semibold">Period:</span>{" "}
                      {dateValue(payRunDetails.payPeriodStart)} -{" "}
                      {dateValue(payRunDetails.payPeriodEnd)}
                    </p>
                    <p>
                      <span className="font-semibold">Pay date:</span>{" "}
                      {dateValue(payRunDetails.payDate)}
                    </p>
                    <p>
                      <span className="font-semibold">Gross / deductions / net:</span>{" "}
                      {money(payRunDetails.totalGross)} / {money(payRunDetails.totalDeductions)} /{" "}
                      {money(payRunDetails.totalNet)}
                    </p>
                  </div>
                  {detailLines.length === 0 ? (
                    <p className="mt-5 rounded-lg bg-white p-4 text-sm text-slate-600">
                      No pay-run lines returned.
                    </p>
                  ) : (
                    <div className="mt-5 overflow-x-auto">
                      <h5 className="mb-2 font-semibold text-blue-900">
                        Employee calculations and CRA rulesets
                      </h5>
                      <table className="w-full min-w-[1200px] text-left text-xs">
                        <thead>
                          <tr className="border-b border-blue-200">
                            <th className="px-2 py-2">Employee</th>
                            <th className="px-2 py-2">Employee province</th>
                            <th className="px-2 py-2">ruleSetId</th>
                            <th className="px-2 py-2">Ruleset province</th>
                            <th className="px-2 py-2">Ruleset version</th>
                            <th className="px-2 py-2">Regular</th>
                            <th className="px-2 py-2">Overtime</th>
                            <th className="px-2 py-2">Gross</th>
                            <th className="px-2 py-2">Federal tax</th>
                            <th className="px-2 py-2">Provincial tax</th>
                            <th className="px-2 py-2">Deductions</th>
                            <th className="px-2 py-2">Net</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detailLines.map((line, index) => {
                            const employee = line.employee;
                            const rules = line.ruleSet;
                            const employeeName =
                              line.employeeName ||
                              (employee
                                ? `${employee.firstName || ""} ${employee.lastName || ""}`.trim()
                                : line.employeeId) ||
                              "-";
                            return (
                              <tr key={String(line.id || index)} className="border-b border-blue-100">
                                <td className="px-2 py-2">{employeeName}</td>
                                <td className="px-2 py-2">
                                  {line.province || employee?.province || "-"}
                                </td>
                                <td className="px-2 py-2">
                                  {line.ruleSetId || rules?.id || rules?.ruleSetId || "Not returned"}
                                </td>
                                <td className="px-2 py-2">
                                  {rules?.province || "Not returned"}
                                </td>
                                <td className="px-2 py-2">
                                  {rules?.version || "Not returned"}
                                </td>
                                <td className="px-2 py-2">
                                  {String(line.regularHours ?? "-")}
                                </td>
                                <td className="px-2 py-2">
                                  {String(line.overtimeHours ?? "-")}
                                </td>
                                <td className="px-2 py-2">{money(line.grossPay)}</td>
                                <td className="px-2 py-2">{money(line.federalTax)}</td>
                                <td className="px-2 py-2">{money(line.provincialTax)}</td>
                                <td className="px-2 py-2">{money(line.totalDeductions)}</td>
                                <td className="px-2 py-2">{money(line.netPay)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}