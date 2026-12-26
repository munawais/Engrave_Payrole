const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');const {randomUUID}=require('node:crypto');const bcrypt=require('bcrypt');
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.startsWith('/payroll_test'))throw new Error('Use a disposable payroll_test database');
process.env.DATABASE_URL=process.env.TEST_DATABASE_URL;process.env.JWT_SECRET='deactivation-test-secret-not-for-production-12345';process.env.NODE_ENV='test';
require('reflect-metadata');const {NestFactory}=require('@nestjs/core');const {JwtService}=require('@nestjs/jwt');const {AppModule}=require('../dist/app.module');const {configureApp}=require('../dist/setup');const {PrismaService}=require('../dist/prisma.service');
let app,db,base,workspace,platform,platformToken;const members=[];const marker=randomUUID();const password='DeactivationPassword123!';
const message='Your workspace has been deactivated. Please contact the platform administrator.';
async function request(path,method='GET',body,token=platformToken,status=200){const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});const data=await response.json();assert.equal(response.status,status,`${method} ${path}: ${JSON.stringify(data)}`);return data;}
before(async()=>{
 app=await NestFactory.create(AppModule,{logger:false});configureApp(app);await app.listen(0,'127.0.0.1');base=(await app.getUrl())+'/api';db=app.get(PrismaService);const jwt=app.get(JwtService);
 platform=await db.organization.create({data:{name:'Auth platform',slug:`auth-platform-${marker}`}});workspace=await db.organization.create({data:{name:'Auth workspace',slug:`auth-workspace-${marker}`}});
 const passwordHash=await bcrypt.hash(password,12);
 const actor=await db.user.create({data:{organizationId:platform.id,role:'PLATFORM_ADMIN',email:`platform-${marker}@example.test`,passwordHash,firstName:'Platform',lastName:'Admin'}});platformToken=jwt.sign({sub:actor.id,ver:actor.tokenVersion});
 for(const role of ['ADMIN','EMPLOYEE','EMPLOYEE_SELF_SERVICE']){
  const user=await db.user.create({data:{organizationId:workspace.id,role,email:`${role.toLowerCase()}-${marker}@example.test`,passwordHash,firstName:'Workspace',lastName:role}});members.push({...user,token:jwt.sign({sub:user.id,ver:user.tokenVersion})});
 }
});
after(async()=>{if(db)await db.organization.deleteMany({where:{id:{in:[platform?.id,workspace?.id].filter(Boolean)}}});if(app)await app.close();});
test('workspace deactivation errors cover every member role and existing sessions',async t=>{
 await t.test('all members are denied with the workspace error after platform-admin deactivation',async()=>{
  for(const user of members)await request('/auth/me','GET',undefined,user.token);
  await request(`/admin/workspaces/${workspace.id}`,'PATCH',{isActive:false});
  for(const user of members){
   const rejected=await request('/auth/login','POST',{email:user.email,password},null,403);assert.equal(rejected.code,'WORKSPACE_INACTIVE');assert.equal(rejected.message,message);assert.equal(rejected.accessToken,undefined);
   for(const path of ['/auth/me','/companies','/pay-stubs/access']){const expired=await request(path,'GET',undefined,user.token,401);assert.equal(expired.code,'WORKSPACE_INACTIVE');assert.equal(expired.message,message);}
   const changed=await request('/auth/change-password','POST',{currentPassword:password,newPassword:'DifferentPassword123!'},user.token,401);assert.equal(changed.code,'WORKSPACE_INACTIVE');
  }
 });
 await t.test('invalid credentials do not disclose workspace status',async()=>{
  for(const email of [members[0].email,`missing-${marker}@example.test`]){
   const rejected=await request('/auth/login','POST',{email,password:'WrongPassword123!'},null,401);assert.equal(rejected.message,'Invalid credentials');assert.equal(rejected.code,undefined);
  }
 });
 await t.test('reactivation allows fresh logins while previous sessions remain revoked',async()=>{
  await request(`/admin/workspaces/${workspace.id}`,'PATCH',{isActive:true});
  for(const user of members){
   const old=await request('/auth/me','GET',undefined,user.token,401);assert.equal(old.code,'SESSION_REVOKED');
   const session=await request('/auth/login','POST',{email:user.email,password},null);assert.equal(session.user.role,user.role);await request('/auth/me','GET',undefined,session.accessToken);user.token=session.accessToken;
  }
 });
 await t.test('an individually disabled account receives its own error after password verification',async()=>{
  const user=members[1];await db.user.update({where:{id:user.id},data:{isActive:false}});
  const rejected=await request('/auth/login','POST',{email:user.email,password},null,401);assert.equal(rejected.code,'ACCOUNT_INACTIVE');assert.equal(rejected.message,'Your account has been deactivated. Please contact your workspace administrator.');
  const old=await request('/auth/me','GET',undefined,user.token,401);assert.equal(old.code,'ACCOUNT_INACTIVE');
  const invalid=await request('/auth/login','POST',{email:user.email,password:'WrongPassword123!'},null,401);assert.equal(invalid.message,'Invalid credentials');
 });
});
