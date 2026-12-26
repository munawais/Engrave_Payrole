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
};

function dateValue(value?: string) {
  return value ? value.slice(0, 10) : "";
}

function isValidSin(value: string) {
  if (!/^\d{9}$/.test(value)) return false;
  let total = 0;
  for (let index = 0; index < value.length; index++) {
    let digit = Number(value[index]);
    if (index % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    total += digit;
  }
  return total % 10 === 0;
}

function messageFrom(data: any, fallback: string) {
  return Array.isArray(data?.message)
    ? data.message.join(", ")
    : data?.message || fallback;
}

export default function EmployeesPage() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState("");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const token = () => localStorage.getItem("accessToken");
  const headers = () => ({ Authorization: `Bearer ${token()}` });
  const selectedCompany = companies.find((company) => company.id === companyId);

  useEffect(() => {
    if (!token()) {
      window.location.href = "/";
      return;
    }

    fetch(`${API}/companies`, { headers: headers() })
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
      return;
    }

    fetch(`${API}/employees?companyId=${companyId}`, { headers: headers() })
      .then((response) => response.json())
      .then((data) => setEmployees(Array.isArray(data) ? data : []))
      .catch(() => setError("Unable to load employees."));
  }, [companyId]);

  const filteredEmployees = useMemo(() => {
    const value = search.trim().toLowerCase();
    if (!value) return employees;

    return employees.filter((employee) =>
      `${employee.firstName} ${employee.lastName}`.toLowerCase().includes(value) ||
      employee.employeeNumber.toLowerCase().includes(value) ||
      employee.email?.toLowerCase().includes(value),
    );
  }, [employees, search]);

  function openNewEmployee() {
    setEditingEmployee(null);
    setShowForm(true);
    setError("");
    setMessage("");
  }

  function openEditEmployee(employee: Employee) {
    setEditingEmployee(employee);
    setShowForm(true);
    setError("");
    setMessage("");
  }

  function closeForm() {
    setEditingEmployee(null);
    setShowForm(false);
  }

  async function saveEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const editing = Boolean(editingEmployee);

    setSaving(true);
    setError("");
    setMessage("");

    const body = {
      ...(editing ? {} : { companyId }),
      employeeNumber: form.get("employeeNumber"),
      sin: form.get("sin"),
      firstName: form.get("firstName"),
      lastName: form.get("lastName"),
      email: form.get("email") || undefined,
      province: form.get("province"),
      hireDate: form.get("hireDate"),
      payType: form.get("payType"),
      payFrequency: form.get("payFrequency"),
      salaryRate: Number(form.get("salaryRate") || 0),
      hourlyRate: Number(form.get("hourlyRate") || 0),
      commissionRate: Number(form.get("commissionRate") || 0),
      vacationPercent: Number(form.get("vacationPercent") || 4),
    };

    try {
      const response = await fetch(
        editing
          ? `${API}/employees/${editingEmployee?.id}`
          : `${API}/employees`,
        {
          method: editing ? "PATCH" : "POST",
          headers: { ...headers(), "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );

      const data = await response.json();
      if (!response.ok) throw new Error(messageFrom(data, "Unable to save employee."));

      setEmployees((current) =>
        editing
          ? current.map((employee) =>
              employee.id === data.id ? data : employee,
            )
          : [data, ...current],
      );
      setMessage(editing ? "Employee updated successfully." : "Employee created successfully.");
      closeForm();
      formElement.reset();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save employee.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteEmployee(employee: Employee) {
    if (!window.confirm(`Delete ${employee.firstName} ${employee.lastName}? This cannot be undone.`)) return;

    try {
      const response = await fetch(`${API}/employees/${employee.id}`, {
        method: "DELETE",
        headers: headers(),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(messageFrom(data, "Unable to delete employee."));
      setEmployees((current) => current.filter((item) => item.id !== employee.id));
      setMessage("Employee deleted successfully.");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Unable to delete employee.");
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900">
      <header className="border-b bg-white px-6 py-4 shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-blue-700">PayrollCloud</h1>
            <p className="text-sm text-slate-500">Employee management</p>
          </div>
          <div className="flex items-center gap-3">
            <select value={companyId} onChange={(event) => setCompanyId(event.target.value)} className="rounded-lg border px-3 py-2">
              <option value="">Select company</option>
              {companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
            </select>
            <a href="/dashboard" className="rounded-lg border px-4 py-2 text-sm">Dashboard</a>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl p-6">
        <div className="rounded-xl bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-3xl font-bold">Employees</h2>
              <p className="mt-2 text-slate-500">{selectedCompany?.name || "Select a company"}</p>
            </div>
            <button onClick={openNewEmployee} disabled={!companyId} className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:bg-slate-400">Add employee</button>
          </div>

          {message && <p className="mt-5 rounded-lg bg-green-50 p-3 text-green-700">{message}</p>}
          {error && <p className="mt-5 rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}

          <div className="mt-6">
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by employee name, number, or email" className="w-full rounded-lg border p-3" />
          </div>
        </div>

        {showForm && (
          <form key={editingEmployee?.id || "new"} onSubmit={saveEmployee} className="mt-6 grid gap-4 rounded-xl bg-white p-6 shadow-sm md:grid-cols-2">
            <h3 className="text-xl font-bold md:col-span-2">{editingEmployee ? "Edit employee" : "Add employee"}</h3>
            <input name="employeeNumber" required defaultValue={editingEmployee?.employeeNumber || ""} placeholder="Employee number *" className="rounded border p-3" />
            <input name="sin" required defaultValue={editingEmployee?.sin || ""} placeholder="SIN *" maxLength={9} pattern="[0-9]{9}" onChange={(event) => { event.currentTarget.value = event.currentTarget.value.replace(/\D/g, "").slice(0, 9); event.currentTarget.setCustomValidity(event.currentTarget.value.length === 9 && isValidSin(event.currentTarget.value) ? "" : "SIN must contain 9 valid digits."); }} className="rounded border p-3" />
            <input name="firstName" required defaultValue={editingEmployee?.firstName || ""} placeholder="First name *" className="rounded border p-3" />
            <input name="lastName" required defaultValue={editingEmployee?.lastName || ""} placeholder="Last name *" className="rounded border p-3" />
            <input name="email" type="email" defaultValue={editingEmployee?.email || ""} placeholder="Email" className="rounded border p-3" />
            <input name="hireDate" type="date" required defaultValue={dateValue(editingEmployee?.hireDate)} className="rounded border p-3" />
            <select name="province" required defaultValue={editingEmployee?.province || ""} className="rounded border p-3"><option value="">Select province *</option>{["NB","NL","NS","PE","ON","QC","AB","BC","MB","SK","YT","NT","NU"].map((province) => <option key={province} value={province}>{province}</option>)}</select>
            <select name="payType" required defaultValue={editingEmployee?.payType || "HOURLY"} className="rounded border p-3"><option value="SALARY">Salary</option><option value="HOURLY">Hourly</option><option value="COMMISSION">Commission</option><option value="MIXED">Mixed</option></select>
            <select name="payFrequency" required defaultValue={editingEmployee?.payFrequency || "BI_WEEKLY"} className="rounded border p-3"><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="BI_WEEKLY">Bi-weekly</option><option value="SEMI_MONTHLY">Semi-monthly</option><option value="MONTHLY">Monthly</option></select>
            <input name="salaryRate" type="number" step="0.01" defaultValue={editingEmployee?.salaryRate ?? ""} placeholder="Salary rate" className="rounded border p-3" />
            <input name="hourlyRate" type="number" step="0.01" defaultValue={editingEmployee?.hourlyRate ?? ""} placeholder="Hourly rate" className="rounded border p-3" />
            <input name="commissionRate" type="number" step="0.01" defaultValue={editingEmployee?.commissionRate ?? ""} placeholder="Commission rate" className="rounded border p-3" />
            <input name="vacationPercent" type="number" step="0.01" defaultValue={editingEmployee?.vacationPercent ?? 4} placeholder="Vacation percent" className="rounded border p-3" />
            <div className="flex gap-3 md:col-span-2"><button disabled={saving} className="rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white disabled:bg-slate-400">{saving ? "Saving..." : editingEmployee ? "Update employee" : "Save employee"}</button><button type="button" onClick={closeForm} className="rounded-lg border px-5 py-3 font-semibold">Cancel</button></div>
          </form>
        )}

        <div className="mt-6 overflow-x-auto rounded-xl bg-white shadow-sm">
          {!companyId ? <p className="p-6 text-slate-500">Select a company to view employees.</p> : filteredEmployees.length === 0 ? <p className="p-6 text-slate-500">No employees match your search.</p> : <table className="w-full min-w-[850px] text-left text-sm"><thead><tr className="border-b text-slate-500"><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Number</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Province</th><th className="px-4 py-3">Pay type</th><th className="px-4 py-3">Frequency</th><th className="px-4 py-3">Actions</th></tr></thead><tbody>{filteredEmployees.map((employee) => <tr key={employee.id} className="border-b"><td className="px-4 py-4 font-medium">{employee.firstName} {employee.lastName}</td><td className="px-4 py-4">{employee.employeeNumber}</td><td className="px-4 py-4">{employee.email || "—"}</td><td className="px-4 py-4">{employee.province}</td><td className="px-4 py-4">{employee.payType}</td><td className="px-4 py-4">{employee.payFrequency}</td><td className="flex gap-2 px-4 py-4"><button onClick={() => openEditEmployee(employee)} className="rounded border border-blue-300 px-3 py-1 text-blue-700">Edit</button><button onClick={() => deleteEmployee(employee)} className="rounded border border-red-300 px-3 py-1 text-red-700">Delete</button></td></tr>)}</tbody></table>}
        </div>
      </section>
    </main>
  );
}
