'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';

type Company = {
  id: string;
  name: string;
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

const API = 'http://localhost:3001/api';
const DEFAULT_COMPANY_ID = '2c4f3ad0-db0d-478c-9da6-71330eb7fe41';
const DEFAULT_PERIOD_START = '2026-08-23';
const DEFAULT_PERIOD_END = '2026-09-06';

function headers() {
  const token = typeof window === 'undefined' ? null : localStorage.getItem('accessToken');

  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function dateValue(value?: string | null) {
  return value ? value.slice(0, 10) : '';
}

function dateLabel(value?: string | null) {
  if (!value) return '—';

  const text = String(value);
  const dateOnly = text.match(/^\d{4}-\d{2}-\d{2}/)?.[0];

  if (dateOnly) {
    const [year, month, day] = dateOnly.split('-');
    return `${month}/${day}/${year}`;
  }

  const parsed = new Date(text);

  return Number.isNaN(parsed.getTime())
    ? text
    : parsed.toLocaleDateString('en-CA', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
      });
}
function money(value?: number | string | null) {
  return Number(value || 0).toLocaleString('en-CA', {
    style: 'currency',
    currency: 'CAD',
  });
}

function errorMessage(payload: unknown, fallback: string) {
  if (typeof payload === 'object' && payload && 'message' in payload) {
    const message = (payload as { message?: unknown }).message;
    return Array.isArray(message) ? message.join(', ') : String(message || fallback);
  }

  return fallback;
}

export default function RemittancesPage() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState('');
  const [periodStart, setPeriodStart] = useState(DEFAULT_PERIOD_START);
  const [periodEnd, setPeriodEnd] = useState(DEFAULT_PERIOD_END);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [remittances, setRemittances] = useState<Remittance[]>([]);
  const [loadingCompanies, setLoadingCompanies] = useState(true);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const activeCompany = useMemo(
    () => companies.find((company) => company.id === companyId),
    [companies, companyId],
  );

  async function loadRemittances(selectedCompanyId: string) {
    if (!selectedCompanyId) {
      setRemittances([]);
      return;
    }

    const response = await fetch(
      `${API}/remittances/company/${encodeURIComponent(selectedCompanyId)}`,
      { headers: headers() },
    );
    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(errorMessage(payload, 'Unable to load saved remittances.'));
    }

    setRemittances(Array.isArray(payload) ? payload : []);
  }

  useEffect(() => {
    const token = localStorage.getItem('accessToken');
    if (!token) {
      window.location.href = '/';
      return;
    }

    fetch(`${API}/companies`, { headers: headers() })
      .then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(errorMessage(payload, 'Unable to load companies.'));
        }
        return payload;
      })
      .then((payload) => {
        const list = Array.isArray(payload) ? payload : [];
        setCompanies(list);
        setCompanyId(
          list.some((company) => company.id === DEFAULT_COMPANY_ID)
            ? DEFAULT_COMPANY_ID
            : list[0]?.id || '',
        );
      })
      .catch((loadError: Error) => setError(loadError.message))
      .finally(() => setLoadingCompanies(false));
  }, []);

  useEffect(() => {
    if (!companyId) return;

    setError('');
    loadRemittances(companyId).catch((loadError: Error) =>
      setError(loadError.message),
    );
  }, [companyId]);

  async function handlePreview(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');
    setPreview(null);

    if (!companyId || !periodStart || !periodEnd) {
      setError('Choose a company and both reporting dates.');
      return;
    }

    setLoadingPreview(true);

    try {
      const query = new URLSearchParams({ companyId, periodStart, periodEnd });
      const response = await fetch(`${API}/remittances/preview?${query}`, {
        headers: headers(),
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(errorMessage(payload, 'Unable to calculate remittance preview.'));
      }

      setPreview(payload as Preview);
    } catch (previewError) {
      setError(
        previewError instanceof Error
          ? previewError.message
          : 'Unable to calculate remittance preview.',
      );
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleCreateDraft() {
    if (!preview) return;

    setCreating(true);
    setError('');
    setNotice('');

    try {
      const response = await fetch(`${API}/remittances`, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ companyId, periodStart, periodEnd }),
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(errorMessage(payload, 'Unable to create remittance draft.'));
      }

      setNotice('Draft remittance saved. No CRA payment or submission was made.');
      setPreview(null);
      await loadRemittances(companyId);
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : 'Unable to create remittance draft.',
      );
    } finally {
      setCreating(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900">
      <div className="flex min-h-screen">
        <aside className="hidden w-64 shrink-0 bg-slate-950 text-white lg:block">
          <div className="border-b border-slate-800 px-6 py-5">
            <div className="text-xl font-bold text-blue-400">PayrollCloud</div>
            <div className="mt-1 text-xs text-slate-400">Canadian payroll workspace</div>
          </div>
          <nav className="space-y-1 p-4">
            <a href="/dashboard" className="block rounded-lg px-4 py-3 text-slate-300 hover:bg-slate-800">Dashboard</a>
            <a href="/dashboard/pay-stubs" className="block rounded-lg px-4 py-3 text-slate-300 hover:bg-slate-800">Pay stubs</a>
            <a href="/dashboard/payroll-history" className="block rounded-lg px-4 py-3 text-slate-300 hover:bg-slate-800">Payroll history</a>
            <a href="/dashboard/remittances" className="block rounded-lg bg-blue-700 px-4 py-3 font-medium">Remittances</a>
            <a href="/dashboard/t4" className="block rounded-lg px-4 py-3 text-slate-300 hover:bg-slate-800">T4s</a>
            <a href="/dashboard/roe" className="block rounded-lg px-4 py-3 text-slate-300 hover:bg-slate-800">ROEs</a>
          </nav>
        </aside>

        <div className="min-w-0 flex-1">
          <header className="border-b bg-white px-6 py-4 shadow-sm">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-blue-700">Remittances</h1>
                <p className="text-sm text-slate-500">Review and save payroll deduction remittance drafts.</p>
              </div>
              <a href="/dashboard" className="rounded-lg bg-slate-800 px-4 py-2 font-medium text-white hover:bg-slate-700">Back to dashboard</a>
            </div>
          </header>

          <section className="mx-auto max-w-7xl p-6">
            <div className="rounded-xl bg-white p-6 shadow-sm">
              <h2 className="text-xl font-bold">Create remittance preview</h2>
              <p className="mt-2 text-sm text-slate-600">This includes unremitted finalized or paid payroll lines whose pay dates fall within the selected period. It does not submit or pay anything to CRA.</p>

              <form onSubmit={handlePreview} className="mt-5 grid gap-4 md:grid-cols-4">
                <label className="text-sm font-medium text-slate-700 md:col-span-2">
                  Company
                  <select value={companyId} onChange={(event) => setCompanyId(event.currentTarget.value)} disabled={loadingCompanies} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-slate-900">
                    <option value="">Select company</option>
                    {companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
                  </select>
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Period start
                  <input type="date" value={periodStart} onChange={(event) => setPeriodStart(event.currentTarget.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-slate-900" />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Period end
                  <input type="date" value={periodEnd} onChange={(event) => setPeriodEnd(event.currentTarget.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-slate-900" />
                </label>
                <div className="md:col-span-4">
                  <button type="submit" disabled={loadingPreview || !companyId} className="rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-blue-300">
                    {loadingPreview ? 'Calculating preview...' : 'Calculate remittance preview'}
                  </button>
                  {activeCompany && <span className="ml-3 text-sm text-slate-500">Active company: {activeCompany.name}</span>}
                </div>
              </form>

              {error && <p className="mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
              {notice && <p className="mt-5 rounded-lg bg-green-50 p-3 text-sm text-green-700">{notice}</p>}
            </div>

            {preview && (
              <section className="mt-6 rounded-xl bg-white p-6 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold">Preview summary</h2>
                    <p className="mt-1 text-sm text-slate-600">{dateLabel(preview.periodStart)} to {dateLabel(preview.periodEnd)} · {preview.eligibleLineCount} eligible payroll line{preview.eligibleLineCount === 1 ? '' : 's'}</p>
                  </div>
                  <button type="button" onClick={handleCreateDraft} disabled={creating || !preview.eligibleLineCount} className="rounded-lg bg-emerald-700 px-5 py-3 font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-emerald-300">
                    {creating ? 'Saving draft...' : 'Create draft remittance'}
                  </button>
                </div>

                {!preview.eligibleLineCount ? (
                  <p className="mt-5 rounded-lg bg-amber-50 p-4 text-amber-800">No unremitted finalized or paid payroll lines were found for this pay-date range. A payroll line already included in a saved remittance is excluded from future previews.</p>
                ) : (
                  <>
                    <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <div className="rounded-lg bg-slate-50 p-4"><p className="text-sm text-slate-500">Employee CPP / CPP2</p><p className="mt-1 text-lg font-bold">{money(preview.totals.totalEmployeeCpp + preview.totals.totalEmployeeCpp2)}</p></div>
                      <div className="rounded-lg bg-slate-50 p-4"><p className="text-sm text-slate-500">Employee EI</p><p className="mt-1 text-lg font-bold">{money(preview.totals.totalEmployeeEi)}</p></div>
                      <div className="rounded-lg bg-slate-50 p-4"><p className="text-sm text-slate-500">Income tax withheld</p><p className="mt-1 text-lg font-bold">{money(preview.totals.totalFederalTax + preview.totals.totalProvincialTax)}</p></div>
                      <div className="rounded-lg bg-slate-50 p-4"><p className="text-sm text-slate-500">Source deductions</p><p className="mt-1 text-lg font-bold">{money(preview.totals.totalSourceDeductions)}</p></div>
                      <div className="rounded-lg bg-slate-50 p-4"><p className="text-sm text-slate-500">Employer contributions</p><p className="mt-1 text-lg font-bold">{money(preview.totals.totalEmployerContributions)}</p></div>
                      <div className="rounded-lg bg-blue-50 p-4"><p className="text-sm text-blue-700">Total remittance</p><p className="mt-1 text-lg font-bold text-blue-900">{money(preview.totals.totalRemittance)}</p></div>
                    </div>

                    <div className="mt-6 overflow-x-auto">
                      <table className="w-full min-w-[1000px] text-left text-sm">
                        <thead><tr className="border-b text-slate-500"><th className="px-3 py-3">Employee</th><th className="px-3 py-3">Pay run</th><th className="px-3 py-3">Pay date</th><th className="px-3 py-3">Gross</th><th className="px-3 py-3">CPP / CPP2</th><th className="px-3 py-3">EI</th><th className="px-3 py-3">Tax</th><th className="px-3 py-3">Employer</th></tr></thead>
                        <tbody>{preview.lines.map((line) => {
                          const employeeName = `${line.employee.firstName || ''} ${line.employee.lastName || ''}`.trim() || line.employee.employeeNumber || 'Employee';
                          const employeeCpp = line.cppEmployee + line.cpp2Employee;
                          const tax = line.federalTax + line.provincialTax;
                          const employer = line.cppEmployer + line.cpp2Employer + line.eiEmployer;
                          return <tr key={line.id} className="border-b align-top"><td className="px-3 py-4 font-medium">{employeeName}<div className="mt-1 text-xs text-slate-500">{line.employee.employeeNumber || '—'}</div></td><td className="px-3 py-4">{line.payRunName}</td><td className="px-3 py-4">{dateLabel(line.payDate)}</td><td className="px-3 py-4">{money(line.grossPay)}</td><td className="px-3 py-4">{money(employeeCpp)}</td><td className="px-3 py-4">{money(line.eiEmployee)}</td><td className="px-3 py-4">{money(tax)}</td><td className="px-3 py-4">{money(employer)}</td></tr>;
                        })}</tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            )}

            <section className="mt-6 rounded-xl bg-white p-6 shadow-sm">
              <h2 className="text-xl font-bold">Saved remittances</h2>
              <p className="mt-2 text-sm text-slate-600">These are local database records. A paid status records payment information only; it does not transmit money or file with CRA.</p>
              {!remittances.length ? <p className="mt-5 rounded-lg bg-slate-50 p-4 text-slate-600">No saved remittances for this company.</p> : <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead><tr className="border-b text-slate-500"><th className="px-3 py-3">Period</th><th className="px-3 py-3">Source deductions</th><th className="px-3 py-3">Employer contributions</th><th className="px-3 py-3">Total</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Payment</th></tr></thead><tbody>{remittances.map((item) => <tr key={item.id} className="border-b"><td className="px-3 py-4">{dateLabel(item.periodStart)} to {dateLabel(item.periodEnd)}</td><td className="px-3 py-4">{money(item.totalSourceDeductions)}</td><td className="px-3 py-4">{money(item.totalEmployerContributions)}</td><td className="px-3 py-4 font-medium">{money(item.totalRemittance)}</td><td className="px-3 py-4">{item.status}</td><td className="px-3 py-4">{item.paymentDate ? `${dateLabel(item.paymentDate)}${item.paymentMethod ? ` · ${item.paymentMethod}` : ''}` : 'Not recorded'}</td></tr>)}</tbody></table></div>}
            </section>
          </section>
        </div>
      </div>
    </main>
  );
}
