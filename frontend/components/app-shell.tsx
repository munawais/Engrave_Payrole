"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Brand from "./brand";
import { Icon, type IconName } from "./icon";
import { signOut, useWorkspaceUser } from "@/lib/workspace";
import { apiFetch } from "@/lib/api";
import { companyPermissions, type CompanyAccess } from "@/lib/company";

type NavItem = { label: string; href: string; icon: IconName; description?: string };
const primary: NavItem[] = [
  { label: "Overview", href: "/dashboard", icon: "grid", description: "Your workspace at a glance" },
  { label: "Employees", href: "/dashboard/employees", icon: "people", description: "Manage your people" },
  { label: "Pay runs", href: "/dashboard#pay-runs", icon: "wallet", description: "Prepare and review payroll" },
  { label: "Time & attendance", href: "/dashboard#time-entries", icon: "clock", description: "Record shifts and period hours" },
  { label: "Pay stubs", href: "/dashboard/pay-stubs", icon: "receipt", description: "View employee pay statements" },
  { label: "Payroll history", href: "/dashboard/payroll-history", icon: "history", description: "Review previous pay runs" },
];
const compliance: NavItem[] = [
  { label: "Remittances", href: "/dashboard/remittances", icon: "building", description: "Organize source deductions" },
  { label: "T4 slips", href: "/dashboard/t4", icon: "document", description: "Prepare year-end drafts" },
  { label: "Records of employment", href: "/dashboard/roe", icon: "shield", description: "Manage ROE drafts" },
];

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  useEffect(() => {
    const token = localStorage.getItem("accessToken");
    if (!token) { window.location.assign("/"); return; }
    let profile: {role?: string} = {}; try { profile = JSON.parse(localStorage.getItem("payrollUser") || "{}"); } catch {}
    if (profile.role === "EMPLOYEE_SELF_SERVICE" && !pathname.startsWith("/employee") && pathname !== "/profile") window.location.assign("/employee/payslips");
  }, [pathname]);
  const user = useWorkspaceUser();
  const [companyId, setCompanyId] = useState("");
  const [company, setCompany] = useState<CompanyAccess | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLDialogElement>(null);
  const menuRef = useRef<HTMLDialogElement>(null);
  const helpRef = useRef<HTMLDialogElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const [hash, setHash] = useState("");
  useEffect(() => {
    const onCompany = (event: Event) => setCompanyId((event as CustomEvent<string>).detail);
    const onHash = () => setHash(window.location.hash);
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "k") { event.preventDefault(); searchRef.current?.showModal(); }
      if (event.key === "Escape") setAccountOpen(false);
    };
    const onOutside = (event: PointerEvent) => { if (!accountRef.current?.contains(event.target as Node)) setAccountOpen(false); };
    setCompanyId(sessionStorage.getItem("engrave.activeCompanyId") || ""); onHash();
    window.addEventListener("engrave-company", onCompany); window.addEventListener("hashchange", onHash);
    window.addEventListener("keydown", onKey); window.addEventListener("pointerdown", onOutside);
    return () => { window.removeEventListener("engrave-company", onCompany); window.removeEventListener("hashchange", onHash); window.removeEventListener("keydown", onKey); window.removeEventListener("pointerdown", onOutside); };
  }, []);
  useEffect(() => {
    setCompany(null);
    if (!companyId || user.role === "PLATFORM_ADMIN" || user.role === "EMPLOYEE_SELF_SERVICE") return;
    const controller = new AbortController();
    apiFetch(`/api/companies/${encodeURIComponent(companyId)}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem("accessToken") || ""}` },
      signal: controller.signal, cache: "no-store",
    }).then(response => response.json()).then(setCompany).catch(() => {});
    return () => controller.abort();
  }, [companyId, user.role]);
  const permissions = companyPermissions(company || undefined, user.role);
  const settings: NavItem[] = [
    { label: "Company members", icon: "people", href: companyId ? `/settings/companies/${companyId}/members` : "/dashboard#companies" },
    { label: "Remittance settings", icon: "settings", href: companyId ? `/settings/companies/${companyId}/remittance-frequency` : "/dashboard#companies" },
  ];
  const isEmployee = user.role === "EMPLOYEE_SELF_SERVICE";
  const home = isEmployee ? "/employee/payslips" : user.role === "PLATFORM_ADMIN" ? "/admin/workspaces" : "/dashboard";
  const isPlatformAdmin = user.role === "PLATFORM_ADMIN";
  const workspacePrimary: NavItem[] = isPlatformAdmin ? [{ label: "Workspaces", href: "/admin/workspaces", icon: "building", description: "Create and manage client workspaces" }] : isEmployee ? [{ label: "My payslips", href: "/employee/payslips", icon: "receipt", description: "View and download your pay statements" }] : primary.filter(item => !company || permissions.payrollRead || !["Pay runs", "Payroll history"].includes(item.label));
  const availableCompliance = isPlatformAdmin || isEmployee ? [] : compliance.filter(item => !company || (item.label === "Records of employment" ? permissions.peopleRead : permissions.payrollRead));
  const availableSettings = settings.filter(item => item.label === "Company members" ? permissions.manageMembers || (!companyId && user.role === "ADMIN") : permissions.manageCompany || (!companyId && user.role === "ADMIN"));
  const allItems: NavItem[] = [...workspacePrimary, ...availableCompliance, ...availableSettings, {label:"My profile",href:"/profile",icon:"people",description:"Update your personal and sign-in details"}];
  const current = allItems.find(item => item.href === pathname + hash) || allItems.find(item => item.href === pathname);
  const pageTitle = current?.label || (pathname.startsWith("/settings") ? "Company settings" : "Workspace");
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || "Your account";
  const initials = `${user.firstName?.[0] || "E"}${user.lastName?.[0] || "P"}`;
  const filtered = allItems.filter(item => `${item.label} ${item.description || ""}`.toLowerCase().includes(query.toLowerCase().trim()));
  function navigation(items: NavItem[]) {
    return items.map(item => {
      const active = item.href.includes("#") ? pathname + hash === item.href : pathname === item.href && (!hash || pathname !== "/dashboard");
      return <Link key={item.label} href={item.href} className={`nav-link ${active ? "is-active" : ""}`} aria-current={active ? "page" : undefined} onClick={() => { menuRef.current?.close(); setAccountOpen(false); if (item.href.includes("#")) setHash(item.href.split("#")[1] ? `#${item.href.split("#")[1]}` : ""); else setHash(""); }}><Icon name={item.icon} size={19}/><span>{item.label}</span>{active && <span className="nav-active-dot"/>}</Link>;
    });
  }
  function sidebar() {
    return <><Link href={home} className="sidebar-brand" aria-label="Engrave On Payrole home" onClick={() => menuRef.current?.close()}><Brand/></Link><div className="workspace-label"><span className="workspace-avatar">EP</span><span>{isPlatformAdmin ? "Admin console" : "Your workspace"}<small>{isPlatformAdmin ? "Platform management" : "Canadian payroll"}</small></span><span className="workspace-live" title="Workspace"/></div><nav aria-label="Main navigation"><p className="nav-group-label">{isPlatformAdmin ? "ADMINISTRATION" : "WORKSPACE"}</p>{navigation(workspacePrimary)}{availableCompliance.length > 0 && <p className="nav-group-label">TAX & COMPLIANCE</p>}{navigation(availableCompliance)}{availableSettings.length > 0 && <p className="nav-group-label">SETTINGS</p>}{navigation(availableSettings)}</nav><div className="sidebar-footer"><div className="sidebar-note"><Icon name="sparkles"/><p>A little less admin.<br/><strong>A better payday.</strong></p><Link href={isEmployee ? home : isPlatformAdmin ? "/admin/workspaces#workspace-list" : permissions.payrollRead ? "/dashboard#pay-runs" : "/dashboard#time-entries"} onClick={() => menuRef.current?.close()}>{isEmployee ? "View my payslips" : isPlatformAdmin ? "Manage workspaces" : "Let’s get to work"} <Icon name="arrow" size={16}/></Link></div><button className="sidebar-help" onClick={() => helpRef.current?.showModal()}><Icon name="help" size={18}/>Workspace guide<Icon name="chevron" size={14}/></button></div></>;
  }
  return <div className="app-shell">
    <a href="#workspace-main" className="skip-link">Skip to content</a>
    <aside className="app-sidebar">{sidebar()}</aside>
    <div className="workspace-area">
      <header className="app-topbar"><div className="topbar-leading"><button className="icon-button mobile-menu-button" aria-label="Open navigation" onClick={() => menuRef.current?.showModal()}><Icon name="menu"/></button><div className="breadcrumb"><span>{isPlatformAdmin ? "Administration" : "Workspace"}</span><Icon name="chevron" size={13}/><strong>{pageTitle}</strong></div></div><div className="topbar-actions"><button aria-label="Search workspace" className="workspace-search" onClick={() => { setQuery(""); searchRef.current?.showModal(); }}><Icon name="search" size={17}/><span>Find your way around</span><kbd>⌘ K</kbd></button><button className="icon-button topbar-help" aria-label="Open workspace guide" onClick={() => helpRef.current?.showModal()}><Icon name="help"/></button><span className="topbar-divider"/><div className="account-container" ref={accountRef}><button className="account-button" aria-label="Account menu" aria-expanded={accountOpen} onClick={() => setAccountOpen(!accountOpen)}><span className="account-avatar">{initials}</span><span className="account-name">{name}<small>{isPlatformAdmin ? "Platform admin" : isEmployee ? "Employee" : user.role === "ADMIN" ? "Workspace admin" : "Workspace user"}</small></span><Icon name="chevron" className="rotate-90" size={14}/></button>{accountOpen && <div className="account-dropdown"><p>{name}<small>{user.email}</small></p><Link href="/profile" onClick={() => setAccountOpen(false)}><Icon name="people" size={16}/>My profile</Link><Link href="/change-password"><Icon name="lock" size={16}/>Change password</Link><button onClick={signOut}><Icon name="logout" size={16}/>Sign out</button></div>}</div></div></header>
      <div id="workspace-main" className="workspace-content">{children}</div>
      <footer className="app-footer"><span>© {new Date().getFullYear()} Engrave On Payrole</span><span>Made for your people. Built around your payday.</span></footer>
    </div>
    <dialog ref={menuRef} className="mobile-drawer" aria-label="Navigation" onClick={event => { if (event.target === event.currentTarget) menuRef.current?.close(); }}><button className="icon-button drawer-close" aria-label="Close navigation" onClick={() => menuRef.current?.close()}><Icon name="close"/></button>{sidebar()}</dialog>
    <dialog ref={searchRef} className="command-dialog" aria-labelledby="search-title" onClick={event => { if (event.target === event.currentTarget) searchRef.current?.close(); }}><div className="command-input"><Icon name="search"/><label className="sr-only" htmlFor="workspace-search-input">Search pages and actions</label><input id="workspace-search-input" placeholder="Where would you like to go?" value={query} onChange={event => setQuery(event.target.value)}/><button className="icon-button" aria-label="Close search" onClick={() => searchRef.current?.close()}><Icon name="close" size={18}/></button></div><h2 id="search-title" className="command-label">YOUR WORKSPACE</h2><div className="command-results">{filtered.length ? filtered.map(item => <Link key={item.label} href={item.href} onClick={() => searchRef.current?.close()}><span className="command-icon"><Icon name={item.icon}/></span><span>{item.label}<small>{item.description || "Manage company preferences"}</small></span><Icon name="arrow" size={17}/></Link>) : <p className="command-empty">No pages found. Try “employees” or “payroll”.</p>}</div><div className="command-footer"><span>A shortcut to everything you need.</span><kbd>esc to close</kbd></div></dialog>
    <dialog ref={helpRef} className="help-dialog" aria-labelledby="guide-title"><div className="dialog-heading"><span className="guide-icon"><Icon name="sparkles" size={24}/></span><button className="icon-button" aria-label="Close guide" onClick={() => helpRef.current?.close()}><Icon name="close"/></button></div><p className="eyebrow">A GOOD PLACE TO START</p><h2 id="guide-title">Your next great payday<br/>starts here.</h2><p className="muted">A few simple steps to get your workspace ready.</p><ol className="guide-steps"><li><span>01</span><div><strong>{isPlatformAdmin ? "Create a workspace" : isEmployee ? "Find your statements" : "Bring your people together"}</strong><p>{isPlatformAdmin ? "Create a client workspace and its first workspace administrator." : isEmployee ? "Open My payslips to see finalized and paid payroll, including past years." : "Add a company and set up your employee profiles."}</p></div></li><li><span>02</span><div><strong>{isPlatformAdmin ? "Manage workspace access" : isEmployee ? "Check the details" : "Give every hour a home"}</strong><p>{isPlatformAdmin ? "Edit workspace details or activate and deactivate a workspace from its management options." : isEmployee ? "Choose View to review your earnings, deductions and net pay." : "Select a pay period, then add shifts or period totals."}</p></div></li><li><span>03</span><div><strong>{isPlatformAdmin ? "Keep records available" : isEmployee ? "Keep a copy" : "Review with confidence"}</strong><p>{isPlatformAdmin ? "Deactivate workspaces with payroll history to retain their records. Only empty inactive workspaces can be removed." : isEmployee ? "Download a PDF for your records. Contact your workspace admin if a statement is missing." : "Calculate your pay run and review the details before finalizing."}</p></div></li></ol><Link className="ep-button ep-button-primary" href={home} onClick={() => helpRef.current?.close()}>{isPlatformAdmin ? "Manage workspaces" : isEmployee ? "Go to my payslips" : "Go to your overview"}<Icon name="arrow" size={17}/></Link></dialog>
  </div>;
}
