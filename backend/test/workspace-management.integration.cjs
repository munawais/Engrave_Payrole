const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');const {randomUUID}=require('node:crypto');const bcrypt=require('bcrypt');
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.startsWith('/payroll_test'))throw new Error('Use a disposable payroll_test database');
process.env.DATABASE_URL=process.env.TEST_DATABASE_URL;process.env.JWT_SECRET='management-test-secret-not-for-production-12345';process.env.NODE_ENV='test';
require('reflect-metadata');const {NestFactory}=require('@nestjs/core');const {AppModule}=require('../dist/app.module');const {configureApp}=require('../dist/setup');const {PrismaService}=require('../dist/prisma.service');
let app,db,base,platform,workspace,company,otherCompany,employee,foreignEmployee,adminUser,clerkUser,member,admin,clerk,auditor,platformToken;
const marker=randomUUID();const password='ManagementPassword123!';const cleanup=[];
async function request(path,method='GET',body,auth=platformToken,expected=200){const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(auth?{Authorization:`Bearer ${auth}`}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});const data=await response.json().catch(()=>null);assert.equal(response.status,expected,`${method} ${path}: ${JSON.stringify(data)}`);return data;}
async function login(email){return(await request('/auth/login','POST',{email,password},null)).accessToken;}
before(async()=>{
 app=await NestFactory.create(AppModule,{logger:false});configureApp(app);await app.listen(0,'127.0.0.1');base=(await app.getUrl())+'/api';db=app.get(PrismaService);
 platform=await db.organization.create({data:{name:'Management platform',slug:`management-platform-${marker}`}});workspace=await db.organization.create({data:{name:'Management workspace',slug:`management-workspace-${marker}`}});cleanup.push(platform.id,workspace.id);
 const passwordHash=await bcrypt.hash(password,12);
 const createUser=(role,label,organizationId=workspace.id)=>db.user.create({data:{email:`${label}-${marker}@example.test`,firstName:label,lastName:'Tester',passwordHash,role,organizationId}});
 const owner=await createUser('PLATFORM_ADMIN','platform',platform.id);adminUser=await createUser('ADMIN','admin');clerkUser=await createUser('EMPLOYEE','clerk');const auditUser=await createUser('EMPLOYEE','auditor');
 platformToken=await login(owner.email);admin=await login(adminUser.email);clerk=await login(clerkUser.email);auditor=await login(auditUser.email);
 company=await db.company.create({data:{name:'Managed company',province:'BC',organizationId:workspace.id}});otherCompany=await db.company.create({data:{name:'Other assigned company',province:'BC',organizationId:workspace.id}});
 await db.companyMembership.create({data:{userId:adminUser.id,companyId:company.id,role:'OWNER',isOwner:true,canManageRoles:true}});member=await db.companyMembership.create({data:{userId:clerkUser.id,companyId:company.id,role:'PAYROLL_CLERK'}});await db.companyMembership.create({data:{userId:auditUser.id,companyId:company.id,role:'AUDITOR'}});
 const profile={sin:'046454286',firstName:'Managed',lastName:'Employee',province:'BC',hireDate:new Date('2026-01-01'),payType:'HOURLY',payFrequency:'BI_WEEKLY',hourlyRate:25,employeeNumber:'EMP-001'};
 employee=await db.employee.create({data:{...profile,companyId:company.id}});foreignEmployee=await db.employee.create({data:{...profile,companyId:otherCompany.id}});
});
after(async()=>{if(db)await db.organization.deleteMany({where:{id:{in:cleanup}}});if(app)await app.close();});
test('workspace management and staff/employee permissions',async t=>{
 await t.test('workspace edit and removal are platform-admin only and protect the platform organization',async()=>{
  for(const auth of [admin,clerk,auditor]){
   await request(`/admin/workspaces/${workspace.id}`,'GET',undefined,auth,403);await request(`/admin/workspaces/${workspace.id}`,'PATCH',{name:'Forbidden'},auth,403);await request(`/admin/workspaces/${workspace.id}`,'DELETE',{confirmationName:workspace.name},auth,403);
  }
  await request(`/admin/workspaces/${platform.id}`,'GET',undefined,platformToken,404);await request(`/admin/workspaces/${platform.id}`,'PATCH',{isActive:false},platformToken,404);await request(`/admin/workspaces/${platform.id}`,'DELETE',{confirmationName:platform.name},platformToken,404);
  const details=await request(`/admin/workspaces/${workspace.id}`);assert.equal(details._count.companies,2);assert(details.administrators.every(user=>user.passwordHash===undefined));
  for(const body of [{name:'  '},{name:null},{isActive:'false'},{plan:'enterprise'},{}])await request(`/admin/workspaces/${workspace.id}`,'PATCH',body,platformToken,400);
  const updated=await request(`/admin/workspaces/${workspace.id}`,'PATCH',{name:'Renamed management workspace'});assert.equal(updated.name,'Renamed management workspace');workspace.name=updated.name;
 });
 await t.test('admins edit and reactivate staff, and disabled accounts cannot authenticate',async()=>{
  await request(`/companies/${company.id}/members/${member.id}`,'PATCH',{firstName:'Escalation'},clerk,403);
  await request(`/companies/${company.id}/members/${member.id}`,'PATCH',{firstName:'Edited',lastName:'Staff'},admin);assert.equal((await db.user.findUnique({where:{id:clerkUser.id}})).firstName,'Edited');
  await request(`/companies/${company.id}/members/${member.id}`,'PATCH',{email:adminUser.email},admin,409);
  await request(`/companies/${company.id}/members/${member.id}`,'PATCH',{firstName:'   '},admin,400);
  const editedEmail=`edited-${marker}@example.test`;await request(`/companies/${company.id}/members/${member.id}`,'PATCH',{email:editedEmail.toUpperCase()},admin);clerkUser.email=editedEmail;
  await request('/auth/me','GET',undefined,clerk,401);clerk=await login(editedEmail);
  await request(`/companies/${company.id}/members/${member.id}`,'PATCH',{userIsActive:false,isActive:false},admin);await request('/auth/me','GET',undefined,clerk,401);await request('/auth/login','POST',{email:editedEmail,password},null,401);
  const members=await request(`/companies/${company.id}/members`,'GET',undefined,admin);assert(members.some(m=>m.id===member.id&&!m.isActive&&!m.userIsActive));assert(members.every(m=>m.passwordHash===undefined));
  await request(`/companies/${company.id}/members/${member.id}`,'PATCH',{userIsActive:true,isActive:true},admin);await request('/auth/me','GET',undefined,clerk,401);clerk=await login(editedEmail);
  const ownerMembership=await db.companyMembership.findFirst({where:{userId:adminUser.id}});await request(`/companies/${company.id}/members/${ownerMembership.id}`,'PATCH',{userIsActive:false},admin,403);
 });
 await t.test('workspace admins and clerks edit and change employee status only within their company',async()=>{
  await request(`/employees/${employee.id}`,'PATCH',{firstName:'Admin edit'},admin);
  await request(`/employees/${employee.id}`,'PATCH',{firstName:'Clerk edit',hourlyRate:28},clerk);
  await request(`/employees/${employee.id}`,'PATCH',{isActive:false,terminationDate:'2026-12-11',terminationReason:'A00: Test contract ended'},clerk);
  await request(`/employees/${employee.id}`,'PATCH',{isActive:true,terminationDate:null,terminationReason:null},clerk);
  const history=await db.employeeStatusHistory.findMany({where:{employeeId:employee.id}});assert.equal(history.length,2);assert(history.every(h=>h.changedById===clerkUser.id));
  await request(`/employees/${foreignEmployee.id}`,'PATCH',{isActive:false},clerk,403);await request(`/employees/${employee.id}`,'PATCH',{isActive:false},auditor,403);await request(`/employees/${employee.id}`,'PATCH',{province:'ZZ'},clerk,400);
 });
 await t.test('company menus receive only their own membership and company roles enforce the available actions',async()=>{
  for(const [auth,role] of [[admin,'OWNER'],[clerk,'PAYROLL_CLERK'],[auditor,'AUDITOR']]){
   const list=await request('/companies','GET',undefined,auth);assert.equal(list.length,1);assert.equal(list[0].membership.role,role);
   const details=await request(`/companies/${company.id}`,'GET',undefined,auth);assert.equal(details.membership.role,role);
   assert.deepEqual(Object.keys(details.membership).sort(),['canManageRoles','canViewPayslips','companyId','isOwner','role']);
  }
  for(const auth of [clerk,auditor]){
   await request(`/companies/${company.id}/remittance-frequency`,'PATCH',{remittanceFrequency:'QUARTERLY'},auth,403);
   await request(`/t4/generate/${company.id}/2026`,'POST',{},auth,403);
   await request('/remittances','POST',{companyId:company.id,periodStart:'2026-12-01',periodEnd:'2026-12-31'},auth,403);
  }
  const hr=await db.user.create({data:{email:`hr-${marker}@example.test`,firstName:'HR',lastName:'Tester',passwordHash:adminUser.passwordHash,role:'EMPLOYEE',organizationId:workspace.id}});
  await db.companyMembership.create({data:{userId:hr.id,companyId:company.id,role:'HR_MANAGER'}});
  const {JwtService}=require('@nestjs/jwt');const hrToken=new JwtService({secret:process.env.JWT_SECRET}).sign({sub:hr.id,ver:hr.tokenVersion});
  await request(`/company-pay-periods/active?companyId=${company.id}`,'GET',undefined,hrToken);
  await request(`/employees?companyId=${company.id}`,'GET',undefined,hrToken);
  await request(`/time-entries?companyId=${company.id}`,'GET',undefined,hrToken);
  await request('/company-pay-periods','POST',{companyId:company.id,startDate:'2026-12-01',endDate:'2026-12-14',payDate:'2026-12-15',frequency:'BI_WEEKLY'},hrToken,403);
  await request(`/pay-runs?companyId=${company.id}`,'GET',undefined,hrToken,403);
 });
 await t.test('deactivation revokes workspace sessions and nonempty workspaces keep their records',async()=>{
  await request(`/admin/workspaces/${workspace.id}`,'PATCH',{isActive:false});await request('/auth/me','GET',undefined,admin,401);
  await request(`/admin/workspaces/${workspace.id}`,'DELETE',{confirmationName:workspace.name},platformToken,409);assert.equal(await db.employee.count({where:{id:employee.id}}),1);
  await request(`/admin/workspaces/${workspace.id}`,'PATCH',{isActive:true});await request('/auth/me','GET',undefined,admin,401);admin=await login(adminUser.email);await request('/auth/me','GET',undefined,admin);
 });
 await t.test('only an inactive empty workspace can be permanently removed with exact confirmation',async()=>{
  const created=await request('/admin/workspaces','POST',{organizationName:'Disposable empty workspace',firstName:'Empty',lastName:'Admin',email:`empty-${marker}@example.test`,password},platformToken,201);cleanup.push(created.workspace.id);
  const path=`/admin/workspaces/${created.workspace.id}`;
  await request(path,'DELETE',{confirmationName:created.workspace.name},platformToken,409);await request(path,'PATCH',{isActive:false});await request(path,'DELETE',{confirmationName:'Wrong name'},platformToken,400);
  const deleted=await request(path,'DELETE',{confirmationName:created.workspace.name});assert.equal(deleted.deleted,true);assert.equal(await db.user.count({where:{id:created.admin.id}}),0);await request(path,'GET',undefined,platformToken,404);
  assert.equal(await db.auditEvent.count({where:{organizationId:platform.id,action:'WORKSPACE_DELETED',entityId:created.workspace.id}}),1);
 });
});
