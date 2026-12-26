"use client";

import { useEffect, useMemo, useState } from "react";

const API = "http://localhost:3001/api";

type Company = { id: string; name: string };
type Employee = {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email?: string;
  province: string;
  payType: string;
  payFrequency: string;
  isActive?: boolean;
  terminationDate?: string;
  terminationReason?: string;
};

type TerminationTarget = Employee | null;

function dateOnly(value?: string) {
  return value ? value.slice(0, 10) : "";
}

function apiMessage(data: any, fallback: string) {
  return Array.isArray(data?.message) ? data.message.join(", ") : data?.message || fallback;
}

export default function EmployeesPage() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState("");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"ACTIVE" | "INACTIVE" | "ALL">("ACTIVE");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [terminationTarget, setTerminationTarget] = useState<TerminationTarget>(null);
  const [terminationDate, setTerminationDate] = useState("");
  const [terminationReason, setTerminationReason] = useState("");

  const authHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem("accessToken") || ""}`,
  });

  useEffect(() => {
    if (!localStorage.getItem("accessToken")) {
      window.location.href = "/";
      return;
    }

    fetch(`${API}/companies`, { headers: authHeaders() })
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load companies.");
        return response.json();
      })
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        setCompanies(list);
        if (list[0]) setCompanyId(list[0].id);
      })
      .catch((loadError) => setError(loadError.message));
  }, []);

  async function loadEmployees() {
    if (!companyId) return;
    try {
      const response = await fetch(`${API}/employees?companyId=${encodeURIComponent(companyId)}`, { headers: authHeaders() });
      if (!response.ok) throw new Error("Unable to load employees.");
      const data = await response.json();
      setEmployees(Array.isArray(data) ? data : []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load employees.");
    }
  }

  useEffect(() => {
    loadEmployees();
  }, [companyId]);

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
    setTerminationTarget(employee);
    setTerminationDate(dateOnly(employee.terminationDate) || new Date().toISOString().slice(0, 10));
    setTerminationReason(employee.terminationReason || "");
    setError("");
    setMessage("");
  }

  function closeTermination() {
    setTerminationTarget(null);
    setTerminationDate("");
    setTerminationReason("");
  }

  async function confirmDeactivation() {
    if (!terminationTarget) return;
    if (!terminationDate || !terminationReason.trim()) {
      setError("Termination date and reason are required.");
      return;
    }

    setBusyId(terminationTarget.id);
    setError("");
    setMessage("");

    try {
      const response = await fetch(`${API}/employees/${terminationTarget.id}`, {
        method: "PATCH",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          isActive: false,
          terminationDate,
          terminationReason: terminationReason.trim(),
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(apiMessage(data, "Unable to deactivate employee."));
      setMessage(`${terminationTarget.firstName} ${terminationTarget.lastName} was deactivated.`);
      closeTermination();
      await loadEmployees();
    } catch (toggleError) {
      setError(toggleError instanceof Error ? toggleError.message : "Unable to deactivate employee.");
    } finally {
      setBusyId(null);
    }
  }

  async function reactivateEmployee(employee: Employee) {
    if (!window.confirm(`Reactivate ${employee.firstName} ${employee.lastName}?`)) return;
    setBusyId(employee.id);
    setError("");
    setMessage("");

    try {
      const response = await fetch(`${API}/employees/${employee.id}`, {
        method: "PATCH",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: true, terminationDate: null, terminationReason: null }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(apiMessage(data, "Unable to reactivate employee."));
      setMessage(`${employee.firstName} ${employee.lastName} was reactivated.`);
      await loadEmployees();
    } catch (toggleError) {
      setError(toggleError instanceof Error ? toggleError.message : "Unable to reactivate employee.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900">
      <header className="border-b bg-white px-6 py-4 shadow-sm"><div className="mx-auto flex max-w-7xl items-center justify-between gap-4"><div><h1 className="text-2xl font-bold text-blue-700">PayrollCloud</h1><p className="text-sm text-slate-500">Employee management</p></div><div className="flex items-center gap-3"><select value={companyId} onChange={(event) => setCompanyId(event.target.value)} className="rounded-lg border px-3 py-2"><option value="">Select company</option>{companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select><a href="/dashboard" className="rounded-lg border px-4 py-2 text-sm">Dashboard</a></div></div></header>
      <section className="mx-auto max-w-7xl p-6"><div className="rounded-xl bg-white p-6 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="text-3xl font-bold">Employees</h2><p className="mt-2 text-slate-500">{companies.find((company) => company.id === companyId)?.name || "Select a company"}</p></div><a href="/dashboard/employees/new" className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white">Add employee</a></div>{message && <p className="mt-5 rounded-lg bg-green-50 p-3 text-green-700">{message}</p>}{error && <p className="mt-5 rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}<div className="mt-6 grid gap-3 md:grid-cols-[1fr_190px]"><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by employee name, number, or email" className="rounded-lg border p-3" /><select value={status} onChange={(event) => setStatus(event.target.value as typeof status)} className="rounded-lg border p-3"><option value="ACTIVE">Active employees</option><option value="INACTIVE">Inactive employees</option><option value="ALL">All employees</option></select></div></div>
      {terminationTarget && <div className="mt-6 rounded-xl border border-red-200 bg-white p-6 shadow-sm"><h3 className="text-xl font-bold text-red-700">Deactivate {terminationTarget.firstName} {terminationTarget.lastName}</h3><p className="mt-2 text-sm text-slate-600">Enter the termination information. This employee will be moved to Inactive employees.</p><div className="mt-5 grid gap-4 md:grid-cols-2"><label className="flex flex-col gap-2 font-medium">Termination date<input type="date" value={terminationDate} onChange={(event) => setTerminationDate(event.target.value)} required className="rounded-lg border p-3 font-normal" /></label><label className="flex flex-col gap-2 font-medium">Termination reason<input value={terminationReason} onChange={(event) => setTerminationReason(event.target.value)} required placeholder="For example: Resignation or end of contract" className="rounded-lg border p-3 font-normal" /></label></div><div className="mt-5 flex gap-3"><button disabled={busyId === terminationTarget.id} onClick={confirmDeactivation} className="rounded-lg bg-red-700 px-5 py-3 font-semibold text-white disabled:opacity-50">{busyId === terminationTarget.id ? "Saving..." : "Confirm deactivation"}</button><button onClick={closeTermination} className="rounded-lg border px-5 py-3 font-semibold">Cancel</button></div></div>}
      <div className="mt-6 overflow-x-auto rounded-xl bg-white shadow-sm">{!companyId ? <p className="p-6 text-slate-500">Select a company to view employees.</p> : filteredEmployees.length === 0 ? <p className="p-6 text-slate-500">No employees match the selected filters.</p> : <table className="w-full min-w-[1050px] text-left text-sm"><thead><tr className="border-b text-slate-500"><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Number</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Province</th><th className="px-4 py-3">Pay type</th><th className="px-4 py-3">Frequency</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Termination</th><th className="px-4 py-3">Actions</th></tr></thead><tbody>{filteredEmployees.map((employee) => { const active = employee.isActive !== false; return <tr key={employee.id} className="border-b"><td className="px-4 py-4 font-medium">{employee.firstName} {employee.lastName}</td><td className="px-4 py-4">{employee.employeeNumber}</td><td className="px-4 py-4">{employee.email || "—"}</td><td className="px-4 py-4">{employee.province}</td><td className="px-4 py-4">{employee.payType}</td><td className="px-4 py-4">{employee.payFrequency}</td><td className="px-4 py-4"><span className={`rounded-full px-2 py-1 text-xs ${active ? "bg-green-100 text-green-700" : "bg-slate-200 text-slate-600"}`}>{active ? "Active" : "Inactive"}</span></td><td className="px-4 py-4">{employee.terminationDate ? <span title={employee.terminationReason || ""}>{dateOnly(employee.terminationDate)}{employee.terminationReason && <span className="block max-w-[170px] truncate text-xs text-slate-500">{employee.terminationReason}</span>}</span> : "—"}</td><td className="px-4 py-4"><div className="flex gap-2">{active ? <button disabled={busyId === employee.id} onClick={() => openTermination(employee)} className="rounded border border-red-300 px-3 py-1 text-red-700 disabled:opacity-50">Deactivate</button> : <button disabled={busyId === employee.id} onClick={() => reactivateEmployee(employee)} className="rounded border border-green-300 px-3 py-1 text-green-700 disabled:opacity-50">{busyId === employee.id ? "Saving..." : "Reactivate"}</button>}</div></td></tr>; })}</tbody></table>}</div></section>
    </main>
  );
}
