"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { Icon } from './icon';

type Access = { mode: 'employee' | 'workspace'; allowed: boolean; companies: {id: string; name: string}[]; employee?: {name: string; employeeNumber: string} };
type Slip = {
  id: string; isSample: boolean; employee: {name: string; employeeNumber: string; province: string; hourlyRate: string | null}; company: {name: string; address: string};
  payRun: {name: string; status: string; payDate: string; payPeriodStart: string; payPeriodEnd: string; frequency: string};
  regularHours: number; overtimeHours: number; grossPay: number; netPay: number; totalDeductions: number; cppEmployee: number; cpp2Employee: number; eiEmployee: number; federalTax: number; provincialTax: number;
};
type Result = { items: Slip[]; total: number; page: number; pageSize: number; years: number[] };
const money = (n: number) => new Intl.NumberFormat('en-CA', {style:'currency',currency:'CAD'}).format(n);
const statusLabel = (slip: Slip) => slip.isSample ? 'Sample' : slip.payRun.status === 'PAID' ? 'Paid' : 'Finalized';
const date = (s: string) => new Date(s).toLocaleDateString('en-CA',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'});
const headers = () => ({Authorization: `Bearer ${localStorage.getItem('accessToken') || ''}`});

export default function PayslipCenter({ employee = false }: {employee?: boolean}) {
  const [access,setAccess] = useState<Access | null>(null);
  const [result,setResult] = useState<Result | null>(null);
  const [payRunId,setPayRunId] = useState('');
  const [companyId,setCompanyId] = useState(''); const [year,setYear] = useState(''); const [search,setSearch] = useState(''); const [appliedSearch,setAppliedSearch] = useState(''); const [page,setPage] = useState(1);
  const [error,setError] = useState(''); const [loading,setLoading] = useState(true); const [busy,setBusy] = useState('');
  const [selected,setSelected] = useState<Slip | null>(null); const [pdfUrl,setPdfUrl] = useState('');
  const detailRef = useRef<HTMLDialogElement>(null); const pdfRef = useRef<HTMLDialogElement>(null); const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    setPayRunId(new URLSearchParams(window.location.search).get('runId') || '');
    if (!localStorage.getItem('accessToken')) { window.location.assign('/'); return; }
    apiFetch('/api/pay-stubs/access',{headers:headers(),signal:controller.signal,cache:'no-store'}).then(r=>r.json()).then((data: Access) => {
      if (employee !== (data.mode === 'employee')) { window.location.assign(data.mode === 'employee' ? '/employee/payslips' : '/dashboard/pay-stubs'); return; }
      setAccess(data); if (!data.allowed) setLoading(false);
    }).catch(e=> { if (!controller.signal.aborted) {setError(e.message);setLoading(false);} });
    return () => controller.abort();
  },[employee]);
  useEffect(() => {
    if (!access?.allowed) return;
    const controller = new AbortController();
    const query = new URLSearchParams({page:String(page),pageSize:'20'});
    if (payRunId) query.set('payRunId',payRunId);
    if (companyId) query.set('companyId',companyId); if (year) query.set('year',year); if (appliedSearch) query.set('search',appliedSearch);
    setLoading(true); setError(''); setResult(null);
    apiFetch(`/api/pay-stubs?${query}`,{headers:headers(),signal:controller.signal,cache:'no-store'}).then(r=>r.json()).then(setResult).catch(e=>{if(!controller.signal.aborted) setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return () => controller.abort();
  },[access,companyId,year,appliedSearch,page,payRunId]);
  useEffect(() => { if (selected) detailRef.current?.showModal(); },[selected]);
  useEffect(() => { if (pdfUrl) pdfRef.current?.showModal(); return () => {if(pdfUrl)URL.revokeObjectURL(pdfUrl);}; },[pdfUrl]);
  const closePdf = useCallback(() => { pdfRef.current?.close();setPdfUrl(''); },[]);
  async function view(slip: Slip) {
    setBusy(slip.id);setError('');
    try { const response = await apiFetch(`/api/pay-stubs/${slip.id}/details`,{headers:headers(),cache:'no-store'}); if(mounted.current)setSelected(await response.json()); }
    catch(e) {setError(e instanceof Error ? e.message : 'Unable to view payslip');} finally {setBusy('');}
  }
  async function pdf(slip: Slip, preview: boolean) {
    setBusy(slip.id);setError('');
    try {
      const response = await apiFetch(`/api/pay-stubs/${slip.id}/pdf?disposition=${preview ? 'inline' : 'attachment'}`,{headers:headers(),cache:'no-store'});
      const blob = await response.blob(); if (!mounted.current) return;
      const url = URL.createObjectURL(blob);
      if (preview) {detailRef.current?.close();setSelected(null);setPdfUrl(url);}
      else {
        const link = document.createElement('a');link.href=url;
        link.download=response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] || `payslip-${slip.payRun.payDate.slice(0,10)}.pdf`;
        document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
      }
    } catch(e) {setError(e instanceof Error ? e.message : 'Unable to download PDF');} finally {setBusy('');}
  }
  return <main className="payslip-page">
    <div className="page-heading"><div><p className="eyebrow">EVERY PAYDAY, IN ONE PLACE</p><h1>{employee ? 'My payslips' : 'Payslip history'}<span>.</span></h1><p>{employee ? `Welcome${access?.employee ? `, ${access.employee.name}` : ''}. Your pay statements are ready when you are.` : 'View and download published employee pay statements, across every pay period.'}</p></div><span className="payslip-heading-icon"><Icon name="receipt" size={30}/></span></div>
    <div className="payslip-banner"><span className="payslip-banner-icon"><Icon name="shield" size={24}/></span><div><h2>{employee ? 'Your payday. Your records.' : 'A clear record of every payday.'}</h2><p>{employee ? 'Only you and authorized payroll staff can access your statements.' : 'Workspace admins control who can view and download payslips for each company.'}</p></div></div>
    {error && <p role="alert" className="ep-alert ep-alert-error">{error}</p>}
    {access && !access.allowed ? <section className="ep-card payslip-empty"><Icon name="lock" size={32}/><h2>Payslip access is unavailable</h2><p>{employee ? 'Ask your workspace admin to activate your employee access.' : 'Ask your workspace admin to enable “View and download payslips” in Company members.'}</p></section> : <section className="ep-card">
      <div className="payslip-list-heading"><div><h2>{employee ? 'Your statements' : 'Published statements'}</h2><p>Finalized and paid payroll · All amounts in CAD</p></div><span className="payslip-count">{result?.total ?? 0} statement{result?.total === 1 ? '' : 's'}</span></div>
      {result?.items.some(slip=>slip.isSample) && <p className="payslip-sample-note" role="note">Sample payslip available for download testing. Its amounts are illustrative and no payment was made.</p>}
      {payRunId && <p className="payslip-run-filter">Showing the selected pay run. <button type="button" onClick={()=>{setPayRunId('');setPage(1);window.history.replaceState(null,'',window.location.pathname);}}>Show all statements</button></p>}
      <form className="payslip-filters" onSubmit={e=>{e.preventDefault();setPage(1);setAppliedSearch(search.trim());}}>
        {!employee && <label className="ep-field"><span>Company</span><select value={companyId} onChange={e=>{setCompanyId(e.target.value);setYear('');setPage(1);}}><option value="">All permitted companies</option>{access?.companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        <label className="ep-field"><span>Pay year</span><select value={year} onChange={e=>{setYear(e.target.value);setPage(1);}}><option value="">All years</option>{result?.years.map(y=><option key={y} value={y}>{y}</option>)}{year && !result?.years.includes(Number(year)) && <option value={year}>{year}</option>}</select></label>
        <label className="ep-field payslip-search"><span>{employee ? 'Search pay runs' : 'Search employees or pay runs'}</span><input value={search} maxLength={100} onChange={e=>setSearch(e.target.value)} placeholder={employee ? 'Search a pay run…' : 'Name, employee number or pay run…'}/></label>
        <button className="ep-button ep-button-secondary" type="submit"><Icon name="search" size={16}/>Search</button>
      </form>
      {loading ? <p className="payslip-empty" role="status">Loading your statements…</p> : result?.items.length ? <><div className="payslip-mobile-list">{result.items.map(slip=><article className="payslip-mobile-card" key={slip.id}><div className="payslip-mobile-top"><strong>{date(slip.payRun.payDate)}</strong><span className={`payslip-status ${slip.isSample ? 'is-sample' : slip.payRun.status==='PAID'?'is-paid':''}`}>{statusLabel(slip)}</span></div>{!employee && <h3>{slip.employee.name}</h3>}<p>{slip.company.name}</p><small>{date(slip.payRun.payPeriodStart)} – {date(slip.payRun.payPeriodEnd)}</small><div className="payslip-mobile-amounts"><span>Gross pay<strong>{money(slip.grossPay)}</strong></span><span>Net pay<strong>{money(slip.netPay)}</strong></span></div><div className="payslip-actions"><button className="ep-button ep-button-secondary" disabled={!!busy} onClick={()=>view(slip)} aria-label={`View payslip for ${slip.employee.name} on ${slip.payRun.payDate.slice(0,10)}`}>View statement</button><button className="ep-button ep-button-primary" disabled={!!busy} onClick={()=>pdf(slip,false)} aria-label={`Download payslip for ${slip.employee.name} on ${slip.payRun.payDate.slice(0,10)}`}>{busy===slip.id?'Please wait…':'Download PDF'}</button></div></article>)}</div><div className="payslip-table-wrap"><table className="payslip-table"><thead><tr><th>Pay date / period</th>{!employee && <th>Employee</th>}<th>Employer</th><th>Gross pay</th><th>Net pay</th><th>Status</th><th>Statement</th></tr></thead><tbody>{result.items.map(slip=><tr key={slip.id}><td><strong>{date(slip.payRun.payDate)}</strong><small>{date(slip.payRun.payPeriodStart)} – {date(slip.payRun.payPeriodEnd)}</small></td>{!employee && <td><strong>{slip.employee.name}</strong><small>{slip.employee.employeeNumber}</small></td>}<td>{slip.company.name}</td><td>{money(slip.grossPay)}</td><td className="payslip-net">{money(slip.netPay)}</td><td><span className={`payslip-status ${slip.isSample ? 'is-sample' : slip.payRun.status === 'PAID' ? 'is-paid' : ''}`}>{statusLabel(slip)}</span></td><td><div className="payslip-actions"><button type="button" className="ep-button ep-button-secondary" disabled={!!busy} onClick={()=>view(slip)} aria-label={`View payslip for ${slip.employee.name} on ${slip.payRun.payDate.slice(0,10)}`}>View</button><button type="button" className="ep-button ep-button-primary" disabled={!!busy} onClick={()=>pdf(slip,false)} aria-label={`Download payslip for ${slip.employee.name} on ${slip.payRun.payDate.slice(0,10)}`}><Icon name="document" size={15}/>{busy===slip.id ? 'Please wait…' : 'PDF'}</button></div></td></tr>)}</tbody></table></div><div className="payslip-pagination"><p>{result.total} statement{result.total===1?'':'s'} · Page {page} of {Math.max(1,Math.ceil(result.total/result.pageSize))}</p><div><button className="ep-button ep-button-secondary" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button><button className="ep-button ep-button-secondary" disabled={page*result.pageSize>=result.total} onClick={()=>setPage(page+1)}>Next</button></div></div></> : !error && <div className="payslip-empty"><Icon name="receipt" size={36}/><h3>No payslips yet</h3><p>{appliedSearch || year || companyId || payRunId ? 'No statements match your filters. Try a different search or pay year.' : 'Statements appear here after your workspace admin finalizes payroll. Past pay periods stay available.'}</p></div>}
    </section>}
    <dialog ref={detailRef} className="payslip-dialog" aria-labelledby="payslip-title" onClose={()=>setSelected(null)}>{selected && <><div className="payslip-dialog-heading"><div><p className="eyebrow">ENGRAVE ON PAYROLE · PAY STATEMENT</p><h2 id="payslip-title">{selected.employee.name}</h2><p>{selected.employee.employeeNumber} · {selected.company.name}</p></div><button className="icon-button" aria-label="Close payslip" onClick={()=>detailRef.current?.close()}><Icon name="close"/></button></div>{selected.isSample && <p className="payslip-sample-note" role="note">SAMPLE PAYSLIP · For download testing only. No payment was made.</p>}<div className="payslip-period"><span>Pay date<strong>{date(selected.payRun.payDate)}</strong></span><span>Pay period<strong>{date(selected.payRun.payPeriodStart)} – {date(selected.payRun.payPeriodEnd)}</strong></span></div><dl className="payslip-breakdown">{([['Regular hours',selected.regularHours.toFixed(2)],['Overtime hours',selected.overtimeHours.toFixed(2)],['Gross pay',money(selected.grossPay)],['CPP',money(selected.cppEmployee)],['CPP2',money(selected.cpp2Employee)],['EI',money(selected.eiEmployee)],['Federal tax',money(selected.federalTax)],['Provincial tax',money(selected.provincialTax)],['Total deductions',money(selected.totalDeductions)]]).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><div className="payslip-net-card"><span>Net pay · CAD</span><strong>{money(selected.netPay)}</strong></div>{error && <p role="alert" className="ep-alert ep-alert-error">{error}</p>}<div className="payslip-dialog-actions"><button className="ep-button ep-button-secondary" disabled={!!busy} onClick={()=>pdf(selected,true)}>View PDF</button><button className="ep-button ep-button-primary" disabled={!!busy} onClick={()=>pdf(selected,false)}>Download PDF</button></div></>}</dialog>
    <dialog ref={pdfRef} className="payslip-pdf-dialog" aria-label="Payslip PDF preview" onClose={()=>setPdfUrl('')}><div className="payslip-dialog-heading"><h2>Payslip PDF</h2><button className="icon-button" aria-label="Close PDF preview" onClick={closePdf}><Icon name="close"/></button></div>{pdfUrl && <><p className="muted">Use the PDF toolbar to print or save your statement. <a href={pdfUrl} download="payslip.pdf">Download PDF</a></p><iframe title="Payslip PDF" src={pdfUrl}/></>}</dialog>
  </main>;
}
