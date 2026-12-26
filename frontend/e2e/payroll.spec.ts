import { test, expect } from '@playwright/test';
import { randomUUID } from 'crypto';
import { PrismaClient } from '../../backend/node_modules/@prisma/client';
import { createRequire } from 'node:module';
const { hash } = createRequire(__filename)('../../backend/node_modules/bcrypt');
import { seedDemo, DEMO_ACCOUNTS, demoId } from '../../backend/prisma/seed-demo.cjs';

const email = `browser-${randomUUID()}@example.test`;
const password = 'BrowserPassword123!';
let organizationId: string;
let adminCreatedWorkspaceId: string;
let profileOrganizationId: string;
let seedCreated = false;
test.afterAll(async () => {
  const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
  try {
    const ids=[organizationId,adminCreatedWorkspaceId,profileOrganizationId,...(seedCreated?[demoId('workspace-organization'),demoId('platform-organization')]:[])].filter(Boolean);
    await db.organization.deleteMany({where:{id:{in:ids}}});
  } finally { await db.$disconnect(); }
});

test('login, employee edits, hours readiness and company switching', async ({ page, request }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  const db = new PrismaClient({datasources:{db:{url:process.env.TEST_DATABASE_URL}}});
  try { const workspace=await db.organization.create({data:{name:'Browser test workspace',slug:`browser-${randomUUID()}`,users:{create:{email,passwordHash:await hash(password,12),firstName:'Browser',lastName:'Tester',role:'ADMIN'}}}});organizationId=workspace.id; } finally {await db.$disconnect();}
  expect((await request.post('/api/auth/register',{data:{}})).status()).toBe(401);
  await page.setViewportSize({width:1440,height:1000});
  await page.goto('/');
  await expect(page.getByRole('heading',{name:/Welcome back/})).toBeVisible();
  await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeEnabled();
  await page.screenshot({path:'/tmp/engrave-login-desktop.png',animations:'disabled'});
  await page.locator('#email').fill(email); await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await expect(page).toHaveURL('/dashboard');
  await page.getByRole('button', { name: /Add company/i }).click();
  await page.locator('[name=companyName]').fill('Browser company'); await page.locator('[name=companyProvince]').selectOption('BC');
  await page.getByRole('button', { name: 'Save company', exact:true }).click();
  await expect(page.getByText('Company created successfully.', { exact:true })).toBeVisible();
  const firstCompanyId=await page.getByRole('combobox',{name:'Active company',exact:true}).inputValue();
  await page.getByRole('button', { name: 'Add employee', exact:true }).click();
  await page.locator('[name=sin]').fill('046454286'); await page.locator('[name=firstName]').fill('Browser'); await page.locator('[name=lastName]').fill('Employee');
  await page.locator('[name=hireDate]').fill('2026-01-01'); await page.locator('[name=province]').selectOption('BC'); await page.locator('[name=hourlyRate]').fill('25');
  await page.getByRole('button', { name:'Save employee', exact:true }).click();
  await expect(page.getByText('Employee created successfully.', {exact:true})).toBeVisible();
  await page.getByRole('button', { name:'Edit', exact:true }).first().click(); await page.locator('[name=lastName]').fill('Updated');
  await page.getByRole('button', { name:'Update employee', exact:true }).click(); await expect(page.getByText('Employee updated successfully.', {exact:true})).toBeVisible();
  await page.getByRole('button', {name:'Select pay period',exact:true}).click();
  const today=new Date(); const start=today.toISOString().slice(0,10);const end=new Date(today.getTime()+13*86400000).toISOString().slice(0,10);
  const periodForm=page.locator('form').filter({has:page.getByRole('button',{name:'Apply pay period',exact:true})});
  await periodForm.locator('input[type=date]').nth(0).fill(start);await periodForm.locator('input[type=date]').nth(1).fill(end);await periodForm.locator('input[type=date]').nth(2).fill(end);
  await page.getByRole('button',{name:'Apply pay period',exact:true}).click();await expect(page.getByText('Your pay period is saved and ready to use.',{exact:true})).toBeVisible();
  const hoursPanel=page.locator('#pay-period-hours');await hoursPanel.getByRole('button',{name:'Enter total hours',exact:true}).click();
  await hoursPanel.locator('select[name=employeeId]').selectOption({label:'Browser Updated'});await hoursPanel.locator('[name=regularHours]').fill('80');
  await hoursPanel.getByRole('button',{name:'Save total hours',exact:true}).click();await expect(page.getByText('Pay-period hours saved successfully.',{exact:true})).toBeVisible();
  await expect(page.locator('#pay-runs').getByText('Ready',{exact:true})).toBeVisible();
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await page.screenshot({path:'/tmp/engrave-dashboard-desktop.png',fullPage:true,animations:'disabled'});
  // Empty companies must clear dates, employees, and hours from the previously selected company.
  await page.getByRole('button',{name:/Add company/i}).click();await page.locator('[name=companyName]').fill('Empty browser company');await page.locator('[name=companyProvince]').selectOption('BC');await page.getByRole('button',{name:'Save company',exact:true}).click();
  await expect(page.getByRole('button',{name:'Select pay period',exact:true})).toBeVisible();
  await expect(page.locator('#pay-runs').getByText('Browser Updated',{exact:true})).toHaveCount(0);
  const workspaceRoutes=['/dashboard/employees','/dashboard/payroll-history','/dashboard/pay-stubs','/dashboard/remittances','/dashboard/t4','/dashboard/roe',`/settings/companies/${firstCompanyId}/members`,`/settings/companies/${firstCompanyId}/remittance-frequency`];
  for (const route of workspaceRoutes) {
    await page.goto(route); await expect(page.locator('body')).not.toContainText('Application error');
  }
  await page.screenshot({path:'/tmp/engrave-company-settings-desktop.png',animations:'disabled'});
  await page.goto('/dashboard');
  await page.getByRole('button',{name:'Search workspace',exact:true}).click();
  await page.getByRole('textbox',{name:'Search pages and actions'}).fill('employees');
  await page.getByRole('dialog').getByRole('link',{name:/Employees/}).click();
  await expect(page).toHaveURL('/dashboard/employees');
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Open navigation',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Navigation',exact:true})).toBeInViewport();
  await page.getByRole('dialog',{name:'Navigation',exact:true}).getByRole('link',{name:'Overview',exact:true}).click();
  await expect(page).toHaveURL('/dashboard');
  await expect(page.getByRole('heading',{name:/Payroll overview/})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:'/tmp/engrave-dashboard-mobile.png',fullPage:true,animations:'disabled'});
  await page.getByRole('button',{name:'Open navigation',exact:true}).click();
  await page.screenshot({path:'/tmp/engrave-navigation-mobile.png',animations:'disabled'});
  await page.getByRole('button',{name:'Close navigation',exact:true}).click();
  for (const route of workspaceRoutes) {
    await page.goto(route);
    await expect(page.getByRole('button',{name:'Open navigation',exact:true})).toBeVisible();
    const width=await page.evaluate(()=>document.documentElement.scrollWidth);
    if (width>390) {
      console.log(route,await page.evaluate(()=>Array.from(document.querySelectorAll('main *')).filter(el=>el.getBoundingClientRect().right>window.innerWidth).slice(0,8).map(el=>({tag:el.tagName,class:el.className,right:el.getBoundingClientRect().right}))));
      await page.screenshot({path:'/tmp/engrave-mobile-overflow.png',fullPage:true,animations:'disabled'});
    }
    expect(width,`${route} must fit a phone viewport`).toBeLessThanOrEqual(390);
  }
  await page.getByRole('button',{name:'Account menu',exact:true}).click();
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeEnabled();
  await page.screenshot({path:'/tmp/engrave-login-mobile.png',animations:'disabled'});
  expect(errors).toEqual([]);
});


