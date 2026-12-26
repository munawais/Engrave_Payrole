const {test,before,after}=require('node:test');const assert=require('node:assert/strict');const {randomUUID}=require('node:crypto');const bcrypt=require('bcrypt');
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.startsWith('/payroll_test'))throw new Error('Use a disposable payroll_test database');
process.env.DATABASE_URL=process.env.TEST_DATABASE_URL;process.env.JWT_SECRET='self-profile-test-secret-not-for-production-12345';process.env.NODE_ENV='test';
require('reflect-metadata');const {NestFactory}=require('@nestjs/core');const {JwtService}=require('@nestjs/jwt');const {AppModule}=require('../dist/app.module');const {configureApp}=require('../dist/setup');const {PrismaService}=require('../dist/prisma.service');
let app,db,base,platform,workspace,employee,slip;const members=[];const marker=randomUUID();const password='OriginalProfile!2026';const newPassword='UpdatedProfile!2026';
async function request(path,method='GET',body,token=members[0]?.token,status=200){const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});const data=await response.json().catch(()=>null);assert.equal(response.status,status,`${method} ${path}: ${JSON.stringify(data)}`);return data;}
before(async()=>{
 app=await NestFactory.create(AppModule,{logger:false});configureApp(app);await app.listen(0,'127.0.0.1');base=(await app.getUrl())+'/api';db=app.get(PrismaService);const jwt=app.get(JwtService);
 platform=await db.organization.create({data:{name:'Profile platform',slug:`profile-platform-${marker}`}});workspace=await db.organization.create({data:{name:'Profile workspace',slug:`profile-workspace-${marker}`}});const passwordHash=await bcrypt.hash(password,12);
 for(const role of ['PLATFORM_ADMIN','ADMIN','EMPLOYEE','EMPLOYEE_SELF_SERVICE']){
  const user=await db.user.create({data:{organizationId:role==='PLATFORM_ADMIN'?platform.id:workspace.id,role,email:`${role.toLowerCase()}-${marker}@example.test`,passwordHash,firstName:'Original',lastName:role}});members.push({...user,token:jwt.sign({sub:user.id,ver:user.tokenVersion}),originalEmail:user.email});
 }
 const company=await db.company.create({data:{organizationId:workspace.id,name:'Profile company',province:'BC'}});
 employee=await db.employee.create({data:{companyId:company.id,userId:members[3].id,employeeNumber:'EMP-001',firstName:'Original',lastName:'EMPLOYEE_SELF_SERVICE',sin:'046454286',province:'BC',hireDate:new Date('2024-01-01'),payType:'HOURLY',payFrequency:'BI_WEEKLY',hourlyRate:25}});
 const run=await db.payRun.create({data:{companyId:company.id,createdBy:members[1].id,name:'Profile history fixture',status:'FINALIZED',frequency:'BI_WEEKLY',payPeriodStart:new Date('2026-01-01'),payPeriodEnd:new Date('2026-01-14'),payDate:new Date('2026-01-15'),lines:{create:{employeeId:employee.id,payslipSnapshot:{employeeName:'Historical Employee'},grossPay:1000,netPay:800}}},include:{lines:true}});slip=run.lines[0];
});
after(async()=>{if(db)await db.organization.deleteMany({where:{id:{in:[platform?.id,workspace?.id].filter(Boolean)}}});if(app)await app.close();});
test('personal profile editing and credential security for every role',async t=>{
 await t.test('each authenticated role reads and updates only its own safe profile',async()=>{
  await request('/auth/profile','GET',undefined,null,401);await request('/auth/profile','PATCH',{firstName:'Unknown'},null,401);
  for(const [i,user] of members.entries()){
   const response=await fetch(base+'/auth/profile',{headers:{Authorization:`Bearer ${user.token}`}});assert.equal(response.headers.get('cache-control'),'no-store');const profile=await response.json();assert.equal(profile.id,user.id);assert.equal(profile.passwordHash,undefined);assert.equal(profile.tokenVersion,undefined);
   const saved=await request('/auth/profile','PATCH',{firstName:`Edited ${i}`,lastName:'Profile',dateOfBirth:'1992-02-29',contactNumber:'+92 300 1234567'},user.token);
   assert.equal(saved.profile.id,user.id);assert.equal(saved.profile.dateOfBirth,'1992-02-29');assert.equal(saved.profile.contactNumber,'+92 300 1234567');assert.equal(saved.user.role,user.role);assert.equal(saved.user.passwordHash,undefined);assert.equal(saved.user.dateOfBirth,undefined);user.token=saved.accessToken;
  }
  const linked=await db.employee.findUnique({where:{id:employee.id}});assert.equal(linked.firstName,'Edited 3');assert.equal(linked.lastName,'Profile');assert.equal(linked.dateOfBirth.toISOString().slice(0,10),'1992-02-29');assert.equal(Number(linked.hourlyRate),25);
  assert.deepEqual((await db.payRunLine.findUnique({where:{id:slip.id}})).payslipSnapshot,{employeeName:'Historical Employee'});
 });
 await t.test('identity, role, workspace, employment and invalid personal-data changes are rejected',async()=>{
  const user=members[2];
  for(const body of [{userId:members[1].id,firstName:'Hijack'},{role:'ADMIN'},{organizationId:platform.id},{isActive:true},{hourlyRate:999},{passwordHash:'bad'},{firstName:null},{lastName:' '},{email:'bad'},{dateOfBirth:'2026-02-30'},{dateOfBirth:'2200-01-01'},{dateOfBirth:'1899-01-01'},{contactNumber:'phone'},{contactNumber:'+1'},{contactNumber:'1234567890123456'},{}])await request('/auth/profile','PATCH',body,user.token,400);
  assert.equal((await db.user.findUnique({where:{id:members[1].id}})).firstName,'Edited 1');
  assert.equal((await request(`/auth/profile?userId=${members[1].id}`,'GET',undefined,user.token)).id,user.id);
  await request(`/auth/profile/${members[1].id}`,'PATCH',{firstName:'Hijack'},user.token,404);
 });
 await t.test('email changes verify the password, reject duplicates, and rotate the session',async()=>{
  const user=members[1];const email=`changed-profile-${marker}@example.test`;const old=user.token;
  await request('/auth/profile','PATCH',{email},old,400);await request('/auth/profile','PATCH',{email,currentPassword:'WrongProfile!2026'},old,400);
  await request('/auth/profile','PATCH',{email:members[0].email,currentPassword:password},old,409);
  const saved=await request('/auth/profile','PATCH',{email:email.toUpperCase(),currentPassword:password},old);assert.equal(saved.profile.email,email);user.email=email;user.token=saved.accessToken;
  await request('/auth/profile','GET',undefined,old,401);assert.equal((await request('/auth/profile','GET',undefined,user.token)).email,email);
  await request('/auth/login','POST',{email:user.originalEmail,password},null,401);const login=await request('/auth/login','POST',{email,password},null);assert.equal(login.user.id,user.id);
  const cleared=await request('/auth/profile','PATCH',{dateOfBirth:null,contactNumber:''},user.token);assert.equal(cleared.profile.dateOfBirth,null);assert.equal(cleared.profile.contactNumber,null);user.token=cleared.accessToken;
 });
 await t.test('every role changes its password with verification and revokes previous sessions',async()=>{
  await request('/auth/change-password','POST',{currentPassword:'WrongProfile!2026',newPassword},members[0].token,400);
  await request('/auth/change-password','POST',{currentPassword:password,newPassword:password},members[0].token,400);
  await request('/auth/change-password','POST',{currentPassword:password,newPassword:'short'},members[0].token,400);
  for(const user of members){const old=user.token;const saved=await request('/auth/change-password','POST',{currentPassword:password,newPassword},old,201);user.token=saved.accessToken;await request('/auth/profile','GET',undefined,old,401);assert.equal((await request('/auth/profile','GET',undefined,user.token)).id,user.id);assert(await bcrypt.compare(newPassword,(await db.user.findUnique({where:{id:user.id}})).passwordHash));}
  await request('/auth/login','POST',{email:members[2].email,password},null,401);await request('/auth/login','POST',{email:members[2].email,password:newPassword},null);
  const audit=JSON.stringify(await db.auditEvent.findMany({where:{organizationId:{in:[workspace.id,platform.id]}}}));assert(!audit.includes(password));assert(!audit.includes(newPassword));assert(!audit.includes('passwordHash'));
 });
 await t.test('workspace/account deactivation and mandatory password changes cannot be bypassed',async()=>{
  const user=members[3];await db.organization.update({where:{id:workspace.id},data:{isActive:false}});const inactive=await request('/auth/profile','PATCH',{firstName:'Bypass'},user.token,401);assert.equal(inactive.code,'WORKSPACE_INACTIVE');await db.organization.update({where:{id:workspace.id},data:{isActive:true}});
  await db.user.update({where:{id:user.id},data:{isActive:false}});await request('/auth/profile','GET',undefined,user.token,401);await db.user.update({where:{id:user.id},data:{isActive:true,mustChangePassword:true}});await request('/auth/profile','PATCH',{firstName:'Bypass'},user.token,403);
 });
});
