const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const bcrypt = require('bcrypt');
const { seedDemo, DEMO_ACCOUNTS, demoId } = require('../prisma/seed-demo.cjs');
if (!process.env.TEST_DATABASE_URL || !new URL(process.env.TEST_DATABASE_URL).pathname.startsWith('/payroll_test')) throw new Error('Set TEST_DATABASE_URL to a disposable PostgreSQL database named payroll_test...');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_SECRET = 'isolated-integration-secret-not-for-production-123456';
process.env.NODE_ENV = 'test';
require('reflect-metadata');
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/app.module');
const { configureApp } = require('../dist/setup');
const { PrismaService } = require('../dist/prisma.service');
let platformToken, platformOrgId;
let demoOrganizationIds = [];
let app, db, base, token, otherToken, orgId, otherOrgId, company, secondCompany, employee, run, memberToken, memberId;
const marker = randomUUID();
async function request(path, method = 'GET', body, auth = token, expected = 200) {
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => null);
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(data)}`);
  return data;
}
before(async () => {
  app = await NestFactory.create(AppModule, { logger: false }); configureApp(app); await app.listen(0, '127.0.0.1'); base = (await app.getUrl()) + '/api'; db = app.get(PrismaService);
  const platform = await db.organization.create({data:{name:'Test platform administration',slug:`platform-${marker}`,users:{create:{email:`platform-${marker}@example.test`,firstName:'Platform',lastName:'Tester',passwordHash:await bcrypt.hash('PlatformPassword123!',12),role:'PLATFORM_ADMIN'}}},include:{users:true}});
  platformOrgId=platform.id;
  platformToken=(await request('/auth/login','POST',{email:platform.users[0].email,password:'PlatformPassword123!'},null)).accessToken;
  const rules = { name:'Synthetic integration fixture', version:marker, effectiveFrom:new Date('2026-01-01'), effectiveTo:new Date('2026-12-31'), province:'BC', cppRate:.0595, cppExemption:3500, cppMaximumPensionable:70000, cppMaximumEmployee:3956.75, cpp2Rate:.04, cpp2MaximumPensionable:80000, cpp2MaximumEmployee:400, eiRate:.0164, eiMaximumInsurable:67000, eiMaximumEmployee:1100, federalBasicAmount:16000, provincialBasicAmount:12000, federalTaxBrackets:[{limit:50000,rate:.14},{limit:null,rate:.20}], provincialTaxBrackets:[{limit:null,rate:.05}], source:'TEST ONLY' };
  await db.payrollRuleSet.create({ data:rules });
});
after(async () => {
  if (db) {
    const ids = [orgId, otherOrgId, platformOrgId, ...demoOrganizationIds].filter(Boolean);
    await db.remittance.deleteMany({ where:{ company:{ organizationId:{ in:ids } } } });
    await db.organization.deleteMany({ where:{ id:{ in:ids } } });
    await db.payrollRuleSet.deleteMany({ where:{ version:marker } });
  }
  if (app) await app.close();
});
test('complete payroll lifecycle and tenant isolation', async t => {
  await t.test('workspace creation requires a platform admin, normalizes email, and rolls back duplicates', async () => {
    await request('/health','GET',undefined,null);
    await request('/companies','GET',undefined,null,401);
    await request('/auth/register','POST',{email:'bad'},null,401);
    await request('/admin/workspaces','POST',{},null,401);
    await request('/admin/workspaces','POST',{email:'bad'},platformToken,400);
    const user = { email:`owner-${marker}@example.test`, password:'Password123!', firstName:'Owner', lastName:'Test', organizationName:'Integration test' };
    const created=await request('/admin/workspaces','POST',user,platformToken,201);orgId=created.workspace.id;
    assert.equal(created.admin.role,'ADMIN');assert.equal(created.admin.mustChangePassword,true);assert.equal(created.accessToken,undefined);
    const firstLogin=await request('/auth/login','POST',{email:user.email,password:user.password},null);
    await request('/companies','GET',undefined,firstLogin.accessToken,403);
    token=(await request('/auth/change-password','POST',{currentPassword:user.password,newPassword:'Password456!'},firstLogin.accessToken,201)).accessToken;
    const count=await db.organization.count();await request('/admin/workspaces','POST',user,platformToken,409);assert.equal(await db.organization.count(),count);
    await request('/auth/login','POST',{email:user.email.toUpperCase(),password:'Password456!'},null);
    await request('/admin/workspaces','POST',{...user,email:`escalation-${marker}@example.test`,role:'PLATFORM_ADMIN'},platformToken,400);
    await request('/auth/register','POST',{...user,email:`forbidden-${marker}@example.test`},token,403);
    await request('/admin/workspaces','POST',{...user,email:`forbidden-${marker}@example.test`},token,403);
    await request('/admin/workspaces','GET',undefined,token,403);
    const other=await request('/auth/register','POST',{...user,email:`other-${marker}@example.test`},platformToken,201);otherOrgId=other.workspace.id;
    const otherLogin=await request('/auth/login','POST',{email:other.admin.email,password:user.password},null);
    otherToken=(await request('/auth/change-password','POST',{currentPassword:user.password,newPassword:'Password789!'},otherLogin.accessToken,201)).accessToken;
    const list=await request('/admin/workspaces','GET',undefined,platformToken);assert(list.some(workspace=>workspace.id===orgId));assert(!list.some(workspace=>workspace.id===platformOrgId));
  });
  await t.test('company ownership creation is atomic and access is restricted', async () => {
    company=await request('/companies','POST',{name:'Test company',province:'BC'},token,201);
    secondCompany=await request('/companies','POST',{name:'Second company',province:'BC'},token,201);
    assert.equal(await db.companyMembership.count({where:{companyId:company.id,isOwner:true}}),1);
    await request(`/companies/${company.id}`,'GET',undefined,otherToken,403);
    await request(`/companies/${company.id}`,'PATCH',{organizationId:otherOrgId},token,400);
  });
  await t.test('empty active periods return JSON and concurrent saves preserve one active period', async () => {
    const empty=await fetch(base+`/company-pay-periods/active?companyId=${company.id}`,{headers:{Authorization:`Bearer ${token}`}});assert.equal(await empty.text(),'null');
    const body={companyId:company.id,startDate:'2026-01-01',endDate:'2026-01-14',payDate:'2026-01-15',frequency:'BI_WEEKLY'};
    await Promise.all([request('/company-pay-periods','POST',body,token,201),request('/company-pay-periods','POST',body,token,201)]);
    assert.equal(await db.companyPayPeriod.count({where:{companyId:company.id,isActive:true}}),1);
    const active=await request(`/company-pay-periods/active?companyId=${company.id}`);assert.equal(active.startDate.slice(0,10),body.startDate);
  });
  await t.test('employees, daily shifts, period totals and invalid inputs', async () => {
    const body={companyId:company.id,sin:'046454286',firstName:'Payroll',lastName:'Employee',province:'BC',hireDate:'2026-01-01',payType:'HOURLY',payFrequency:'BI_WEEKLY',hourlyRate:25};
    await request('/employees','POST',{...body,hourlyRate:-1},token,400);
    employee=await request('/employees','POST',body,token,201);
    await request(`/employees/${employee.id}`,'PATCH',{firstName:null},token,400);
    await request('/employees','POST',{...body,sin:'123456789'},token,400);
    await request(`/employees/${employee.id}`,'GET',undefined,otherToken,403);
    const shift={employeeId:employee.id,workDate:'2026-01-02',regularHours:8,overtimeHours:1};
    await request('/time-entries','POST',{...shift,regularHours:24,overtimeHours:1},token,400);
    await request('/time-entries','POST',shift,token,201); await request('/time-entries','POST',shift,token,409);
    await request('/pay-period-hours','POST',{employeeId:employee.id,payPeriodStart:'2026-01-01',payPeriodEnd:'2026-01-14',regularHours:80},token,201);
    const totals=await request(`/pay-period-hours?companyId=${company.id}`);assert.equal(totals.length,1);assert.equal(Number(totals[0].regularHours),80);
    await request('/pay-period-hours','POST',{employeeId:employee.id,payPeriodStart:'2026-02-30',payPeriodEnd:'2026-03-14',regularHours:80},token,400);
  });
  await t.test('missing rules roll back payroll creation, company filter isolates runs', async () => {
    const body={companyId:company.id,name:'Test pay run',payPeriodStart:'2026-01-01',payPeriodEnd:'2026-01-14',payDate:'2026-01-15',frequency:'BI_WEEKLY',employeeIds:[employee.id]};
    const count=await db.payRun.count(); await request('/pay-runs','POST',{...body,payDate:'2030-01-15'},token,400);assert.equal(await db.payRun.count(),count);
    await request('/pay-runs','POST',{...body,employeeIds:[]},token,400);
    run=await request('/pay-runs','POST',body,token,201); assert.equal(Number(run.totalGross),2000);
    await request('/pay-runs','POST',body,token,400);
    const runs=await request(`/pay-runs?companyId=${secondCompany.id}`);assert.equal(runs.length,0);
    await request(`/pay-runs/${run.id}`,'GET',undefined,otherToken,403);
  });
  await t.test('temporary password, company membership scoping, role restrictions and revocation', async () => {
    const member=await request(`/companies/${company.id}/members`,'POST',{firstName:'Clerk',lastName:'Test',email:`clerk-${marker}@example.test`,role:'PAYROLL_CLERK',temporaryPassword:'Temporary123!'},token,201);memberId=member.id;
    const session=await request('/auth/login','POST',{email:member.email,password:'Temporary123!'},null);memberToken=session.accessToken;
    await request(`/employees?companyId=${company.id}`,'GET',undefined,memberToken,403);
    const changed=await request('/auth/change-password','POST',{currentPassword:'Temporary123!',newPassword:'NewPassword123!'},memberToken,201);
    await request('/auth/me','GET',undefined,memberToken,401); memberToken=changed.accessToken;
    await request(`/employees?companyId=${company.id}`,'GET',undefined,memberToken);
    await request(`/employees?companyId=${secondCompany.id}`,'GET',undefined,memberToken,403);
    await request(`/pay-runs?companyId=${secondCompany.id}`,'GET',undefined,memberToken,403);
    await request(`/time-entries?companyId=${secondCompany.id}`,'GET',undefined,memberToken,403);
    await request(`/pay-period-hours?companyId=${secondCompany.id}`,'GET',undefined,memberToken,403);
    await request(`/company-pay-periods/active?companyId=${secondCompany.id}`,'GET',undefined,memberToken,403);
    await request(`/t4/company/${secondCompany.id}/2026`,'GET',undefined,memberToken,403);
    await request(`/roe/company/${secondCompany.id}`,'GET',undefined,memberToken,403);
    await request(`/remittances/company/${secondCompany.id}`,'GET',undefined,memberToken,403);
    const entries=await request('/time-entries','GET',undefined,memberToken);assert(entries.every(e=>e.employee.companyId===company.id));
    await request(`/pay-runs/${run.id}/finalize`,'POST',{},memberToken,403);
    await request('/admin/workspaces','GET',undefined,memberToken,403);
    await request('/auth/register','POST',{organizationName:'Forbidden'},memberToken,403);
    await request(`/companies/${company.id}`,'PATCH',{name:'No'},memberToken,403);
    await request(`/companies/${company.id}/members/${memberId}`,'PATCH',{isActive:false});
    await request(`/employees?companyId=${company.id}`,'GET',undefined,memberToken,403);
  });
  await t.test('calculation, stale input detection, immutable finalization, payment and PDF access', async () => {
    run=await request(`/pay-runs/${run.id}/calculate`,'POST',{},token,201);assert.equal(run.status,'CALCULATED');
    await request(`/employees/${employee.id}`,'PATCH',{hourlyRate:26});
    await request(`/pay-runs/${run.id}/finalize`,'POST',{},token,400);
    run=await request(`/pay-runs/${run.id}/calculate`,'POST',{},token,201);
    run=await request(`/pay-runs/${run.id}/finalize`,'POST',{},token,201);assert.equal(run.status,'FINALIZED');assert.equal(Number(run.lines[0].payslipSnapshot.hourlyRate),26);
    await request(`/pay-runs/${run.id}/calculate`,'POST',{},token,400);
    await request(`/pay-runs/${run.id}/mark-paid`,'POST',{paymentMethod:'INVALID'},token,400);
    run=await request(`/pay-runs/${run.id}/mark-paid`,'POST',{paymentMethod:'TEST',paymentDate:'2026-01-15'},token,201);assert.equal(run.status,'PAID');
    await request(`/pay-runs/${run.id}/calculate`,'POST',{},token,400);
    await request(`/pay-stubs/${run.lines[0].id}`,'GET',undefined,otherToken,403);
    const pdf=await fetch(base+`/pay-stubs/${run.lines[0].id}`,{headers:{Authorization:`Bearer ${token}`}});assert.equal(pdf.status,200);assert.equal(pdf.headers.get('cache-control'),'no-store');assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0,4).toString(),'%PDF');
    await request('/pay-stubs/download/test-paystub.pdf','GET',undefined,token,404);
  });
  await t.test('remittance idempotency and prevention of duplicate inclusion', async () => {
    const body={companyId:company.id,periodStart:'2026-01-01',periodEnd:'2026-01-31'};
    const remittance=await request('/remittances','POST',body,token,201);
    const again=await request('/remittances','POST',body,token,201);assert.equal(again.id,remittance.id);
    await request('/remittances','POST',{...body,periodEnd:'2026-02-28'},token,400);
    await request(`/remittances/${remittance.id}`,'GET',undefined,otherToken,403);
    await request(`/remittances/${remittance.id}/mark-paid`,'PATCH',{paymentMethod:'TEST'},token);
  });
  await t.test('T4 includes inactive employees and production finalization is gated', async () => {
    await request(`/employees/${employee.id}`,'PATCH',{isActive:false,terminationDate:'2026-01-14'});
    const slips=await request(`/t4/generate/${company.id}/2026`,'POST',{},token,201);assert.equal(slips.length,1);
    await request(`/t4/generate/${company.id}/2026junk`,'POST',{},token,400);
    const history = await db.employeeStatusHistory.findMany({where:{employeeId:employee.id}});assert.equal(history.length,1);
    process.env.NODE_ENV='production';await request(`/pay-runs/${run.id}/finalize`,'POST',{},token,400);process.env.NODE_ENV='test';
  });
  await t.test('inactive accounts and organizations cannot use existing tokens', async () => {
    const user = await db.user.findFirst({where:{organizationId:otherOrgId}});
    await db.user.update({where:{id:user.id},data:{isActive:false}});
    await request('/auth/me','GET',undefined,otherToken,401);
    await db.user.update({where:{id:user.id},data:{isActive:true}});
    await db.organization.update({where:{id:otherOrgId},data:{isActive:false}});
    await request('/auth/me','GET',undefined,otherToken,401);
    await db.organization.update({where:{id:otherOrgId},data:{isActive:true}});
  });
  await t.test('demo seed is repeatable and all four demo accounts have the intended access', async () => {
    const seeded=await seedDemo(db);demoOrganizationIds=[seeded.workspaceId,seeded.platformId];
    const before={users:await db.user.count(),employees:await db.employee.count(),runs:await db.payRun.count(),periods:await db.companyPayPeriod.count()};
    await seedDemo(db);
    assert.deepEqual({users:await db.user.count(),employees:await db.employee.count(),runs:await db.payRun.count(),periods:await db.companyPayPeriod.count()},before);
    let demoAdmin, demoEmployee;
    for(const account of DEMO_ACCOUNTS) {
      const session=await request('/auth/login','POST',{email:account.email,password:account.password},null);
      assert.equal(session.user.role,account.role);
      if(account.role==='PLATFORM_ADMIN') await request('/admin/workspaces','GET',undefined,session.accessToken);
      else if(account.role==='EMPLOYEE_SELF_SERVICE') {
        await request('/companies','GET',undefined,session.accessToken,403);
        const access=await request('/pay-stubs/access','GET',undefined,session.accessToken);assert.equal(access.mode,'employee');assert.equal(access.allowed,true);
        demoEmployee=session.accessToken;
        const slips=await request('/pay-stubs','GET',undefined,session.accessToken);assert.equal(slips.total,1);assert.equal(slips.items[0].isSample,true);assert.equal(slips.items[0].netPay,1900);
      } else {
        if(account.role==='ADMIN') demoAdmin=session.accessToken;
        await request('/admin/workspaces','GET',undefined,session.accessToken,403);
        await request('/auth/register','POST',{organizationName:'Not allowed'},session.accessToken,403);
        const companies=await request('/companies','GET',undefined,session.accessToken);assert.equal(companies.length,account.role==='ADMIN'?2:1);
      }
    }
    const sampleId=demoId('sample-payslip-line');
    const sampleRunId=demoId('sample-payslip-run');
    const sample=await request(`/pay-stubs/${sampleId}/details`,'GET',undefined,demoEmployee);
    assert.equal(sample.payRun.status,'SAMPLE');assert.equal(sample.isSample,true);
    assert.equal(sample.grossPay-sample.totalDeductions,sample.netPay);
    assert.equal(sample.cppEmployee+sample.cpp2Employee+sample.eiEmployee+sample.federalTax+sample.provincialTax,sample.totalDeductions);
    const samplePdf=await fetch(base+`/pay-stubs/${sampleId}/pdf`,{headers:{Authorization:`Bearer ${demoEmployee}`}});
    assert.equal(samplePdf.status,200);assert.match(samplePdf.headers.get('content-disposition'),/filename="sample-payslip-/);
    const sampleBuffer=Buffer.from(await samplePdf.arrayBuffer());assert.equal(sampleBuffer.subarray(0,4).toString(),'%PDF');assert.match(sampleBuffer.toString(),/SAMPLE Payslip - Download testing only/);
    require('node:fs').writeFileSync('/tmp/engrave-sample-payslip.pdf',sampleBuffer);
    await request(`/pay-runs/${sampleRunId}`,'GET',undefined,demoAdmin,404);
    await request(`/pay-runs/${sampleRunId}/calculate`,'POST',{},demoAdmin,400);
    await request(`/pay-runs/${sampleRunId}/finalize`,'POST',{},demoAdmin,400);
    await request(`/pay-runs/${sampleRunId}/mark-paid`,'POST',{paymentMethod:'TEST'},demoAdmin,400);
    assert(!(await request(`/pay-runs?companyId=${seeded.companyIds[0]}`,'GET',undefined,demoAdmin)).some(run=>run.id===sampleRunId));
    const sampleT4s=await request(`/t4/generate/${seeded.companyIds[0]}/2026`,'POST',{},demoAdmin,201);assert.equal(sampleT4s.length,0);
    // The fixture must not block real payroll for the same employee/period.
    const realDraft=await request('/pay-runs','POST',{companyId:seeded.companyIds[0],name:'Overlap fixture check',payPeriodStart:'2026-11-01',payPeriodEnd:'2026-11-14',payDate:'2026-11-15',frequency:'BI_WEEKLY',employeeIds:[demoId('DEMO-001')]},demoAdmin,201);
    await db.payRun.delete({where:{id:realDraft.id}});
    process.env.NODE_ENV='production';
    try {
      assert.equal((await request('/pay-stubs','GET',undefined,demoEmployee)).total,0);
      await request(`/pay-stubs/${sampleId}/pdf`,'GET',undefined,demoEmployee,404);
    } finally {process.env.NODE_ENV='test';}
    const sampleUser=await db.user.findUnique({where:{email:DEMO_ACCOUNTS[2].email}});
    const newHash=await bcrypt.hash('ChangedDemoPassword123!',12);
    await db.user.update({where:{id:sampleUser.id},data:{passwordHash:newHash}});
    await seedDemo(db);assert.equal((await db.user.findUnique({where:{id:sampleUser.id}})).passwordHash,newHash);
    assert.equal(await db.payRun.count({where:{companyId:{in:seeded.companyIds},status:{in:['FINALIZED','PAID']}}}),0);
  });
  await t.test('authentication attempts are rate limited', async () => {
    let limited = false;
    for(let i=0;i<11;i++) {
      const response=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'missing@example.test',password:'incorrect'})});
      if(response.status===429) limited=true; else assert.equal(response.status,401);
    }
    assert(limited);
  });

});