test('platform admin creates workspaces and seeded workspace roles stay restricted', async ({page}) => {
  process.env.DATABASE_URL=process.env.TEST_DATABASE_URL;
  Object.assign(process.env,{NODE_ENV:'test'});
  const db=new PrismaClient({datasources:{db:{url:process.env.TEST_DATABASE_URL}}});
  try { await seedDemo(db);seedCreated=true; } finally { await db.$disconnect(); }
  async function login(account: {email: string; password: string}) {
    await page.goto('/');
    await expect(page.getByRole('link',{name:'Create your workspace',exact:true})).toHaveCount(0);
    await page.locator('#email').fill(account.email);await page.locator('#password').fill(account.password);
    await page.getByRole('button',{name:'Sign in',exact:true}).click();
  }
  async function logout() { await page.getByRole('button',{name:'Account menu',exact:true}).click();await page.getByRole('button',{name:'Sign out',exact:true}).click();await expect(page).toHaveURL('/'); }
  await page.goto('/register');await expect(page).toHaveURL('/');
  await login(DEMO_ACCOUNTS[0]);await expect(page).toHaveURL('/admin/workspaces');
  await expect(page.getByRole('heading',{name:'Workspaces.',exact:true})).toBeVisible();
  await expect(page.getByText('Engrave Demo Workspace',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Create workspace',exact:true}).click();
  const workspaceName=`Browser managed workspace ${randomUUID().slice(0,8)}`;
  const ownerEmail=`managed-${randomUUID()}@example.test`;
  await page.locator('[name=organizationName]').fill(workspaceName);await page.locator('[name=firstName]').fill('Managed');await page.locator('[name=lastName]').fill('Admin');await page.locator('[name=email]').fill(ownerEmail);await page.locator('[name=password]').fill('ManagedAdminPassword123!');
  const created=page.waitForResponse(response=>response.url().includes('/api/admin/workspaces')&&response.request().method()==='POST');
  await page.getByRole('button',{name:'Create workspace and administrator',exact:true}).click();
  adminCreatedWorkspaceId=(await (await created).json()).workspace.id;
  await expect(page.getByText(workspaceName,{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('payrollUser')||'{}').role)).toBe('PLATFORM_ADMIN');
  const renamedWorkspace=`${workspaceName} updated`;
  await page.getByRole('button',{name:`Edit workspace ${workspaceName}`,exact:true}).click();
  const management=page.getByRole('dialog',{name:'Edit workspace',exact:true});
  await management.getByRole('textbox',{name:'Workspace name',exact:true}).fill(renamedWorkspace);
  await management.getByRole('button',{name:'Save workspace',exact:true}).click();
  await expect(page.getByText(renamedWorkspace,{exact:true})).toBeVisible();
  await page.getByRole('button',{name:`Remove workspace ${renamedWorkspace}`,exact:true}).click();
  const removal=page.getByRole('dialog',{name:'Remove workspace',exact:true});
  await removal.getByRole('button',{name:'Deactivate workspace',exact:true}).click();
  await removal.locator('[name=confirmationName]').fill(renamedWorkspace);
  await removal.getByRole('button',{name:'Permanently delete workspace',exact:true}).click();
  await expect(page.getByText(renamedWorkspace,{exact:true})).toHaveCount(0);
  await logout();
  await login(DEMO_ACCOUNTS[1]);await expect(page).toHaveURL('/dashboard');
  await expect(page.getByRole('button',{name:'Add company',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Company members',exact:true}).first()).toBeVisible();
  await page.goto('/admin/workspaces');await expect(page).toHaveURL('/dashboard');
  await logout();
  await login(DEMO_ACCOUNTS[2]);await expect(page).toHaveURL('/dashboard');
  await expect(page.getByRole('button',{name:'Add company',exact:true})).toHaveCount(0);
  await expect(page.getByRole('link',{name:'Company members',exact:true})).toHaveCount(0);
  await expect(page.getByRole('combobox',{name:'Active company',exact:true})).toHaveValue(demoId('lavender'));
  await page.goto('/admin/workspaces');await expect(page).toHaveURL('/dashboard');
  await logout();
});

test('employee portal, PDF downloads and admin controlled staff history', async ({page}) => {
  test.setTimeout(90000);
  const errors: string[]=[];page.on('pageerror',error=>errors.push(error.message));
  process.env.DATABASE_URL=process.env.TEST_DATABASE_URL;Object.assign(process.env,{NODE_ENV:'test'});
  const db=new PrismaClient({datasources:{db:{url:process.env.TEST_DATABASE_URL}}});
  const newEmail=`employee-browser-${randomUUID()}@example.test`;
  try {
    await seedDemo(db);seedCreated=true;
    await db.payRun.create({data:{name:'Browser past payslips fixture',companyId:demoId('lavender'),createdBy:demoId(DEMO_ACCOUNTS[1].email),payPeriodStart:new Date('2025-11-01'),payPeriodEnd:new Date('2025-11-14'),payDate:new Date('2025-11-15'),frequency:'BI_WEEKLY',status:'PAID',totalGross:4000,totalDeductions:800,totalNet:3200,lines:{create:[{employeeId:demoId('DEMO-001'),regularHours:80,grossPay:2000,totalDeductions:400,netPay:1600},{employeeId:demoId('DEMO-002'),regularHours:80,grossPay:2000,totalDeductions:400,netPay:1600}]}}});
  } finally {await db.$disconnect();}
  async function login(account: {email:string;password:string}) {
    await page.goto('/');await page.locator('#email').fill(account.email);await page.locator('#password').fill(account.password);await page.getByRole('button',{name:'Sign in',exact:true}).click();
  }
  async function logout() {await page.getByRole('button',{name:'Account menu',exact:true}).click();await page.getByRole('button',{name:'Sign out',exact:true}).click();await expect(page).toHaveURL('/');}
  await page.setViewportSize({width:1440,height:1000});
  await login(DEMO_ACCOUNTS[3]);await expect(page).toHaveURL('/employee/payslips');
  await expect(page.getByRole('heading',{name:'My payslips.'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Employees',exact:true})).toHaveCount(0);
  await expect(page.getByRole('cell',{name:'$1,600.00',exact:true})).toHaveCount(1);
  await expect(page.getByRole('note')).toContainText('Sample payslip available for download testing');
  const sampleDownloading=page.waitForEvent('download');await page.getByRole('button',{name:'Download payslip for Ava Chen on 2026-11-15',exact:true}).click();
  const sampleDownload=await sampleDownloading;expect(sampleDownload.suggestedFilename()).toMatch(/^sample-payslip-2026-11-15-.*\.pdf$/);await sampleDownload.saveAs('/tmp/engrave-sample-employee-download.pdf');
  await page.getByRole('combobox',{name:'Pay year',exact:true}).selectOption('2025');
  await page.getByRole('button',{name:/View payslip for Ava Chen/}).click();
  await expect(page.getByRole('dialog').getByRole('heading',{name:'Ava Chen',exact:true})).toBeVisible();
  const downloading=page.waitForEvent('download');await page.getByRole('button',{name:'Download PDF',exact:true}).click();
  const download=await downloading;expect(download.suggestedFilename()).toMatch(/^payslip-2025-11-15-.*\.pdf$/);await download.saveAs('/tmp/engrave-employee-download.pdf');
  await page.getByRole('button',{name:'View PDF',exact:true}).click();await expect(page.getByRole('dialog',{name:'Payslip PDF preview'})).toBeVisible();await expect(page.locator('iframe[title="Payslip PDF"]')).toHaveAttribute('src',/^blob:/);
  await page.getByRole('button',{name:'Close PDF preview',exact:true}).click();
  await page.screenshot({path:'/tmp/engrave-employee-payslips-desktop.png',animations:'disabled'});
  await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({path:'/tmp/engrave-employee-payslips-mobile.png',animations:'disabled'});
  await page.goto('/dashboard');await expect(page).toHaveURL('/employee/payslips');
  await logout();
  await page.setViewportSize({width:1440,height:1000});
  await login(DEMO_ACCOUNTS[2]);await expect(page).toHaveURL('/dashboard');await page.goto('/dashboard/pay-stubs');await expect(page.getByRole('heading',{name:'Payslip access is unavailable',exact:true})).toBeVisible();await logout();
  await login(DEMO_ACCOUNTS[1]);await expect(page).toHaveURL('/dashboard');
  await page.goto(`/settings/companies/${demoId('lavender')}/members`);
  const permission=page.getByRole('checkbox',{name:`Payslip access for ${DEMO_ACCOUNTS[2].email}`,exact:true});await permission.check();await expect(page.getByRole('status')).toContainText('Payslip access granted.');
  const noahRow=page.getByRole('row').filter({has:page.getByText('Noah Williams',{exact:true})});await noahRow.getByRole('button',{name:'Set up login',exact:true}).click();
  await page.locator('[name=email]').fill(newEmail);await page.locator('[name=temporaryPassword]').fill('EmployeeBrowser123!');await page.locator('[name=confirmation]').fill('EmployeeBrowser123!');
  await page.locator('form').getByRole('button',{name:'Create employee login',exact:true}).click();await expect(page.getByRole('status')).toContainText('Employee login created.');
  await page.screenshot({path:'/tmp/engrave-member-payslip-permissions.png',animations:'disabled'});
  await logout();
  await login(DEMO_ACCOUNTS[2]);await expect(page).toHaveURL('/dashboard');await page.goto('/dashboard/pay-stubs');
  await expect(page.getByRole('cell',{name:/^Ava Chen/})).toHaveCount(2);await expect(page.getByRole('cell',{name:/^Noah Williams/})).toBeVisible();
  const staffDownloading=page.waitForEvent('download');await page.getByRole('button',{name:/Download payslip for Noah Williams/}).click();expect((await staffDownloading).suggestedFilename()).toMatch(/\.pdf$/);await logout();
  await login({email:newEmail,password:'EmployeeBrowser123!'});await expect(page).toHaveURL('/change-password');
  await page.locator('[name=currentPassword]').fill('EmployeeBrowser123!');await page.locator('[name=newPassword]').fill('EmployeeBrowserChanged123!');await page.locator('[name=confirmPassword]').fill('EmployeeBrowserChanged123!');await page.getByRole('button',{name:'Change password',exact:true}).click();
  await expect(page).toHaveURL('/employee/payslips');await page.getByRole('button',{name:/View payslip for Noah Williams/}).click();await expect(page.getByRole('dialog').getByRole('heading',{name:'Noah Williams',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:/View payslip for Ava Chen/})).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('workspace admins manage staff accounts and workspace users manage employee profiles',async({page,request})=>{
  test.setTimeout(90000);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  const db=new PrismaClient({datasources:{db:{url:process.env.TEST_DATABASE_URL}}});
  // Permission fixtures use signed test sessions so this workflow does not consume login throttles.
  async function enter(account:{email:string}){
    const user=await db.user.findUniqueOrThrow({where:{email:account.email}});
    const {JwtService}=createRequire(__filename)('../../backend/node_modules/@nestjs/jwt');
    const token=new JwtService({secret:'browser-test-secret-not-for-production-12345678'}).sign({sub:user.id,ver:user.tokenVersion},{expiresIn:'1h'});
    await page.goto('/');await page.evaluate(({token,user})=>{localStorage.setItem('accessToken',token);localStorage.setItem('payrollUser',JSON.stringify(user));},{token,user:{id:user.id,email:user.email,firstName:user.firstName,lastName:user.lastName,role:user.role}});await page.goto('/dashboard');return token;
  }
  try{
    process.env.DATABASE_URL=process.env.TEST_DATABASE_URL;Object.assign(process.env,{NODE_ENV:'test'});await seedDemo(db);seedCreated=true;
    await page.setViewportSize({width:1440,height:1000});
    await enter(DEMO_ACCOUNTS[1]);
    await page.goto(`/settings/companies/${demoId('lavender')}/members`);
    let staffRow=page.getByRole('row').filter({has:page.getByText(DEMO_ACCOUNTS[2].email,{exact:true})});
    await staffRow.getByRole('button',{name:'Edit user',exact:true}).click();
    const editor=page.getByRole('dialog',{name:'Edit workspace user',exact:true});
    await editor.getByRole('textbox',{name:'First name',exact:true}).fill('Managed Alex');await editor.getByRole('button',{name:'Save user',exact:true}).click();
    await expect(staffRow.getByText('Managed Alex Morgan',{exact:true})).toBeVisible();
    const clerkToken=await enter(DEMO_ACCOUNTS[2]);
    await expect(page.getByRole('link',{name:'Company members',exact:true})).toHaveCount(0);
    await page.goto('/dashboard/employees');
    let employeeRow=page.getByRole('row').filter({has:page.getByText('DEMO-003',{exact:true})});
    await employeeRow.getByRole('button',{name:'Edit employee',exact:true}).click();
    const employeeEditor=page.getByRole('dialog',{name:'Edit employee',exact:true});
    await employeeEditor.getByRole('textbox',{name:'Last name',exact:true}).fill('Managed');await employeeEditor.getByRole('button',{name:'Save employee',exact:true}).click();
    await expect(employeeRow.getByText('Mia Managed',{exact:true})).toBeVisible();
    await employeeRow.getByRole('button',{name:'Deactivate',exact:true}).click();
    await page.getByLabel('Termination date',{exact:true}).fill('2026-12-11');
    await page.getByRole('combobox',{name:'Why is the employee leaving?',exact:true}).selectOption('A00');
    await page.getByRole('button',{name:'Confirm deactivation',exact:true}).click();
    await expect(employeeRow).toHaveCount(0);
    await page.getByRole('combobox',{name:'Employee status filter',exact:true}).selectOption('INACTIVE');
    employeeRow=page.getByRole('row').filter({has:page.getByText('DEMO-003',{exact:true})});await expect(employeeRow.getByText('Inactive',{exact:true})).toBeVisible();
    page.once('dialog',dialog=>dialog.accept());await employeeRow.getByRole('button',{name:'Reactivate',exact:true}).click();
    await expect(employeeRow).toHaveCount(0);await page.getByRole('combobox',{name:'Employee status filter',exact:true}).selectOption('ACTIVE');
    await expect(employeeRow.getByText('Active',{exact:true})).toBeVisible();
    await enter(DEMO_ACCOUNTS[1]);await page.goto(`/settings/companies/${demoId('lavender')}/members`);
    staffRow=page.getByRole('row').filter({has:page.getByText(DEMO_ACCOUNTS[2].email,{exact:true})});
    await staffRow.getByRole('button',{name:'Deactivate user',exact:true}).click();await expect(staffRow.getByText('Inactive',{exact:true})).toBeVisible();
    expect((await request.get('/api/auth/me',{headers:{Authorization:`Bearer ${clerkToken}`}})).status()).toBe(401);
    await staffRow.getByRole('button',{name:'Activate user',exact:true}).click();await expect(staffRow.getByText('Inactive',{exact:true})).toHaveCount(0);
    expect((await request.get('/api/auth/me',{headers:{Authorization:`Bearer ${clerkToken}`}})).status()).toBe(401);
    await page.screenshot({path:'/tmp/engrave-user-management.png',animations:'disabled'});expect(errors).toEqual([]);
  }finally{await db.$disconnect();}
});

test('deactivated workspace blocks login and explains why existing members were signed out',async({page,request})=>{
  test.setTimeout(60000);
  process.env.DATABASE_URL=process.env.TEST_DATABASE_URL;Object.assign(process.env,{NODE_ENV:'test'});
  const db=new PrismaClient({datasources:{db:{url:process.env.TEST_DATABASE_URL}}});
  const {JwtService}=createRequire(__filename)('../../backend/node_modules/@nestjs/jwt');
  const jwt=new JwtService({secret:'browser-test-secret-not-for-production-12345678'});
  let platformToken='';
  const message='Your workspace has been deactivated. Please contact the platform administrator.';
  try{
    await seedDemo(db);seedCreated=true;
    const platform=await db.user.findUniqueOrThrow({where:{email:DEMO_ACCOUNTS[0].email}});
    const user=await db.user.findUniqueOrThrow({where:{email:DEMO_ACCOUNTS[2].email}});
    platformToken=jwt.sign({sub:platform.id,ver:platform.tokenVersion},{expiresIn:'1h'});
    const token=jwt.sign({sub:user.id,ver:user.tokenVersion},{expiresIn:'1h'});
    await page.goto('/');await page.evaluate(({token,user})=>{localStorage.setItem('accessToken',token);localStorage.setItem('payrollUser',JSON.stringify(user));},{token,user:{id:user.id,firstName:user.firstName,lastName:user.lastName,email:user.email,role:user.role}});
    await page.goto('/dashboard');await expect(page.getByRole('heading',{name:/Payroll overview/})).toBeVisible();
    const deactivated=await request.patch(`/api/admin/workspaces/${demoId('workspace-organization')}`,{headers:{Authorization:`Bearer ${platformToken}`},data:{isActive:false}});expect(deactivated.status()).toBe(200);
    await page.reload();await expect(page).toHaveURL('/');await expect(page.getByRole('alert').filter({hasText:message})).toHaveText(message);
    expect(await page.evaluate(()=>localStorage.getItem('accessToken'))).toBeNull();
    await page.locator('#email').fill(DEMO_ACCOUNTS[2].email);await page.locator('#password').fill(DEMO_ACCOUNTS[2].password);
    const failedLogin=page.waitForResponse(r=>r.url().endsWith('/api/auth/login')&&r.request().method()==='POST');await page.getByRole('button',{name:'Sign in',exact:true}).click();expect((await failedLogin).status()).toBe(403);
    await expect(page.getByRole('alert').filter({hasText:message})).toHaveText(message);await expect(page).toHaveURL('/');
    await page.screenshot({path:'/tmp/engrave-workspace-deactivated-login.png',animations:'disabled'});
    const restored=await request.patch(`/api/admin/workspaces/${demoId('workspace-organization')}`,{headers:{Authorization:`Bearer ${platformToken}`},data:{isActive:true}});expect(restored.status()).toBe(200);
    const previousSession=await request.get('/api/auth/me',{headers:{Authorization:`Bearer ${token}`}});expect(previousSession.status()).toBe(401);expect((await previousSession.json()).code).toBe('SESSION_REVOKED');
  }finally{
    if(platformToken)await request.patch(`/api/admin/workspaces/${demoId('workspace-organization')}`,{headers:{Authorization:`Bearer ${platformToken}`},data:{isActive:true}});
    await db.$disconnect();
  }
});

test('all account roles edit personal details, email and password from My profile',async({page,request})=>{
  test.setTimeout(120000);page.setDefaultTimeout(15000);
  const db=new PrismaClient({datasources:{db:{url:process.env.TEST_DATABASE_URL}}});const {JwtService}=createRequire(__filename)('../../backend/node_modules/@nestjs/jwt');const jwt=new JwtService({secret:'browser-test-secret-not-for-production-12345678'});
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const marker=randomUUID();const originalPassword='OriginalProfile!2026';const updatedPassword='ChangedProfile!2026';
  try{
    const org=await db.organization.create({data:{name:'Profile browser fixture',slug:`profile-browser-${marker}`}});profileOrganizationId=org.id;
    const passwordHash=await hash(originalPassword,12);const users=[];
    for(const [i,role] of (['PLATFORM_ADMIN','ADMIN','EMPLOYEE','EMPLOYEE_SELF_SERVICE'] as const).entries())users.push(await db.user.create({data:{organizationId:org.id,email:`profile-${i}-${marker}@example.test`,passwordHash,firstName:`Profile ${i}`,lastName:'User',role}}));
    const company=await db.company.create({data:{organizationId:org.id,name:'Profile fixture company',province:'BC'}});
    await db.employee.create({data:{companyId:company.id,userId:users[3].id,firstName:'Profile 3',lastName:'User',sin:'046454286',employeeNumber:'PROFILE-001',province:'BC',hireDate:new Date('2024-01-01'),payType:'HOURLY',payFrequency:'BI_WEEKLY',hourlyRate:25}});
    for(const [i,user] of users.entries()){
      await page.setViewportSize({width:1440,height:1000});
      const originalToken=jwt.sign({sub:user.id,ver:user.tokenVersion},{expiresIn:'1h'});
      await page.goto('/');await page.evaluate(({token,user})=>{localStorage.setItem('accessToken',token);localStorage.setItem('payrollUser',JSON.stringify(user));},{token:originalToken,user:{id:user.id,email:user.email,firstName:user.firstName,lastName:user.lastName,role:user.role}});
      await page.goto('/profile');await expect(page).toHaveURL('/profile');await expect(page.getByRole('heading',{name:'My profile.',exact:true})).toBeVisible();
      await page.getByRole('button',{name:'Account menu',exact:true}).click();await expect(page.getByRole('link',{name:'My profile',exact:true})).toBeVisible();await page.getByRole('button',{name:'Account menu',exact:true}).click();
      const personal=page.getByRole('form',{name:'Personal details',exact:true});
      await personal.getByRole('textbox',{name:'First name',exact:true}).fill(`Updated ${i}`);await personal.getByRole('textbox',{name:'Last name',exact:true}).fill('Account');
      await personal.getByLabel(/Date of birth/).fill('1990-06-15');await personal.getByLabel(/Contact number/).fill('+92 300 1234567');
      const newEmail=`updated-profile-${i}-${marker}@example.test`;await personal.getByRole('textbox',{name:'Email address',exact:true}).fill(newEmail);
      await personal.getByLabel('Current password to change email',{exact:true}).fill(originalPassword);await personal.getByRole('button',{name:'Save profile',exact:true}).click();
      await expect(page.getByRole('region',{name:'Personal details',exact:true}).getByRole('status')).toContainText('Profile saved.');
      await expect(page.getByRole('button',{name:'Account menu',exact:true})).toContainText(`Updated ${i} Account`);
      expect((await request.get('/api/auth/profile',{headers:{Authorization:`Bearer ${originalToken}`}})).status()).toBe(401);
      await page.reload();await expect(personal.getByRole('textbox',{name:'Email address',exact:true})).toHaveValue(newEmail);await expect(personal.getByLabel(/Date of birth/)).toHaveValue('1990-06-15');await expect(personal.getByLabel(/Contact number/)).toHaveValue('+92 300 1234567');
      const beforePassword=await page.evaluate(()=>localStorage.getItem('accessToken'));
      const passwordForm=page.getByRole('form',{name:'Change password',exact:true});await passwordForm.getByLabel('Current password',{exact:true}).fill(originalPassword);await passwordForm.getByLabel('New password',{exact:true}).fill(updatedPassword);await passwordForm.getByLabel('Confirm new password',{exact:true}).fill(updatedPassword);await passwordForm.getByRole('button',{name:'Update password',exact:true}).click();
      await expect(page.getByRole('region',{name:'Change password',exact:true}).getByRole('status')).toContainText('Password changed.');await expect(passwordForm.getByLabel('Current password',{exact:true})).toHaveValue('');
      expect((await request.get('/api/auth/profile',{headers:{Authorization:`Bearer ${beforePassword}`}})).status()).toBe(401);
      const current=await page.evaluate(()=>localStorage.getItem('accessToken'));expect((await request.get('/api/auth/profile',{headers:{Authorization:`Bearer ${current}`}})).status()).toBe(200);
      if(i===0)await page.screenshot({path:'/tmp/engrave-profile-desktop.png',fullPage:true,animations:'disabled'});
      if(i===3){await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);await page.screenshot({path:'/tmp/engrave-profile-mobile.png',fullPage:true,animations:'disabled'});}
    }
    const employee=await db.employee.findFirstOrThrow({where:{userId:users[3].id}});expect(employee.firstName).toBe('Updated 3');expect(employee.dateOfBirth?.toISOString().slice(0,10)).toBe('1990-06-15');expect(Number(employee.hourlyRate)).toBe(25);expect(errors).toEqual([]);
  }finally{await db.$disconnect();}
});
