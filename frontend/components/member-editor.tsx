"use client";
import { FormEvent, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { Icon } from './icon';
type Member = {id: string; firstName: string; lastName: string; email: string; role: string};
export default function MemberEditor({companyId, member, onClose, onSaved}: {companyId: string; member: Member; onClose: ()=>void; onSaved: ()=>Promise<void>}) {
  const dialog=useRef<HTMLDialogElement>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  useEffect(()=>{dialog.current?.showModal();},[]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();const data=new FormData(event.currentTarget);setBusy(true);setError('');
    const payload={email:String(data.get('email')||'').trim(),...(member.role==='EMPLOYEE_SELF_SERVICE'?{}:{firstName:String(data.get('firstName')||'').trim(),lastName:String(data.get('lastName')||'').trim()})};
    try {await apiFetch(`/api/companies/${companyId}/members/${member.id}`,{method:'PATCH',headers:{Authorization:`Bearer ${localStorage.getItem('accessToken')||''}`,'Content-Type':'application/json'},body:JSON.stringify(payload)});await onSaved();}
    catch(e){setError(e instanceof Error?e.message:'Unable to edit user');}finally{setBusy(false);}
  }
  return <dialog ref={dialog} className="management-dialog" aria-labelledby="member-editor-title" onClose={onClose} onCancel={e=>{if(busy)e.preventDefault();}}><div className="management-dialog-heading"><div><p className="eyebrow">WORKSPACE ACCESS</p><h2 id="member-editor-title">{member.role==='EMPLOYEE_SELF_SERVICE'?'Edit employee login':'Edit workspace user'}</h2><p>{member.firstName} {member.lastName}</p></div><button className="icon-button" disabled={busy} aria-label="Close user editor" onClick={()=>dialog.current?.close()}><Icon name="close"/></button></div>{error&&<p role="alert" className="ep-alert ep-alert-error">{error}</p>}<form className="management-form" onSubmit={save}>{member.role!=='EMPLOYEE_SELF_SERVICE'&&<><label className="ep-field"><span>First name</span><input name="firstName" required maxLength={100} defaultValue={member.firstName}/></label><label className="ep-field"><span>Last name</span><input name="lastName" required maxLength={100} defaultValue={member.lastName}/></label></>}<label className="ep-field"><span>Login email</span><input name="email" type="email" required maxLength={254} defaultValue={member.email}/></label><p className="muted">Changing the login email signs out this user. Their password stays the same.</p><div className="management-actions"><button type="button" className="ep-button ep-button-secondary" disabled={busy} onClick={()=>dialog.current?.close()}>Cancel</button><button className="ep-button ep-button-primary" disabled={busy}>{busy?'Saving…':'Save user'}</button></div></form></dialog>;
}
