"use client";

import { useEffect, useMemo, useState } from "react";

const API = "http://localhost:3001/api";
const CUSTOM_REASON = "CUSTOM";

const TERMINATION_REASONS = [
  ["A00", "Work ended because there was no more work or the contract/season ended"],
  ["A01", "Employer closed because of bankruptcy or receivership"],
  ["B00", "Strike or lockout"],
  ["D00", "Employee stopped working because of illness or injury"],
  ["E00", "Employee resigned"],
  ["E02", "Employee resigned to follow a spouse or partner"],
  ["E03", "Employee resigned to return to school"],
  ["E04", "Employee resigned for health reasons"],
  ["E05", "Employee voluntarily retired"],
  ["E06", "Employee resigned to take another job"],
  ["E09", "Employee resigned because the employer moved"],
  ["E10", "Employee resigned to care for a dependent"],
  ["E11", "Employee left to become self-employed"],
  ["F00", "Employee started maternity leave"],
  ["G00", "Employee was required to retire"],
  ["G07", "Employee retired because of an approved workforce reduction"],
  ["H00", "Employee is participating in a work-sharing program"],
  ["J00", "Employee left for apprenticeship or training"],
  ["K00", "Another reason not listed"],
  ["K12", "Payroll frequency changed"],
  ["K13", "Company ownership changed"],
  ["K14", "ROE requested by Employment Insurance"],
  ["K16", "Employee requested the ROE"],
  ["K17", "Payroll service provider changed"],
  ["M00", "Employer dismissed the employee"],
  ["M08", "Employee was dismissed during the probation period"],
  ["N00", "Employee is on an unpaid leave of absence"],
  ["P00", "Employee started parental leave"],
  ["Z00", "Employee left for compassionate care or family caregiver leave"],
] as const;

type Company = { id: string; name: string };
type Employee = { id: string; employeeNumber: string; firstName: string; lastName: string; email?: string; province: string; payType: string; payFrequency: string; isActive?: boolean; terminationDate?: string; terminationReason?: string };

function dateOnly(value?: string) { return value ? value.slice(0, 10) : ""; }
function apiMessage(data: any, fallback: string) { return Array.isArray(data?.message) ? data.message.join(", ") : data?.message || fallback; }

