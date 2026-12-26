"use client";
import { FormEvent, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { saveWorkspaceSession } from '@/lib/workspace';
import { Icon } from '@/components/icon';

type Profile = {id:string;firstName:string;lastName:string;email:string;dateOfBirth:string|null;contactNumber:string|null;role:string;mustChangePassword:boolean};
const headers=()=>({Authorization:`Bearer ${localStorage.getItem('accessToken')||''}`,'Content-Type':'application/json'});
const roles:Record<string,string>={PLATFORM_ADMIN:'Platform administrator',ADMIN:'Workspace administrator',EMPLOYEE:'Workspace user',EMPLOYEE_SELF_SERVICE:'Employee',PAYROLL_MANAGER:'Payroll manager',ACCOUNTANT:'Accountant'};

export default function ProfilePage() {
  const [profile,setProfile]=useState<Profile|null>(null);
  const [firstName,setFirstName]=useState('');const [lastName,setLastName]=useState('');const [email,setEmail]=useState('');const [birth,setBirth]=useState('');const [phone,setPhone]=useState('');const [emailPassword,setEmailPassword]=useState('');
  const [saving,setSaving]=useState(false);const [changingPassword,setChangingPassword]=useState(false);const [error,setError]=useState('');const [message,setMessage]=useState('');const [passwordError,setPasswordError]=useState('');const [passwordMessage,setPasswordMessage]=useState('');
  useEffect(()=>{
    if(!localStorage.getItem('accessToken')){window.location.assign('/');return;}
    const controller=new AbortController();
    apiFetch('/api/auth/profile',{headers:headers(),signal:controller.signal,cache:'no-store'}).then(r=>r.json()).then((data:Profile)=>{
      if(data.mustChangePassword){window.location.assign('/change-password');return;}
      setProfile(data);setFirstName(data.firstName);setLastName(data.lastName);setEmail(data.email);setBirth(data.dateOfBirth||'');setPhone(data.contactNumber||'');
    }).catch(e=>{if(!controller.signal.aborted)setError(e.message);});return()=>controller.abort();
  },[]);
  const emailChanged=!!profile&&email.trim().toLowerCase()!==profile.email;
  const busy=saving||changingPassword;
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if(busy)return;setSaving(true);setError('');setMessage('');
    try{
      const response=await apiFetch('/api/auth/profile',{method:'PATCH',headers:headers(),body:JSON.stringify({firstName:firstName.trim(),lastName:lastName.trim(),email:email.trim().toLowerCase(),dateOfBirth:birth||null,contactNumber:phone.trim()||null,...(emailChanged?{currentPassword:emailPassword}:{})})});
      const data=await response.json();saveWorkspaceSession(data);setProfile(data.profile);setFirstName(data.profile.firstName);setLastName(data.profile.lastName);setEmail(data.profile.email);setBirth(data.profile.dateOfBirth||'');setPhone(data.profile.contactNumber||'');setEmailPassword('');
      setMessage(emailChanged?'Profile saved. Use your updated email for your next sign-in.':'Your profile has been updated.');
    }catch(e){setError(e instanceof Error?e.message:'Unable to save profile');}finally{setSaving(false);}
  }
  async function password(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if(busy)return;const form=event.currentTarget;const data=new FormData(form);setPasswordError('');setPasswordMessage('');
    if(data.get('newPassword')!==data.get('confirmPassword')){setPasswordError('The new passwords do not match.');return;}
    setChangingPassword(true);
    try{
      const response=await apiFetch('/api/auth/change-password',{method:'POST',headers:headers(),body:JSON.stringify({currentPassword:data.get('currentPassword'),newPassword:data.get('newPassword')})});
      const session=await response.json();saveWorkspaceSession(session);setProfile(current=>current?{...current,...session.user}:current);form.reset();setPasswordMessage('Password changed. Your other sessions have been signed out.');
    }catch(e){setPasswordError(e instanceof Error?e.message:'Unable to change password');}finally{setChangingPassword(false);}
  }
  if(!profile)return <main className="profile-page"><div className="ep-card" role={error?'alert':'status'}>{error||'Loading your profile…'}</div></main>;
  return <main className="profile-page"><div className="page-heading"><div><p className="eyebrow">YOUR ACCOUNT, YOUR DETAILS</p><h1>My profile<span>.</span></h1><p>Keep your personal information and sign-in details up to date.</p></div><span className="payslip-heading-icon"><Icon name="people" size={28}/></span></div>
    <div className="profile-layout"><section className="ep-card profile-details" aria-labelledby="personal-details-title"><div className="section-title"><span className="section-icon"><Icon name="people"/></span><div><h2 id="personal-details-title">Personal details</h2><p className="card-description">A few details that make this account yours.</p></div></div>
      {error&&<p role="alert" className="ep-alert ep-alert-error">{error}</p>}{message&&<p role="status" className="ep-alert ep-alert-success">{message}</p>}
      <form onSubmit={save} className="profile-form" aria-label="Personal details"><label className="ep-field"><span>First name</span><input name="firstName" required maxLength={100} autoComplete="given-name" value={firstName} onChange={e=>setFirstName(e.target.value)}/></label><label className="ep-field"><span>Last name</span><input name="lastName" required maxLength={100} autoComplete="family-name" value={lastName} onChange={e=>setLastName(e.target.value)}/></label>
        <label className="ep-field"><span>Date of birth <small>(optional)</small></span><input name="dateOfBirth" type="date" min="1900-01-01" max={new Date().toISOString().slice(0,10)} autoComplete="bday" value={birth} onChange={e=>setBirth(e.target.value)}/></label><label className="ep-field"><span>Contact number <small>(optional)</small></span><input name="contactNumber" type="tel" maxLength={32} autoComplete="tel" placeholder="e.g. +1 555 010 1234" value={phone} onChange={e=>setPhone(e.target.value)}/></label>
        <label className="ep-field full-width"><span>Email address</span><input name="email" type="email" aria-label="Email address" aria-describedby="profile-email-help" required maxLength={254} autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/><small id="profile-email-help">This is the email you use to sign in.</small></label>
        {emailChanged&&<div className="profile-email-check full-width"><label className="ep-field"><span>Current password to change email</span><input name="emailCurrentPassword" type="password" required maxLength={72} autoComplete="current-password" value={emailPassword} onChange={e=>setEmailPassword(e.target.value)}/></label><p>Confirm your password to use this email for sign-in. Your other sessions will be signed out.</p></div>}
        <div className="profile-save full-width"><button className="ep-button ep-button-primary" disabled={busy||!firstName.trim()||!lastName.trim()}>{saving?'Saving…':'Save profile'}<Icon name="check" size={16}/></button></div>
      </form></section>
      <div className="profile-side"><section className="ep-card profile-summary"><span className="profile-avatar">{profile.firstName[0]}{profile.lastName[0]}</span><h2>{profile.firstName} {profile.lastName}</h2><p>{profile.email}</p><span className="payslip-count">{roles[profile.role]||profile.role.replaceAll('_',' ')}</span></section>
      <section className="ep-card profile-password" aria-labelledby="password-title"><div className="section-title"><span className="section-icon"><Icon name="lock"/></span><div><h2 id="password-title">Change password</h2><p className="card-description">Keep your account secure.</p></div></div>{passwordError&&<p role="alert" className="ep-alert ep-alert-error">{passwordError}</p>}{passwordMessage&&<p role="status" className="ep-alert ep-alert-success">{passwordMessage}</p>}<form onSubmit={password} className="profile-password-form" aria-label="Change password"><label className="ep-field"><span>Current password</span><input name="currentPassword" type="password" required maxLength={72} autoComplete="current-password"/></label><label className="ep-field"><span>New password</span><input name="newPassword" type="password" aria-label="New password" aria-describedby="profile-password-help" required minLength={12} maxLength={72} autoComplete="new-password"/><small id="profile-password-help">Use at least 12 characters.</small></label><label className="ep-field"><span>Confirm new password</span><input name="confirmPassword" type="password" required minLength={12} maxLength={72} autoComplete="new-password"/></label><button className="ep-button ep-button-secondary" disabled={busy}>{changingPassword?'Updating…':'Update password'}<Icon name="lock" size={15}/></button></form></section></div>
    </div>
  </main>;
}
