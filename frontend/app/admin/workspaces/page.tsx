"use client";
import { FormEvent, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import WorkspaceManager, { type WorkspaceChange } from "@/components/workspace-manager";
import { Icon } from "@/components/icon";

type Workspace = { id: string; name: string; isActive: boolean; createdAt: string; _count: { companies: number; users: number }; users: { id: string; firstName: string; lastName: string; email: string }[] };
const headers = () => ({ Authorization: `Bearer ${localStorage.getItem("accessToken") || ""}` });
export default function AdminWorkspacesPage() {
  const [managing, setManaging] = useState<{id: string; mode: "edit" | "remove"} | null>(null);
  function workspaceChanged(change: WorkspaceChange) {
    setWorkspaces(current=>change.deleted ? current.filter(workspace=>workspace.id!==change.id) : current.map(workspace=>workspace.id===change.id ? {...workspace,name:change.name,isActive:change.isActive ?? workspace.isActive} : workspace));
    setMessage(change.deleted ? `${change.name} was deleted.` : `${change.name} was updated.`);
  }
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [allowed, setAllowed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      if (!localStorage.getItem("accessToken")) { window.location.assign("/"); return; }
      try {
        const me = await apiFetch("/api/auth/me", { headers: headers(), signal: controller.signal }).then(response => response.json());
        if (me.role !== "PLATFORM_ADMIN") { window.location.assign("/dashboard"); return; }
        if (me.mustChangePassword) { window.location.assign("/change-password"); return; }
        const response = await apiFetch("/api/admin/workspaces", { headers: headers(), signal: controller.signal });
        const data = await response.json();
        if (!controller.signal.aborted) { setAllowed(true); setWorkspaces(data); }
      } catch (error) { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Unable to load workspaces"); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load(); return () => controller.abort();
  }, []);
  async function createWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    setCreating(true); setError(""); setMessage("");
    try {
      const response = await apiFetch("/api/admin/workspaces", { method: "POST", headers: { ...headers(), "Content-Type": "application/json" }, body: JSON.stringify({ organizationName: data.get("organizationName"), firstName: data.get("firstName"), lastName: data.get("lastName"), email: data.get("email"), password: data.get("password") }) });
      const created = await response.json();
      const list = await apiFetch("/api/admin/workspaces", { headers: headers() }).then(response => response.json());
      setWorkspaces(list); setFormOpen(false); form.reset();
      setMessage(`${created.workspace.name} is ready. Share the administrator login with ${created.admin.email} securely. They will choose a new password at first sign-in.`);
    } catch (error) { setError(error instanceof Error ? error.message : "Unable to create workspace"); }
    finally { setCreating(false); }
  }
  const filtered = workspaces.filter(workspace => `${workspace.name} ${workspace.users[0]?.email || ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  if (!allowed) return <main><div className="ep-card" role="status">{error || (loading ? "Loading your admin console…" : "Administrator access is required.")}</div></main>;
  return <main className="admin-workspaces-page">
    <div className="page-heading"><div><p className="eyebrow">PLATFORM ADMINISTRATION</p><h1>Workspaces<span className="heading-dot">.</span></h1><p>Create a home for each team and give their administrator the keys.</p></div><button className="ep-button ep-button-primary" onClick={() => { setFormOpen(!formOpen); setError(""); setMessage(""); }}><Icon name={formOpen ? "close" : "plus"} size={17}/>{formOpen ? "Close form" : "Create workspace"}</button></div>
    {error && <p role="alert" className="ep-alert ep-alert-error">{error}</p>}
    {message && <p role="status" className="ep-alert ep-alert-success">{message}</p>}
    <div className="stats-grid admin-stats"><div className="stat-card"><div className="stat-top"><span>Workspaces</span><span className="stat-icon"><Icon name="building"/></span></div><strong>{workspaces.length}</strong><p>Teams with their own space</p></div><div className="stat-card"><div className="stat-top"><span>Workspace users</span><span className="stat-icon"><Icon name="people"/></span></div><strong>{workspaces.reduce((sum,workspace) => sum + workspace._count.users, 0)}</strong><p>Administrators and team members</p></div><div className="stat-card"><div className="stat-top"><span>Companies</span><span className="stat-icon"><Icon name="wallet"/></span></div><strong>{workspaces.reduce((sum,workspace) => sum + workspace._count.companies, 0)}</strong><p>Businesses inside their workspaces</p></div></div>
    {formOpen && <section className="ep-card admin-create-card"><div className="section-title"><span className="section-icon"><Icon name="plus"/></span><div><h2>Create a workspace</h2><p className="card-description">Set up the workspace and its first administrator. They can then add companies and invite their team.</p></div></div><form onSubmit={createWorkspace} className="admin-workspace-form"><label className="ep-field full-width"><span>Workspace name</span><input name="organizationName" required maxLength={200} placeholder="e.g. Northstar Operations"/></label><label className="ep-field"><span>Administrator first name</span><input name="firstName" required maxLength={100} autoComplete="off"/></label><label className="ep-field"><span>Administrator last name</span><input name="lastName" required maxLength={100} autoComplete="off"/></label><label className="ep-field"><span>Administrator email</span><input name="email" type="email" required maxLength={254} autoComplete="off" placeholder="admin@company.com"/></label><label className="ep-field"><span>Temporary password</span><input name="password" type="password" required minLength={12} maxLength={72} autoComplete="new-password" placeholder="At least 12 characters"/></label><p className="admin-password-note full-width"><Icon name="lock" size={15}/>The administrator must change this temporary password at first sign-in.</p><button disabled={creating} className="ep-button ep-button-primary full-width" type="submit">{creating ? "Creating workspace…" : "Create workspace and administrator"}<Icon name="arrow" size={17}/></button></form></section>}
    <section className="ep-card" id="workspace-list"><div className="workspace-list-heading"><div className="section-title"><span className="section-icon"><Icon name="building"/></span><div><h2>Your workspaces</h2><p className="card-description">A clear view of every team you’ve set up.</p></div></div><label className="sr-only" htmlFor="filter-workspaces">Search workspaces</label><input id="filter-workspaces" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search workspaces or administrators"/></div>{filtered.length ? <div className="overflow-x-auto"><table><thead><tr><th>Workspace</th><th>Administrator</th><th>Users</th><th>Companies</th><th>Status</th><th>Created</th><th>Actions</th></tr></thead><tbody>{filtered.map(workspace => <tr key={workspace.id}><td><strong>{workspace.name}</strong></td><td>{workspace.users[0] ? <>{workspace.users[0].firstName} {workspace.users[0].lastName}<span className="workspace-admin-email">{workspace.users[0].email}</span></> : "No active administrator"}</td><td>{workspace._count.users}</td><td>{workspace._count.companies}</td><td><span className="workspace-status">{workspace.isActive ? "Active" : "Inactive"}</span></td><td>{workspace.createdAt.slice(0,10)}</td><td><div className="management-row-actions"><button className="ep-button ep-button-secondary" aria-label={`Edit workspace ${workspace.name}`} onClick={()=>setManaging({id:workspace.id,mode:"edit"})}>Edit</button><button className="ep-button ep-button-secondary" aria-label={`Remove workspace ${workspace.name}`} onClick={()=>setManaging({id:workspace.id,mode:"remove"})}>Remove</button></div></td></tr>)}</tbody></table></div> : <div className="empty-state"><span className="empty-icon"><Icon name="building" size={26}/></span><h3>{query ? "No matching workspaces" : "A new team starts here."}</h3><p>{query ? "Try a different name or email address." : "Create a workspace and appoint its first administrator."}</p></div>}</section>
    {managing && <WorkspaceManager key={`${managing.id}-${managing.mode}`} id={managing.id} mode={managing.mode} onClose={()=>setManaging(null)} onChanged={workspaceChanged}/>}
  </main>;
}