export default function EmployeesPage() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState("");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"ACTIVE" | "INACTIVE" | "ALL">("ACTIVE");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [target, setTarget] = useState<Employee | null>(null);
  const [terminationDate, setTerminationDate] = useState("");
  const [reasonCode, setReasonCode] = useState("");
  const [customReason, setCustomReason] = useState("");

  const headers = () => ({ Authorization: `Bearer ${localStorage.getItem("accessToken") || ""}` });

  useEffect(() => {
    if (!localStorage.getItem("accessToken")) { window.location.href = "/"; return; }
    fetch(`${API}/companies`, { headers: headers() })
      .then(async (response) => { if (!response.ok) throw new Error("Unable to load companies."); return response.json(); })
      .then((data) => { const list = Array.isArray(data) ? data : []; setCompanies(list); if (list[0]) setCompanyId(list[0].id); })
      .catch((loadError) => setError(loadError.message));
  }, []);

  async function loadEmployees() {
    if (!companyId) return;
    try {
      const response = await fetch(`${API}/employees?companyId=${encodeURIComponent(companyId)}`, { headers: headers() });
      if (!response.ok) throw new Error("Unable to load employees.");
      const data = await response.json();
      setEmployees(Array.isArray(data) ? data : []);
    } catch (loadError) { setError(loadError instanceof Error ? loadError.message : "Unable to load employees."); }
  }

  useEffect(() => { loadEmployees(); }, [companyId]);

  const filteredEmployees = useMemo(() => {
    const query = search.trim().toLowerCase();
    return employees.filter((employee) => {
      const active = employee.isActive !== false;
      const matchesStatus = status === "ALL" || (status === "ACTIVE" ? active : !active);
      const text = `${employee.firstName} ${employee.lastName} ${employee.employeeNumber} ${employee.email || ""}`.toLowerCase();
      return matchesStatus && (!query || text.includes(query));
    });
  }, [employees, search, status]);

  function openTermination(employee: Employee) {
    setTarget(employee);
    setTerminationDate(dateOnly(employee.terminationDate) || new Date().toISOString().slice(0, 10));
    setReasonCode("");
    setCustomReason("");
    setError("");
    setMessage("");
  }

  function closeTermination() { setTarget(null); setTerminationDate(""); setReasonCode(""); setCustomReason(""); }

  const selectedReason = reasonCode === CUSTOM_REASON ? customReason.trim() : TERMINATION_REASONS.find(([code]) => code === reasonCode)?.[1] || "";

  async function confirmDeactivation() {
    if (!target) return;
    if (!terminationDate || !reasonCode || (reasonCode === CUSTOM_REASON && !customReason.trim())) { setError("Termination date and reason are required."); return; }
    setBusyId(target.id); setError(""); setMessage("");
    try {
      const response = await fetch(`${API}/employees/${target.id}`, { method: "PATCH", headers: { ...headers(), "Content-Type": "application/json" }, body: JSON.stringify({ isActive: false, terminationDate, terminationReason: reasonCode === CUSTOM_REASON ? `CUSTOM: ${customReason.trim()}` : `${reasonCode}: ${selectedReason}` }) });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(apiMessage(data, "Unable to deactivate employee."));
      setMessage(`${target.firstName} ${target.lastName} was deactivated.`); closeTermination(); await loadEmployees();
    } catch (toggleError) { setError(toggleError instanceof Error ? toggleError.message : "Unable to deactivate employee."); }
    finally { setBusyId(null); }
  }

  async function reactivateEmployee(employee: Employee) {
    if (!window.confirm(`Reactivate ${employee.firstName} ${employee.lastName}?`)) return;
    setBusyId(employee.id); setError(""); setMessage("");
    try {
      const response = await fetch(`${API}/employees/${employee.id}`, { method: "PATCH", headers: { ...headers(), "Content-Type": "application/json" }, body: JSON.stringify({ isActive: true, terminationDate: null, terminationReason: null }) });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(apiMessage(data, "Unable to reactivate employee."));
      setMessage(`${employee.firstName} ${employee.lastName} was reactivated.`); await loadEmployees();
    } catch (toggleError) { setError(toggleError instanceof Error ? toggleError.message : "Unable to reactivate employee."); }
    finally { setBusyId(null); }
  }

  return <main className="min-h-screen bg-slate-100 text-slate-900"><header className="border-b bg-white px-6 py-4 shadow-sm"><div className="mx-auto flex max-w-7xl items-center justify-between gap-4"><div><h1 className="text-2xl font-bold text-blue-700">PayrollCloud</h1><p className="text-sm text-slate-500">Employee management</p></div><div className="flex items-center gap-3"><select value={companyId} onChange={(event) => setCompanyId(event.target.value)} className="rounded-lg border px-3 py-2"><option value="">Select company</option>{companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select><a href="/dashboard" className="rounded-lg border px-4 py-2 text-sm">Dashboard</a></div></div></header><section className="mx-auto max-w-7xl p-6"><div className="rounded-xl bg-white p-6 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="text-3xl font-bold">Employees</h2><p className="mt-2 text-slate-500">{companies.find((company) => company.id === companyId)?.name || "Select a company"}</p></div><a href="/dashboard/employees/new" className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white">Add employee</a></div>{message && <p className="mt-5 rounded-lg bg-green-50 p-3 text-green-700">{message}</p>}{error && <p className="mt-5 rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}<div className="mt-6 grid gap-3 md:grid-cols-[1fr_190px]"><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by employee name, number, or email" className="rounded-lg border p-3" /><select value={status} onChange={(event) => setStatus(event.target.value as typeof status)} className="rounded-lg border p-3"><option value="ACTIVE">Active employees</option><option value="INACTIVE">Inactive employees</option><option value="ALL">All employees</option></select></div></div>{target && <div className="mt-6 rounded-xl border border-red-200 bg-white p-6 shadow-sm"><h3 className="text-xl font-bold text-red-700">Deactivate {target.firstName} {target.lastName}</h3><p className="mt-2 text-sm text-slate-600">Choose the reason that best explains why the employee stopped working.</p><div className="mt-5 grid gap-4 md:grid-cols-2"><label className="flex flex-col gap-2 font-medium">Termination date<input type="date" value={terminationDate} onChange={(event) => setTerminationDate(event.target.value)} required className="rounded-lg border p-3 font-normal" /></label><label className="flex flex-col gap-2 font-medium">Why is the employee leaving?<select value={reasonCode} onChange={(event) => setReasonCode(event.target.value)} required className="rounded-lg border p-3 font-normal"><option value="">Select a reason</option>{TERMINATION_REASONS.map(([code, label]) => <option key={code} value={code}>{label} ({code})</option>)}<option value={CUSTOM_REASON}>Another reason — I will enter it</option></select></label></div>{reasonCode === CUSTOM_REASON && <label className="mt-4 flex flex-col gap-2 font-medium">Enter the reason<input value={customReason} onChange={(event) => setCustomReason(event.target.value)} required placeholder="Describe why the employee is leaving" className="rounded-lg border p-3 font-normal" /></label>}<div className="mt-5 flex gap-3"><button disabled={busyId === target.id} onClick={confirmDeactivation} className="rounded-lg bg-red-700 px-5 py-3 font-semibold text-white disabled:opacity-50">{busyId === target.id ? "Saving..." : "Confirm deactivation"}</button><button onClick={closeTermination} className="rounded-lg border px-5 py-3 font-semibold">Cancel</button></div></div>}<div className="mt-6 overflow-x-auto rounded-xl bg-white shadow-sm">{!companyId ? <p className="p-6 text-slate-500">Select a company to view employees.</p> : filteredEmployees.length === 0 ? <p className="p-6 text-slate-500">No employees match the selected filters.</p> : <table className="w-full min-w-[1050px] text-left text-sm"><thead><tr className="border-b text-slate-500"><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Number</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Province</th><th className="px-4 py-3">Pay type</th><th className="px-4 py-3">Frequency</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Termination</th><th className="px-4 py-3">Actions</th></tr></thead><tbody>{filteredEmployees.map((employee) => { const active = employee.isActive !== false; return <tr key={employee.id} className="border-b"><td className="px-4 py-4 font-medium">{employee.firstName} {employee.lastName}</td><td className="px-4 py-4">{employee.employeeNumber}</td><td className="px-4 py-4">{employee.email || "—"}</td><td className="px-4 py-4">{employee.province}</td><td className="px-4 py-4">{employee.payType}</td><td className="px-4 py-4">{employee.payFrequency}</td><td className="px-4 py-4"><span className={`rounded-full px-2 py-1 text-xs ${active ? "bg-green-100 text-green-700" : "bg-slate-200 text-slate-600"}`}>{active ? "Active" : "Inactive"}</span></td><td className="px-4 py-4">{employee.terminationDate ? <span title={employee.terminationReason || ""}>{dateOnly(employee.terminationDate)}<span className="block max-w-[220px] truncate text-xs text-slate-500">{employee.terminationReason || "—"}</span></span> : "—"}</td><td className="px-4 py-4">{active ? <button disabled={busyId === employee.id} onClick={() => openTermination(employee)} className="rounded border border-red-300 px-3 py-1 text-red-700 disabled:opacity-50">Deactivate</button> : <button disabled={busyId === employee.id} onClick={() => reactivateEmployee(employee)} className="rounded border border-green-300 px-3 py-1 text-green-700 disabled:opacity-50">{busyId === employee.id ? "Saving..." : "Reactivate"}</button>}</td></tr>; })}</tbody></table>}</div></section></main>;
}
