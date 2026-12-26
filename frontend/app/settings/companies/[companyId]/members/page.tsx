'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useCompanyContext, useWorkspaceUser } from '@/lib/workspace';
import MemberEditor from '@/components/member-editor';
import { Icon } from '@/components/icon';

type Member = {id: string; userId: string; email: string; firstName: string; lastName: string; role: string; isOwner: boolean; canManageRoles: boolean; canViewPayslips: boolean; isActive: boolean; userIsActive: boolean; mustChangePassword: boolean};
type Employee = {id: string; name: string; employeeNumber: string; isActive: boolean; login: {email: string; isActive: boolean; membershipId?: string; mustChangePassword: boolean} | null};
const roles = [['OWNER','Owner'],['PAYROLL_SUPERVISOR','Payroll supervisor'],['ACCOUNTS_MANAGER','Accounts manager'],['PAYROLL_CLERK','Payroll clerk'],['ACCOUNTANT','Accountant'],['HR_MANAGER','HR manager'],['AUDITOR','Auditor']];
const headers = () => ({Authorization: `Bearer ${localStorage.getItem('accessToken') || ''}`,'Content-Type':'application/json'});

export default function CompanyMembersPage() {
  const params = useParams(); const companyId = String(params.companyId || ''); useCompanyContext(companyId);
  const user = useWorkspaceUser();
  const [editingMember,setEditingMember] = useState<Member | null>(null);
  const [companies,setCompanies] = useState<{id: string; name: string}[]>([]); const [members,setMembers] = useState<Member[]>([]); const [employees,setEmployees] = useState<Employee[]>([]);
  const [loading,setLoading] = useState(true); const [busy,setBusy] = useState(false); const [form,setForm] = useState<'staff' | 'employee' | ''>(''); const [selectedEmployee,setSelectedEmployee] = useState('');
  const [error,setError] = useState(''); const [message,setMessage] = useState('');
  const actor = members.find(m=>m.userId===user.id); const isAdmin = user.role === 'ADMIN' || !!actor?.isOwner; const canManage = isAdmin || !!actor?.canManageRoles;
  const load = useCallback(async () => {
    const [companyRes,memberRes] = await Promise.all([apiFetch('/api/companies',{headers:headers(),cache:'no-store'}),apiFetch(`/api/companies/${companyId}/members`,{headers:headers(),cache:'no-store'})]);
    const [companies,members]: [{id:string;name:string}[], Member[]] = await Promise.all([companyRes.json(),memberRes.json()]);
    setCompanies(companies);setMembers(members);
    let profile: {id?:string;role?:string} = {}; try {profile=JSON.parse(localStorage.getItem('payrollUser') || '{}');} catch {}
    if (profile.role === 'ADMIN' || members.some(m=>m.userId===profile.id && m.isOwner)) {
      setEmployees(await (await apiFetch(`/api/companies/${companyId}/members/employee-access`,{headers:headers(),cache:'no-store'})).json());
    }
  },[companyId]);
  useEffect(()=> { let active=true;load().catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;}; },[load]);
  async function action(work: ()=>Promise<void>, success: string) {
    setBusy(true);setError('');setMessage('');
    try {await work();await load();setMessage(success);} catch(e) {setError(e instanceof Error ? e.message : 'Unable to update access');} finally {setBusy(false);}
  }
  async function patch(id: string, body: {role?: string; canViewPayslips?: boolean; isActive?: boolean; userIsActive?: boolean}, success: string) {
    const previous = members;
    setMembers(current=>current.map(member=>member.id===id ? {...member,...body} : member));
    await action(async()=>{
      try { await apiFetch(`/api/companies/${companyId}/members/${id}`,{method:'PATCH',headers:headers(),body:JSON.stringify(body)}); }
      catch(error) { setMembers(previous); throw error; }
    },success);
  }
  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();const target=event.currentTarget; const data=new FormData(target);
    const value = (key: string) => String(data.get(key) || '');
    if (value('temporaryPassword') !== value('confirmation')) {setError('The temporary passwords do not match.');return;}
    const employee = form === 'employee';
    const payload = employee ? {employeeId:value('employeeId'),email:value('email'),temporaryPassword:value('temporaryPassword')} : {firstName:value('firstName'),lastName:value('lastName'),email:value('email'),role:value('role'),temporaryPassword:value('temporaryPassword'),...(isAdmin ? {canViewPayslips:data.get('canViewPayslips') === 'on'} : {})};
    await action(async()=> {
      await apiFetch(`/api/companies/${companyId}/members${employee?'/employee-access':''}`,{method:'POST',headers:headers(),body:JSON.stringify(payload)});
      target.reset();setForm('');setSelectedEmployee('');
    },`${employee ? 'Employee login' : 'Workspace user'} created. Share the temporary password securely. They must change it at first sign-in.`);
  }
  const company=companies.find(c=>c.id===companyId);
  return <main className="members-page"><div className="page-heading"><div><p className="eyebrow">THE RIGHT ACCESS FOR YOUR PEOPLE</p><h1>Company members<span>.</span></h1><p>Manage staff permissions and employee logins for {company?.name || 'this company'}.</p></div><label className="ep-field"><span>Company</span><select aria-label="Company" value={companyId} onChange={e=>window.location.assign(`/settings/companies/${e.target.value}/members`)}>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label></div>
    <Link href="/dashboard" className="members-back">← Back to dashboard</Link>
    {error && <p role="alert" className="ep-alert ep-alert-error">{error}</p>}{message && <p role="status" className="ep-alert ep-alert-success">{message}</p>}
    <section className="ep-card"><div className="payslip-list-heading"><div><h2>Workspace staff</h2><p>Admins always have payslip access. Grant it to other staff when needed.</p></div>{canManage && <button className="ep-button ep-button-primary" onClick={()=>{setForm(form==='staff'?'':'staff');setError('');setMessage('');}}>Create workspace user</button>}</div>
      {loading ? <p role="status" className="payslip-empty">Loading company access…</p> : <div className="payslip-table-wrap"><table className="payslip-table"><thead><tr><th>Member</th><th>Company role</th><th>View and download payslips</th><th>Access</th></tr></thead><tbody>{members.filter(m=>m.role!=='EMPLOYEE_SELF_SERVICE').map(member=><tr key={member.id}><td><strong>{member.firstName} {member.lastName}</strong><small>{member.email}</small>{(!member.isActive || !member.userIsActive) && <small>Inactive</small>}{member.mustChangePassword && <small>Temporary password · change required</small>}</td><td><select aria-label={`Role for ${member.email}`} value={member.role} disabled={busy || !canManage || member.isOwner} onChange={e=>patch(member.id,{role:e.target.value},'Company role updated.')}>
        {roles.filter(([value])=>value!=='OWNER' || actor?.isOwner || member.isOwner).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select></td><td>{member.isOwner ? <span className="payslip-status">Always allowed</span> : <label className="members-permission"><input type="checkbox" aria-label={`Payslip access for ${member.email}`} checked={member.canViewPayslips} disabled={busy || !isAdmin} onChange={e=>patch(member.id,{canViewPayslips:e.target.checked},e.target.checked?'Payslip access granted.':'Payslip access removed.')}/><span>{member.canViewPayslips?'Allowed':'Not allowed'}</span></label>}</td><td>{member.isOwner ? <span className="muted">Owner</span> : canManage && <div className="management-row-actions">{isAdmin&&<button className="ep-button ep-button-secondary" disabled={busy} onClick={()=>setEditingMember(member)}>Edit user</button>}<button className="ep-button ep-button-secondary" disabled={busy || member.userId===user.id} onClick={()=>{const active=member.isActive&&member.userIsActive;patch(member.id,{isActive:!active,...(isAdmin?{userIsActive:!active}:{})},active?'User deactivated.':'User activated.');}}>{member.isActive&&member.userIsActive?'Deactivate user':'Activate user'}</button></div>}</td></tr>)}</tbody></table></div>}
    </section>
    {isAdmin && <section className="ep-card"><div className="payslip-list-heading"><div><h2>Employee self-service</h2><p>Employees use the same sign-in page and can see only their own finalized and paid payslips.</p></div><button className="ep-button ep-button-primary" disabled={!employees.some(e=>!e.login)} onClick={()=>{setForm(form==='employee'?'':'employee');setError('');setMessage('');}}>Create employee login</button></div><div className="payslip-table-wrap"><table className="payslip-table"><thead><tr><th>Employee</th><th>Login email</th><th>Status</th><th>Access</th></tr></thead><tbody>{employees.map(employee=><tr key={employee.id}><td><strong>{employee.name}</strong><small>{employee.employeeNumber}{!employee.isActive?' · Former employee':''}</small></td><td>{employee.login?.email || 'No login created'}</td><td><span className={`payslip-status ${employee.login?.isActive?'is-paid':''}`}>{!employee.login?'Not set up':employee.login.isActive?'Active':'Revoked'}</span>{employee.login?.mustChangePassword && <small>Password change required</small>}</td><td>{employee.login?.membershipId ? <div className="management-row-actions"><button className="ep-button ep-button-secondary" onClick={()=>{const member=members.find(m=>m.id===employee.login?.membershipId);if(member)setEditingMember(member);}}>Edit login</button><button className="ep-button ep-button-secondary" disabled={busy} onClick={()=>patch(employee.login!.membershipId!,{isActive:!employee.login!.isActive,userIsActive:!employee.login!.isActive},employee.login!.isActive?'Employee access revoked.':'Employee access restored.')}>{employee.login.isActive?'Revoke access':'Restore access'}</button></div> : !employee.login && <button className="ep-button ep-button-secondary" onClick={()=>{setSelectedEmployee(employee.id);setForm('employee');}}>Set up login</button>}</td></tr>)}</tbody></table></div>{!employees.length && <p className="payslip-empty">Add employee profiles before creating employee logins.</p>}</section>}
    {form && canManage && <section className="ep-card members-create" id="member-create-form"><div className="payslip-list-heading"><div><h2>{form==='employee'?'New employee login':'New workspace user'}</h2><p>Use a unique email and share the temporary password securely. A password change is required on first sign-in.</p></div><button className="icon-button" aria-label="Close create form" onClick={()=>setForm('')}><Icon name="close"/></button></div><form className="members-form" onSubmit={create} key={form}>
      {form==='employee' ? <label className="ep-field members-form-wide"><span>Employee profile</span><select name="employeeId" value={selectedEmployee} required onChange={e=>setSelectedEmployee(e.target.value)}><option value="">Select an employee</option>{employees.filter(e=>!e.login).map(e=><option key={e.id} value={e.id}>{e.name} · {e.employeeNumber}</option>)}</select></label> : <><label className="ep-field"><span>First name</span><input name="firstName" required maxLength={100}/></label><label className="ep-field"><span>Last name</span><input name="lastName" required maxLength={100}/></label></>}
      <label className="ep-field"><span>Login email</span><input name="email" type="email" required autoComplete="off" maxLength={254}/></label>
      {form==='staff' && <label className="ep-field"><span>Company role</span><select name="role" defaultValue="PAYROLL_CLERK">{roles.filter(([value])=>value!=='OWNER'||actor?.isOwner).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>}
      <label className="ep-field"><span>Temporary password</span><input name="temporaryPassword" type="password" minLength={12} maxLength={72} required autoComplete="new-password" placeholder="12+ characters, Aa, number & symbol"/></label><label className="ep-field"><span>Confirm temporary password</span><input name="confirmation" type="password" minLength={12} maxLength={72} required autoComplete="new-password"/></label>
      {form==='staff' && isAdmin && <label className="members-permission members-form-wide"><input name="canViewPayslips" type="checkbox"/><span>Allow viewing and downloading employee payslips for this company</span></label>}
      {form==='employee' && <p className="members-form-wide muted">This account can access only the selected employee’s statements. It cannot manage payroll or view another employee’s records.</p>}
      <div className="members-form-wide"><button className="ep-button ep-button-primary" disabled={busy}>{busy?'Creating…':form==='employee'?'Create employee login':'Create workspace user'}</button></div>
    </form></section>}
    {editingMember && <MemberEditor key={editingMember.id} companyId={companyId} member={editingMember} onClose={()=>setEditingMember(null)} onSaved={async()=>{await load();setMessage('User details updated.');setEditingMember(null);}}/>}
  </main>;
}
