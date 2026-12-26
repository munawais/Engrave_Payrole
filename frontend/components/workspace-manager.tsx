"use client";
import { FormEvent, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { Icon } from './icon';

type Details = { id: string; name: string; isActive: boolean; canDelete: boolean; _count: { users: number; companies: number }; administrators: {id: string; firstName: string; lastName: string; email: string; isActive: boolean}[]; companies: {id: string; name: string; province: string; isActive: boolean}[] };
export type WorkspaceChange = {id: string; name: string; isActive?: boolean; deleted?: boolean};
const headers = () => ({Authorization:`Bearer ${localStorage.getItem('accessToken') || ''}`,'Content-Type':'application/json'});

export default function WorkspaceManager({id, mode, onClose, onChanged}: {id: string; mode: 'edit' | 'remove'; onClose: ()=>void; onChanged: (change: WorkspaceChange)=>void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [workspace,setWorkspace] = useState<Details | null>(null);
  const [name,setName] = useState(''); const [active,setActive] = useState(true); const [confirmation,setConfirmation] = useState('');
  const [busy,setBusy] = useState(false); const [error,setError] = useState('');
  useEffect(()=> {
    dialog.current?.showModal(); const controller = new AbortController();
    apiFetch(`/api/admin/workspaces/${id}`,{headers:headers(),signal:controller.signal,cache:'no-store'}).then(r=>r.json()).then((data:Details)=>{setWorkspace(data);setName(data.name);setActive(data.isActive);}).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[id]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError('');
    try {
      const response = await apiFetch(`/api/admin/workspaces/${id}`,{method:'PATCH',headers:headers(),body:JSON.stringify({name:name.trim(),isActive:active})});
      onChanged(await response.json());onClose();
    }catch(e){setError(e instanceof Error?e.message:'Unable to update workspace');}finally{setBusy(false);}
  }
  async function deactivate() {
    if(!workspace)return;setBusy(true);setError('');
    try {
      const response=await apiFetch(`/api/admin/workspaces/${id}`,{method:'PATCH',headers:headers(),body:JSON.stringify({isActive:false})});
      const updated=await response.json();setWorkspace({...workspace,isActive:false,canDelete:workspace._count.companies===0});setActive(false);onChanged(updated);
    }catch(e){setError(e instanceof Error?e.message:'Unable to deactivate workspace');}finally{setBusy(false);}
  }
  async function remove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError('');
    try {
      const response=await apiFetch(`/api/admin/workspaces/${id}`,{method:'DELETE',headers:headers(),body:JSON.stringify({confirmationName:confirmation})});
      onChanged(await response.json());onClose();
    }catch(e){setError(e instanceof Error?e.message:'Unable to remove workspace');}finally{setBusy(false);}
  }
  return <dialog ref={dialog} className="management-dialog" aria-labelledby="workspace-dialog-title" onClose={onClose} onCancel={e=>{if(busy)e.preventDefault();}}>
    <div className="management-dialog-heading"><div><p className="eyebrow">PLATFORM ADMINISTRATION</p><h2 id="workspace-dialog-title">{mode==='edit'?'Edit workspace':'Remove workspace'}</h2><p>{workspace?.name || 'Loading workspace…'}</p></div><button className="icon-button" disabled={busy} aria-label="Close workspace management" onClick={()=>dialog.current?.close()}><Icon name="close"/></button></div>
    {error && <p role="alert" className="ep-alert ep-alert-error">{error}</p>}
    {workspace && <><div className="management-summary"><span>{workspace._count.users} users</span><span>{workspace._count.companies} companies</span><span className="workspace-status">{workspace.isActive?'Active':'Inactive'}</span></div>
      {mode==='edit' ? <><form onSubmit={save} className="management-form"><label className="ep-field"><span>Workspace name</span><input name="workspaceName" required maxLength={200} value={name} onChange={e=>setName(e.target.value)}/></label><label className="members-permission"><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/><span>Workspace active</span></label><p className="muted">Deactivating this workspace blocks sign-in for all workspace administrators, users and employees. Existing sessions are revoked. Reactivation allows them to sign in again.</p><div className="management-actions"><button type="button" disabled={busy} className="ep-button ep-button-secondary" onClick={()=>dialog.current?.close()}>Cancel</button><button disabled={busy || !name.trim()} className="ep-button ep-button-primary">{busy?'Saving…':'Save workspace'}</button></div></form><section className="management-section"><h3>Workspace administrators</h3>{workspace.administrators.length?workspace.administrators.map(admin=><p key={admin.id}><strong>{admin.firstName} {admin.lastName}</strong><small>{admin.email}{!admin.isActive?' · Inactive':''}</small></p>):<p>No workspace administrators found.</p>}</section><section className="management-section"><h3>Companies</h3>{workspace.companies.length?workspace.companies.map(company=><p key={company.id}><strong>{company.name}</strong><small>{company.province} · {company.isActive?'Active':'Inactive'}</small></p>):<p>No companies have been created.</p>}{workspace._count.companies>workspace.companies.length && <p>Showing the first {workspace.companies.length} companies.</p>}</section></> : <section className="management-section"><h3>{workspace._count.companies?'Keep existing records':'Delete an empty workspace'}</h3><p>{workspace._count.companies?'This workspace contains company records and cannot be deleted. Deactivate it to stop member access while preserving its records.':'Deleting this workspace permanently removes its user accounts. Deactivate it first, then type its name to confirm.'}</p>{workspace.isActive && <button className="ep-button ep-button-secondary" disabled={busy} onClick={deactivate}>{busy?'Updating…':'Deactivate workspace'}</button>}{workspace.canDelete && <form className="management-form" onSubmit={remove}><label className="ep-field"><span>Type {workspace.name} to confirm</span><input name="confirmationName" required value={confirmation} onChange={e=>setConfirmation(e.target.value)} autoComplete="off"/></label><button className="ep-button management-danger" disabled={busy || confirmation!==workspace.name}>{busy?'Deleting…':'Permanently delete workspace'}</button></form>}</section>}
    </>}
  </dialog>;
}
