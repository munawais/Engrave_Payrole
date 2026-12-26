"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

const API = "http://localhost:3001/api";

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
  payType: string;
  payFrequency: string;
  salaryRate?: number | string;
  hourlyRate?: number | string;
  commissionRate?: number | string;
  vacationPercent?: number | string;
  isActive?: boolean;
};
type TimeEntry = {
  id: string;
  employeeId: string;
  workDate: string;
  regularHours: number | string;
  overtimeHours: number | string;
  notes?: string;
};
type PayRun = {
  id: string;
  name: string;
  payPeriodStart: string;
  payPeriodEnd: string;
  payDate: string;
  frequency: string;
  status?: string;
  totalGross?: number | string;
  totalDeductions?: number | string;
  totalNet?: number | string;
};

function dateValue(value?: string) {
  return value ? value.slice(0, 10) : "";
}
function money(value?: number | string) {
  return Number(value || 0).toLocaleString("en-CA", { style: "currency", currency: "CAD" });
}
function apiMessage(data: any, fallback: string) {
  return Array.isArray(data?.message) ? data.message.join(", ") : data?.message || fallback;
}
function isValidSin(value: string) {
  if (!/^\d{9}$/.test(value)) return false;
  let total = 0;
  for (let index = 0; index < value.length; index++) {
    let digit = Number(value[index]);
    if (index % 2 === 1) { digit *= 2; if (digit > 9) digit -= 9; }
    total += digit;
  }
  return total % 10 === 0;
}
function frequencyLabel(value: string) {
  return value.toLowerCase().replaceAll("_", "-").replace(/^./, (letter) => letter.toUpperCase());
}
function displayDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
}

export default function DashboardOptionA() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [payRuns, setPayRuns] = useState<PayRun[]>([]);
  const [companyId, setCompanyId] = useState("");
  const [search, setSearch] = useState("");
  const [employeeStatus, setEmployeeStatus] = useState("ACTIVE");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [showCompanyForm, setShowCompanyForm] = useState(false);
  const [showEmployeeForm, setShowEmployeeForm] = useState(false);
  const [showTimeForm, setShowTimeForm] = useState(false);
  const [showPayRunForm, setShowPayRunForm] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [editingEntry, setEditingEntry] = useState<TimeEntry | null>(null);
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [payPeriodEnd, setPayPeriodEnd] = useState("");
  const [payRunName, setPayRunName] = useState("");
  const [saving, setSaving] = useState(false);
  const [calculatingId, setCalculatingId] = useState<string | null>(null);

  const selectedCompany = companies.find((company) => company.id === companyId);
  const token = () => localStorage.getItem("accessToken");
  const authHeaders = () => ({ Authorization: `Bearer ${token()}` });

  useEffect(() => {
    if (!token()) { window.location.href = "/"; return; }
    fetch(`${API}/companies`, { headers: authHeaders() })
      .then((response) => response.json())
      .then((data) => { const list = Array.isArray(data) ? data : []; setCompanies(list); if (list.length) setCompanyId(list[0].id); })
      .catch(() => setError("Unable to load companies."));
  }, []);

  useEffect(() => {
    if (!companyId) { setEmployees([]); setEntries([]); setPayRuns([]); return; }
    const headers = authHeaders();
    fetch(`${API}/employees?companyId=${companyId}`, { headers }).then((response) => response.json()).then((data) => setEmployees(Array.isArray(data) ? data : [])).catch(() => setError("Unable to load employees."));
    fetch(`${API}/time-entries`, { headers }).then((response) => response.json()).then((data) => setEntries(Array.isArray(data) ? data.filter((entry) => employees.some((employee) => employee.id === entry.employeeId)) : [])).catch(() => setError("Unable to load time entries."));
    fetch(`${API}/pay-runs?companyId=${companyId}`, { headers }).then((response) => response.json()).then((data) => setPayRuns(Array.isArray(data) ? data : [])).catch(() => setError("Unable to load pay runs."));
  }, [companyId]);

  const filteredEmployees = useMemo(() => {
    const value = search.trim().toLowerCase();
    return employees.filter((employee) => {
      const active = employee.isActive !== false;
      const statusMatch = employeeStatus === "ALL" || (employeeStatus === "ACTIVE" && active) || (employeeStatus === "INACTIVE" && !active);
      const searchMatch = !value || `${employee.firstName} ${employee.lastName}`.toLowerCase().includes(value) || employee.employeeNumber.toLowerCase().includes(value) || employee.email?.toLowerCase().includes(value);
      return statusMatch && searchMatch;
    });
  }, [employees, search, employeeStatus]);

  function resetMessages() { setError(""); setMessage(""); }
  function isUnavailable(employee: Employee) { return Boolean(payPeriodEnd && employee.hireDate && dateValue(employee.hireDate) > payPeriodEnd); }
  function employeeName(id: string) { const employee = employees.find((item) => item.id === id); return employee ? `${employee.firstName} ${employee.lastName}` : "Unknown employee"; }
  function toggleEmployee(employee: Employee) { if (isUnavailable(employee)) return; setSelectedEmployeeIds((current) => current.includes(employee.id) ? current.filter((id) => id !== employee.id) : [...current, employee.id]); }
  function updateGeneratedName(start: string, end: string, frequency = "BI_WEEKLY") { if (selectedCompany && start && end) setPayRunName(`${selectedCompany.name} — ${frequencyLabel(frequency)} ${displayDate(start)}–${displayDate(end)}`); }

  async function createCompany(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setSaving(true); resetMessages();
    try { const response = await fetch(`${API}/companies`, { method: "POST", headers: { ...authHeaders(), "Content-Type": "application/json" }, body: JSON.stringify({ name: form.get("companyName"), legalName: form.get("legalName") || undefined, craPayrollAccount: form.get("craPayrollAccount") || undefined, province: form.get("companyProvince"), address: form.get("address") || undefined, city: form.get("city") || undefined, postalCode: form.get("postalCode") || undefined, phone: form.get("phone") || undefined, email: form.get("companyEmail") || undefined }) }); const data = await response.json(); if (!response.ok) throw new Error(apiMessage(data, "Unable to create company.")); setCompanies((current) => [data, ...current]); setCompanyId(data.id); setShowCompanyForm(false); setMessage("Company created successfully."); } catch (submitError) { setError(submitError instanceof Error ? submitError.message : "Unable to create company."); } finally { setSaving(false); }
  }

  async function saveEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); const editing = Boolean(editingEmployee); setSaving(true); resetMessages();
    const body = { ...(editing ? {} : { companyId }), employeeNumber: form.get("employeeNumber"), sin: form.get("sin"), firstName: form.get("firstName"), lastName: form.get("lastName"), email: form.get("email") || undefined, province: form.get("province"), hireDate: form.get("hireDate"), payType: form.get("payType"), payFrequency: form.get("payFrequency"), salaryRate: Number(form.get("salaryRate") || 0), hourlyRate: Number(form.get("hourlyRate") || 0), commissionRate: Number(form.get("commissionRate") || 0), vacationPercent: Number(form.get("vacationPercent") || 4) };
    try { const response = await fetch(editing ? `${API}/employees/${editingEmployee?.id}` : `${API}/employees`, { method: editing ? "PATCH" : "POST", headers: { ...authHeaders(), "Content-Type": "application/json" }, body: JSON.stringify(body) }); const data = await response.json(); if (!response.ok) throw new Error(apiMessage(data, "Unable to save employee.")); setEmployees((current) => editing ? current.map((item) => item.id === data.id ? data : item) : [data, ...current]); setEditingEmployee(null); setShowEmployeeForm(false); setMessage(editing ? "Employee updated successfully." : "Employee created successfully."); } catch (submitError) { setError(submitError instanceof Error ? submitError.message : "Unable to save employee."); } finally { setSaving(false); }
  }

  async function deactivateEmployee(employee: Employee) {
    if (!window.confirm(`Deactivate ${employee.firstName} ${employee.lastName}?`)) return;
    try { const response = await fetch(`${API}/employees/${employee.id}`, { method: "PATCH", headers: { ...authHeaders(), "Content-Type": "application/json" }, body: JSON.stringify({ isActive: false }) }); const data = await response.json(); if (!response.ok) throw new Error(apiMessage(data, "Unable to deactivate employee.")); setEmployees((current) => current.map((item) => item.id === data.id ? data : item)); setMessage("Employee deactivated successfully."); } catch (submitError) { setError(submitError instanceof Error ? submitError.message : "Unable to deactivate employee."); }
  }

  async function saveTimeEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); const editing = Boolean(editingEntry); const employeeId = String(form.get("employeeId")); const workDate = String(form.get("workDate")); const regularHours = Number(form.get("regularHours") || 0); const overtimeHours = Number(form.get("overtimeHours") || 0); const employee = employees.find((item) => item.id === employeeId);
    resetMessages(); if (employee?.hireDate && workDate < dateValue(employee.hireDate)) { setError("Work date cannot be before the employee hire date."); return; } if (regularHours < 0 || overtimeHours < 0 || regularHours + overtimeHours > 24) { setError("Combined regular and overtime hours cannot exceed 24 hours per day."); return; }
    setSaving(true);
    try { const response = await fetch(editing ? `${API}/time-entries/${editingEntry?.id}` : `${API}/time-entries`, { method: editing ? "PATCH" : "POST", headers: { ...authHeaders(), "Content-Type": "application/json" }, body: JSON.stringify({ employeeId, workDate, regularHours, overtimeHours, notes: form.get("notes") || undefined }) }); const data = await response.json(); if (!response.ok) throw new Error(apiMessage(data, "Unable to save time entry.")); setEntries((current) => editing ? current.map((item) => item.id === data.id ? data : item) : [data, ...current]); setEditingEntry(null); setShowTimeForm(false); setMessage(editing ? "Time entry updated successfully." : "Time entry added successfully."); } catch (submitError) { setError(submitError instanceof Error ? submitError.message : "Unable to save time entry."); } finally { setSaving(false); }
  }

  async function deleteTimeEntry(entry: TimeEntry) { if (!window.confirm("Delete this time entry?")) return; try { const response = await fetch(`${API}/time-entries/${entry.id}`, { method: "DELETE", headers: authHeaders() }); const data = await response.json().catch(() => null); if (!response.ok) throw new Error(apiMessage(data, "Unable to delete time entry.")); setEntries((current) => current.filter((item) => item.id !== entry.id)); setMessage("Time entry deleted successfully."); } catch (submitError) { setError(submitError instanceof Error ? submitError.message : "Unable to delete time entry."); } }

  async function createPayRun(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setSaving(true); resetMessages();
    try { const response = await fetch(`${API}/pay-runs`, { method: "POST", headers: { ...authHeaders(), "Content-Type": "application/json" }, body: JSON.stringify({ companyId, name: form.get("payRunName"), payPeriodStart: form.get("payPeriodStart"), payPeriodEnd: form.get("payPeriodEnd"), payDate: form.get("payDate"), frequency: form.get("payRunFrequency"), employeeIds: selectedEmployeeIds }) }); const data = await response.json(); if (!response.ok) throw new Error(apiMessage(data, "Unable to create pay run.")); setPayRuns((current) => [data, ...current]); setShowPayRunForm(false); setSelectedEmployeeIds([]); setPayPeriodEnd(""); setMessage("Pay run created. Click Calculate to process it."); } catch (submitError) { setError(submitError instanceof Error ? submitError.message : "Unable to create pay run."); } finally { setSaving(false); }
  }

  async function calculatePayRun(payRun: PayRun) { setCalculatingId(payRun.id); resetMessages(); try { const response = await fetch(`${API}/pay-runs/${payRun.id}/calculate`, { method: "POST", headers: authHeaders() }); const data = await response.json(); if (!response.ok) throw new Error(apiMessage(data, "Unable to calculate pay run.")); setPayRuns((current) => current.map((item) => item.id === data.id ? data : item)); setMessage("Pay run calculated successfully."); } catch (submitError) { setError(submitError instanceof Error ? submitError.message : "Unable to calculate pay run."); } finally { setCalculatingId(null); } }

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900"><header className="bg-white px-6 py-4 shadow-sm"><div className="mx-auto flex max-w-7xl items-center justify-between"><div><h1 className="text-2xl font-bold text-blue-700">PayrollCloud</h1><p className="text-sm text-slate-500">Complete Option A functional dashboard</p></div><div className="flex items-center gap-3"><select value={companyId} onChange={(event) => setCompanyId(event.target.value)} className="rounded-lg border px-3 py-2"><option value="">Select company</option>{companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select><button onClick={() => { localStorage.clear(); window.location.href = "/"; }} className="rounded-lg border px-4 py-2 text-sm">Sign out</button></div></div></header>
      <section className="mx-auto max-w-7xl p-6"><h2 className="text-3xl font-bold">Dashboard</h2><p className="mt-2 text-slate-500">Test all company, employee, time-entry, and payroll functions in one place.</p>{message && <p className="mt-5 rounded-lg bg-green-50 p-3 text-green-700">{message}</p>}{error && <p className="mt-5 rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-5"><div className="rounded-xl bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Companies</p><p className="mt-2 text-3xl font-bold">{companies.length}</p></div><div className="rounded-xl bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Employees</p><p className="mt-2 text-3xl font-bold">{employees.length}</p></div><div className="rounded-xl bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Time entries</p><p className="mt-2 text-3xl font-bold">{entries.length}</p></div><div className="rounded-xl bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Pay runs</p><p className="mt-2 text-3xl font-bold">{payRuns.length}</p></div><div className="rounded-xl bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Active company</p><p className="mt-2 truncate text-lg font-bold">{selectedCompany?.name || "None"}</p></div></div>

        <div className="mt-8 rounded-xl bg-white p-6 shadow-sm"><div className="flex items-center justify-between gap-4"><div><h3 className="text-xl font-bold">Companies</h3><p className="mt-1 text-sm text-slate-500">Create companies and switch the active company.</p></div><button onClick={() => { setShowCompanyForm(!showCompanyForm); resetMessages(); }} className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white">{showCompanyForm ? "Close" : "Add company"}</button></div>{showCompanyForm && <form onSubmit={createCompany} className="mt-6 grid gap-4 rounded-lg bg-blue-50 p-5 md:grid-cols-2"><input name="companyName" required placeholder="Company name *" className="rounded border p-3" /><select name="companyProvince" required defaultValue="" className="rounded border p-3"><option value="">Select province *</option>{["NB","NL","NS","PE","ON","QC","AB","BC","MB","SK","YT","NT","NU"].map((province) => <option key={province} value={province}>{province}</option>)}</select><input name="legalName" placeholder="Legal name" className="rounded border p-3" /><input name="craPayrollAccount" placeholder="CRA payroll account" className="rounded border p-3" /><input name="address" placeholder="Address" className="rounded border p-3" /><input name="city" placeholder="City" className="rounded border p-3" /><input name="postalCode" placeholder="Postal code" className="rounded border p-3" /><input name="phone" placeholder="Phone" className="rounded border p-3" /><input name="companyEmail" type="email" placeholder="Company email" className="rounded border p-3" /><button disabled={saving} className="rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white md:col-span-2">{saving ? "Saving..." : "Save company"}</button></form>}</div>

        <div className="mt-8 rounded-xl bg-white p-6 shadow-sm"><div className="flex flex-wrap items-end justify-between gap-4"><div><h3 className="text-xl font-bold">Employees</h3><p className="mt-1 text-sm text-slate-500">Search, add, edit, and deactivate employees.</p></div><button onClick={() => { setEditingEmployee(null); setShowEmployeeForm(true); resetMessages(); }} disabled={!companyId} className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:bg-slate-400">Add employee</button></div><div className="mt-5 grid gap-4 md:grid-cols-3"><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, number, or email" className="rounded border p-3" /><select value={employeeStatus} onChange={(event) => setEmployeeStatus(event.target.value)} className="rounded border p-3"><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option><option value="ALL">All employees</option></select><p className="rounded bg-slate-50 p-3 text-sm text-slate-600">{filteredEmployees.length} shown</p></div>{showEmployeeForm && <form onSubmit={saveEmployee} className="mt-5 grid gap-4 rounded-lg bg-blue-50 p-5 md:grid-cols-2"><input name="employeeNumber" required placeholder="Employee number *" className="rounded border p-3" /><input name="sin" required placeholder="SIN *" maxLength={9} pattern="[0-9]{9}" onChange={(event) => { event.currentTarget.value = event.currentTarget.value.replace(/\D/g, "").slice(0, 9); event.currentTarget.setCustomValidity(event.currentTarget.value.length === 9 && isValidSin(event.currentTarget.value) ? "" : "SIN must contain 9 valid digits."); }} className="rounded border p-3" /><input name="firstName" required placeholder="First name *" className="rounded border p-3" /><input name="lastName" required placeholder="Last name *" className="rounded border p-3" /><input name="email" type="email" placeholder="Email" className="rounded border p-3" /><input name="hireDate" type="date" required className="rounded border p-3" /><select name="province" required defaultValue="" className="rounded border p-3"><option value="">Select province *</option>{["NB","NL","NS","PE","ON","QC","AB","BC","MB","SK","YT","NT","NU"].map((province) => <option key={province} value={province}>{province}</option>)}</select><select name="payType" defaultValue="HOURLY" className="rounded border p-3"><option value="SALARY">Salary</option><option value="HOURLY">Hourly</option><option value="COMMISSION">Commission</option><option value="MIXED">Mixed</option></select><select name="payFrequency" defaultValue="BI_WEEKLY" className="rounded border p-3"><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="BI_WEEKLY">Bi-weekly</option><option value="SEMI_MONTHLY">Semi-monthly</option><option value="MONTHLY">Monthly</option></select><input name="salaryRate" type="number" step="0.01" placeholder="Salary rate" className="rounded border p-3" /><input name="hourlyRate" type="number" step="0.01" placeholder="Hourly rate" className="rounded border p-3" /><input name="commissionRate" type="number" step="0.01" placeholder="Commission rate" className="rounded border p-3" /><input name="vacationPercent" type="number" step="0.01" defaultValue="4" placeholder="Vacation percent" className="rounded border p-3" /><div className="flex gap-3 md:col-span-2"><button disabled={saving} className="rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white">{saving ? "Saving..." : editingEmployee ? "Update employee" : "Save employee"}</button><button type="button" onClick={() => setShowEmployeeForm(false)} className="rounded-lg border bg-white px-5 py-3 font-semibold">Cancel</button></div></form>}{filteredEmployees.length === 0 ? <p className="mt-6 text-slate-500">No employees match the selected company and filters.</p> : <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead><tr className="border-b text-slate-500"><th className="px-3 py-3">Employee</th><th className="px-3 py-3">Number</th><th className="px-3 py-3">Email</th><th className="px-3 py-3">Province</th><th className="px-3 py-3">Pay type</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Actions</th></tr></thead><tbody>{filteredEmployees.map((employee) => <tr key={employee.id} className="border-b"><td className="px-3 py-4 font-medium">{employee.firstName} {employee.lastName}</td><td className="px-3 py-4">{employee.employeeNumber}</td><td className="px-3 py-4">{employee.email || "—"}</td><td className="px-3 py-4">{employee.province}</td><td className="px-3 py-4">{employee.payType}</td><td className="px-3 py-4">{employee.isActive === false ? "Inactive" : "Active"}</td><td className="flex gap-2 px-3 py-4"><button onClick={() => { setEditingEmployee(employee); setShowEmployeeForm(true); }} className="rounded border border-blue-300 px-3 py-1 text-blue-700">Edit</button>{employee.isActive !== false && <button onClick={() => deactivateEmployee(employee)} className="rounded border border-amber-300 px-3 py-1 text-amber-700">Deactivate</button>}</td></tr>)}</tbody></table></div>}</div>

        <div className="mt-8 rounded-xl bg-white p-6 shadow-sm"><div className="flex items-center justify-between gap-4"><div><h3 className="text-xl font-bold">Time entries</h3><p className="mt-1 text-sm text-slate-500">Add regular and overtime hours for the active company.</p></div><button onClick={() => { setEditingEntry(null); setShowTimeForm(!showTimeForm); resetMessages(); }} disabled={!employees.length} className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:bg-slate-400">{showTimeForm ? "Close" : "Add hours"}</button></div>{showTimeForm && <form onSubmit={saveTimeEntry} className="mt-5 grid gap-4 rounded-lg bg-blue-50 p-5 md:grid-cols-2"><select name="employeeId" required defaultValue={editingEntry?.employeeId || ""} className="rounded border p-3"><option value="">Select employee *</option>{employees.filter((employee) => employee.isActive !== false).map((employee) => <option key={employee.id} value={employee.id}>{employee.firstName} {employee.lastName}</option>)}</select><input name="workDate" type="date" required defaultValue={dateValue(editingEntry?.workDate)} className="rounded border p-3" /><input name="regularHours" type="number" min="0" max="24" step="0.25" required defaultValue={editingEntry?.regularHours ?? 0} placeholder="Regular hours" className="rounded border p-3" /><input name="overtimeHours" type="number" min="0" max="24" step="0.25" defaultValue={editingEntry?.overtimeHours ?? 0} placeholder="Overtime hours" className="rounded border p-3" /><input name="notes" defaultValue={editingEntry?.notes || ""} placeholder="Notes" className="rounded border p-3 md:col-span-2" /><div className="flex gap-3 md:col-span-2"><button disabled={saving} className="rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white">{saving ? "Saving..." : editingEntry ? "Update entry" : "Add entry"}</button><button type="button" onClick={() => setShowTimeForm(false)} className="rounded-lg border bg-white px-5 py-3 font-semibold">Cancel</button></div></form>}{entries.length === 0 ? <p className="mt-6 text-slate-500">No time entries found.</p> : <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead><tr className="border-b text-slate-500"><th className="px-3 py-3">Employee</th><th className="px-3 py-3">Date</th><th className="px-3 py-3">Regular</th><th className="px-3 py-3">Overtime</th><th className="px-3 py-3">Notes</th><th className="px-3 py-3">Actions</th></tr></thead><tbody>{entries.map((entry) => <tr key={entry.id} className="border-b"><td className="px-3 py-4">{employeeName(entry.employeeId)}</td><td className="px-3 py-4">{dateValue(entry.workDate)}</td><td className="px-3 py-4">{entry.regularHours}</td><td className="px-3 py-4">{entry.overtimeHours}</td><td className="px-3 py-4">{entry.notes || "—"}</td><td className="flex gap-2 px-3 py-4"><button onClick={() => { setEditingEntry(entry); setShowTimeForm(true); }} className="rounded border border-blue-300 px-3 py-1 text-blue-700">Edit</button><button onClick={() => deleteTimeEntry(entry)} className="rounded border border-red-300 px-3 py-1 text-red-700">Delete</button></td></tr>)}</tbody></table></div>}</div>

        <div className="mt-8 rounded-xl bg-white p-6 shadow-sm"><div className="flex items-center justify-between gap-4"><div><h3 className="text-xl font-bold">Pay runs</h3><p className="mt-1 text-sm text-slate-500">Create and calculate payroll for {selectedCompany?.name || "the active company"}.</p></div><button onClick={() => { setSelectedEmployeeIds([]); setPayPeriodEnd(""); setPayRunName(selectedCompany ? `${selectedCompany.name} — Bi-weekly` : ""); setShowPayRunForm(!showPayRunForm); resetMessages(); }} disabled={!companyId} className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:bg-slate-400">{showPayRunForm ? "Close" : "Create pay run"}</button></div>{showPayRunForm && <form onSubmit={createPayRun} className="mt-5 grid gap-4 rounded-lg bg-blue-50 p-5 md:grid-cols-2"><label className="md:col-span-2"><span className="mb-1 block text-sm text-slate-600">Company</span><select value={companyId} onChange={(event) => { const id = event.target.value; setCompanyId(id); const company = companies.find((item) => item.id === id); if (company) setPayRunName(`${company.name} — Bi-weekly`); }} className="w-full rounded border p-3">{companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></label><input name="payRunName" required value={payRunName} onChange={(event) => setPayRunName(event.target.value)} placeholder="Pay run name *" className="rounded border p-3 md:col-span-2" /><label className="flex flex-col gap-1 text-sm text-slate-600">Pay period start<input name="payPeriodStart" type="date" required className="rounded border p-3" onChange={(event) => updateGeneratedName(event.target.value, payPeriodEnd)} /></label><label className="flex flex-col gap-1 text-sm text-slate-600">Pay period end<input name="payPeriodEnd" type="date" required value={payPeriodEnd} onChange={(event) => { setPayPeriodEnd(event.target.value); const start = (event.currentTarget.form?.elements.namedItem("payPeriodStart") as HTMLInputElement | null)?.value || ""; updateGeneratedName(start, event.target.value); }} className="rounded border p-3" /></label><input name="payDate" type="date" required className="rounded border p-3" /><select name="payRunFrequency" defaultValue="BI_WEEKLY" className="rounded border p-3" onChange={(event) => { const start = (event.currentTarget.form?.elements.namedItem("payPeriodStart") as HTMLInputElement | null)?.value || ""; updateGeneratedName(start, payPeriodEnd, event.target.value); }}><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="BI_WEEKLY">Bi-weekly</option><option value="SEMI_MONTHLY">Semi-monthly</option><option value="MONTHLY">Monthly</option></select><div className="rounded-lg border border-blue-200 bg-white p-4 md:col-span-2"><div className="flex items-center justify-between"><h4 className="font-semibold">Employees included</h4><span className="rounded-full bg-blue-100 px-3 py-1 text-sm text-blue-800">{selectedEmployeeIds.length} selected</span></div><div className="mt-4 grid gap-3 md:grid-cols-2">{employees.filter((employee) => employee.isActive !== false).map((employee) => <label key={employee.id} className={`flex gap-3 rounded-lg border p-3 ${isUnavailable(employee) ? "bg-slate-100 opacity-60" : "cursor-pointer bg-white"}`}><input type="checkbox" checked={selectedEmployeeIds.includes(employee.id)} disabled={isUnavailable(employee)} onChange={() => toggleEmployee(employee)} className="mt-1 h-4 w-4" /><span className="text-sm"><span className="block font-semibold">{employee.firstName} {employee.lastName}</span><span className="text-slate-600">Employee #{employee.employeeNumber}</span></span></label>)}</div></div><button type="submit" disabled={saving || selectedEmployeeIds.length === 0} className="rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white disabled:bg-slate-400 md:col-span-2">{saving ? "Creating..." : `Create pay run for ${selectedCompany?.name || "company"}`}</button></form>}{payRuns.length === 0 ? <p className="mt-6 text-slate-500">No pay runs found.</p> : <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead><tr className="border-b text-slate-500"><th className="px-3 py-3">Company</th><th className="px-3 py-3">Pay run</th><th className="px-3 py-3">Period</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Totals</th><th className="px-3 py-3">Action</th></tr></thead><tbody>{payRuns.map((payRun) => <tr key={payRun.id} className="border-b"><td className="px-3 py-4">{selectedCompany?.name}</td><td className="px-3 py-4 font-medium">{payRun.name}</td><td className="px-3 py-4">{dateValue(payRun.payPeriodStart)} – {dateValue(payRun.payPeriodEnd)}</td><td className="px-3 py-4">{payRun.status || "Created"}</td><td className="px-3 py-4">Gross: {money(payRun.totalGross)}<br />Net: {money(payRun.totalNet)}</td><td className="px-3 py-4"><button onClick={() => calculatePayRun(payRun)} disabled={calculatingId === payRun.id} className="rounded border border-green-300 px-3 py-1 text-green-700">{calculatingId === payRun.id ? "Calculating..." : "Calculate"}</button></td></tr>)}</tbody></table></div>}</div>
      </section>
    </main>
  );
}
