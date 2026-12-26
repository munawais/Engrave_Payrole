$ErrorActionPreference = "Stop"

$backend = "C:\payroll-saas\backend"
$frontend = "C:\payroll-saas\frontend"
$schema = Join-Path $backend "prisma\schema.prisma"
$backendFolder = Join-Path $backend "src\pay-period-hours"
$dashboard = Join-Path $frontend "src\app\dashboard\page.tsx"

if (!(Test-Path $schema)) { throw "Prisma schema not found" }
if (!(Test-Path $dashboard)) { throw "Dashboard page not found" }

Copy-Item $schema "$schema.backup-before-pay-period-hours" -Force
New-Item -ItemType Directory -Force -Path (Join-Path $backendFolder "dto") | Out-Null

$schemaText = [System.IO.File]::ReadAllText($schema)
if ($schemaText -notmatch 'payPeriodHours\s+PayPeriodHours\[\]') {
  $schemaText = $schemaText -replace '(timeEntries\s+TimeEntry\[\])', '$1`r`n  payPeriodHours      PayPeriodHours[]'
}
if ($schemaText -notmatch 'model PayPeriodHours') {
  $schemaText += @'

model PayPeriodHours {
  id             String   @id @default(uuid())
  employeeId     String
  payPeriodStart DateTime
  payPeriodEnd   DateTime
  regularHours   Decimal  @default(0) @db.Decimal(8, 2)
  overtimeHours  Decimal  @default(0) @db.Decimal(8, 2)
  notes          String?
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  employee       Employee @relation(fields: [employeeId], references: [id], onDelete: Cascade)

  @@unique([employeeId, payPeriodStart, payPeriodEnd])
  @@index([employeeId])
  @@index([payPeriodStart, payPeriodEnd])
}
'@
}
$utf8 = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($schema, $schemaText, $utf8)

@'
import { IsDateString, IsNumber, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';

export class CreatePayPeriodHoursDto {
  @IsUUID()
  employeeId: string;

  @IsDateString()
  payPeriodStart: string;

  @IsDateString()
  payPeriodEnd: string;

  @IsNumber()
  @Min(0)
  @Max(744)
  regularHours: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(744)
  overtimeHours?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}
'@ | Set-Content (Join-Path $backendFolder "dto\create-pay-period-hours.dto.ts") -Encoding utf8

@'
import { PartialType } from '@nestjs/mapped-types';
import { CreatePayPeriodHoursDto } from './create-pay-period-hours.dto';
export class UpdatePayPeriodHoursDto extends PartialType(CreatePayPeriodHoursDto) {}
'@ | Set-Content (Join-Path $backendFolder "dto\update-pay-period-hours.dto.ts") -Encoding utf8

@'
import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PayPeriodHoursService } from './pay-period-hours.service';
import { CreatePayPeriodHoursDto } from './dto/create-pay-period-hours.dto';
import { UpdatePayPeriodHoursDto } from './dto/update-pay-period-hours.dto';

@Controller('pay-period-hours')
@UseGuards(JwtAuthGuard)
export class PayPeriodHoursController {
  constructor(private readonly service: PayPeriodHoursService) {}

  @Post()
  create(@Request() req, @Body() dto: CreatePayPeriodHoursDto) {
    return this.service.create(req.user.organizationId, dto);
  }

  @Get()
  findAll(@Request() req, @Query('employeeId') employeeId?: string) {
    return this.service.findAll(req.user.organizationId, employeeId);
  }

  @Patch(':id')
  update(@Request() req, @Param('id') id: string, @Body() dto: UpdatePayPeriodHoursDto) {
    return this.service.update(req.user.organizationId, id, dto);
  }

  @Delete(':id')
  remove(@Request() req, @Param('id') id: string) {
    return this.service.remove(req.user.organizationId, id);
  }
}
'@ | Set-Content (Join-Path $backendFolder "pay-period-hours.controller.ts") -Encoding utf8

@'
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { CreatePayPeriodHoursDto } from './dto/create-pay-period-hours.dto';
import { UpdatePayPeriodHoursDto } from './dto/update-pay-period-hours.dto';

const prisma = new PrismaClient();

@Injectable()
export class PayPeriodHoursService {
  private async employee(organizationId: string, employeeId: string) {
    const employee = await prisma.employee.findUnique({ where: { id: employeeId }, include: { company: true } });
    if (!employee) throw new NotFoundException('Employee not found');
    if (employee.company.organizationId !== organizationId) throw new ForbiddenException('You do not have access to this employee');
    if (!employee.isActive) throw new ForbiddenException('Employee is inactive');
    return employee;
  }

  private validateDates(start: Date, end: Date) {
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new Error('Pay period dates are invalid');
    if (end < start) throw new Error('Pay period end cannot be before the start');
  }

  async create(organizationId: string, dto: CreatePayPeriodHoursDto) {
    await this.employee(organizationId, dto.employeeId);
    const start = new Date(dto.payPeriodStart);
    const end = new Date(dto.payPeriodEnd);
    this.validateDates(start, end);
    try {
      return await prisma.payPeriodHours.create({
        data: { employeeId: dto.employeeId, payPeriodStart: start, payPeriodEnd: end, regularHours: Number(dto.regularHours), overtimeHours: Number(dto.overtimeHours ?? 0), notes: dto.notes },
        include: { employee: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('Total hours already exist for this employee and pay period');
      throw error;
    }
  }

  async findAll(organizationId: string, employeeId?: string) {
    return prisma.payPeriodHours.findMany({
      where: employeeId ? { employeeId, employee: { company: { organizationId } } } : { employee: { company: { organizationId } } },
      include: { employee: true },
      orderBy: [{ payPeriodStart: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async update(organizationId: string, id: string, dto: UpdatePayPeriodHoursDto) {
    const existing = await prisma.payPeriodHours.findUnique({ where: { id }, include: { employee: { include: { company: true } } } });
    if (!existing) throw new NotFoundException('Pay-period hours not found');
    if (existing.employee.company.organizationId !== organizationId) throw new ForbiddenException('You do not have access to these hours');
    const employeeId = dto.employeeId || existing.employeeId;
    await this.employee(organizationId, employeeId);
    const start = dto.payPeriodStart ? new Date(dto.payPeriodStart) : existing.payPeriodStart;
    const end = dto.payPeriodEnd ? new Date(dto.payPeriodEnd) : existing.payPeriodEnd;
    this.validateDates(start, end);
    return prisma.payPeriodHours.update({
      where: { id },
      data: { employeeId, payPeriodStart: start, payPeriodEnd: end, regularHours: dto.regularHours === undefined ? existing.regularHours : Number(dto.regularHours), overtimeHours: dto.overtimeHours === undefined ? existing.overtimeHours : Number(dto.overtimeHours), notes: dto.notes === undefined ? existing.notes : dto.notes },
      include: { employee: true },
    });
  }

  async remove(organizationId: string, id: string) {
    const existing = await prisma.payPeriodHours.findUnique({ where: { id }, include: { employee: { include: { company: true } } } });
    if (!existing) throw new NotFoundException('Pay-period hours not found');
    if (existing.employee.company.organizationId !== organizationId) throw new ForbiddenException('You do not have access to these hours');
    return prisma.payPeriodHours.delete({ where: { id } });
  }
}
'@ | Set-Content (Join-Path $backendFolder "pay-period-hours.service.ts") -Encoding utf8

@'
import { Module } from '@nestjs/common';
import { PayPeriodHoursController } from './pay-period-hours.controller';
import { PayPeriodHoursService } from './pay-period-hours.service';
@Module({ controllers: [PayPeriodHoursController], providers: [PayPeriodHoursService] })
export class PayPeriodHoursModule {}
'@ | Set-Content (Join-Path $backendFolder "pay-period-hours.module.ts") -Encoding utf8

$app = Join-Path $backend "src\app.module.ts"
$appText = Get-Content $app -Raw
if ($appText -notmatch 'PayPeriodHoursModule') {
  $appText = "import { PayPeriodHoursModule } from './pay-period-hours/pay-period-hours.module';`r`n" + $appText
  $appText = $appText -replace 'TimeEntryModule,', 'TimeEntryModule,`r`n    PayPeriodHoursModule,'
  [System.IO.File]::WriteAllText($app, $appText, $utf8)
}

$component = Join-Path $frontend "src\app\dashboard\pay-period-hours-panel.tsx"
@'
"use client";
import { FormEvent, useEffect, useState } from "react";
const API = "http://localhost:3001/api";
type Employee = { id: string; firstName: string; lastName: string };
type TotalHours = { id: string; employeeId: string; payPeriodStart: string; payPeriodEnd: string; regularHours: number | string; overtimeHours: number | string; notes?: string };
const dateValue = (value?: string) => value ? value.slice(0, 10) : "";
const errorText = (data: any, fallback: string) => Array.isArray(data?.message) ? data.message.join(", ") : data?.message || fallback;
export default function PayPeriodHoursPanel({ employees }: { employees: Employee[] }) {
  const [items, setItems] = useState<TotalHours[]>([]); const [open, setOpen] = useState(false); const [editing, setEditing] = useState<TotalHours | null>(null); const [saving, setSaving] = useState(false); const [message, setMessage] = useState(""); const [error, setError] = useState("");
  async function load() { const token = localStorage.getItem("accessToken"); const r = await fetch(`${API}/pay-period-hours`, { headers: { Authorization: `Bearer ${token}` } }); const d = await r.json(); if (!r.ok) throw new Error(errorText(d, "Unable to load pay-period hours.")); setItems(Array.isArray(d) ? d : []); }
  useEffect(() => { load().catch((e) => setError(e instanceof Error ? e.message : "Unable to load pay-period hours.")); }, []);
  const name = (id: string) => { const e = employees.find((x) => x.id === id); return e ? `${e.firstName} ${e.lastName}` : "Unknown employee"; };
  async function save(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const f = new FormData(event.currentTarget); const token = localStorage.getItem("accessToken"); const body = { employeeId: f.get("employeeId"), payPeriodStart: f.get("payPeriodStart"), payPeriodEnd: f.get("payPeriodEnd"), regularHours: Number(f.get("regularHours") || 0), overtimeHours: Number(f.get("overtimeHours") || 0), notes: f.get("notes") || undefined }; setSaving(true); setError(""); setMessage(""); try { const r = await fetch(editing ? `${API}/pay-period-hours/${editing.id}` : `${API}/pay-period-hours`, { method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }); const d = await r.json(); if (!r.ok) throw new Error(errorText(d, "Unable to save pay-period hours.")); setItems((x) => editing ? x.map((i) => i.id === d.id ? d : i) : [d, ...x]); setMessage("Pay-period hours saved successfully."); setEditing(null); setOpen(false); } catch (e) { setError(e instanceof Error ? e.message : "Unable to save pay-period hours."); } finally { setSaving(false); } }
  async function remove(item: TotalHours) { if (!window.confirm("Delete these pay-period hours?")) return; const token = localStorage.getItem("accessToken"); const r = await fetch(`${API}/pay-period-hours/${item.id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }); if (!r.ok) { const d = await r.json(); setError(errorText(d, "Unable to delete hours.")); return; } setItems((x) => x.filter((i) => i.id !== item.id)); }
  return <div className="mt-8 rounded-xl bg-white p-6 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-4"><div><h3 className="text-xl font-bold">Pay-period hours</h3><p className="mt-1 text-sm text-slate-500">Use this instead of entering every daily shift.</p></div><button type="button" onClick={() => { setEditing(null); setOpen(!open); setError(""); }} disabled={!employees.length} className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:bg-slate-400">{open ? "Close" : "Enter total hours"}</button></div>{message && <p className="mt-4 rounded-lg bg-green-50 p-3 text-green-700">{message}</p>}{error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}{open && <form onSubmit={save} className="mt-6 grid gap-4 rounded-lg bg-blue-50 p-5 md:grid-cols-2"><label className="flex flex-col gap-1">Employee<select name="employeeId" required defaultValue={editing?.employeeId || ""} className="rounded border p-3"><option value="">Select employee *</option>{employees.map((e) => <option key={e.id} value={e.id}>{e.firstName} {e.lastName}</option>)}</select></label><label className="flex flex-col gap-1">Pay-period start<input name="payPeriodStart" type="date" required defaultValue={dateValue(editing?.payPeriodStart)} className="rounded border p-3" /></label><label className="flex flex-col gap-1">Pay-period end<input name="payPeriodEnd" type="date" required defaultValue={dateValue(editing?.payPeriodEnd)} className="rounded border p-3" /></label><label className="flex flex-col gap-1">Regular hours<input name="regularHours" type="number" min="0" max="744" step="0.25" required defaultValue={editing?.regularHours ?? 0} className="rounded border p-3" /></label><label className="flex flex-col gap-1">Overtime hours<input name="overtimeHours" type="number" min="0" max="744" step="0.25" defaultValue={editing?.overtimeHours ?? 0} className="rounded border p-3" /></label><label className="flex flex-col gap-1 md:col-span-2">Notes<input name="notes" defaultValue={editing?.notes || ""} className="rounded border p-3" /></label><div className="flex gap-3 md:col-span-2"><button type="submit" disabled={saving} className="rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white">{saving ? "Saving..." : "Save total hours"}</button><button type="button" onClick={() => setOpen(false)} className="rounded-lg border bg-white px-5 py-3 font-semibold">Cancel</button></div></form>}{items.length === 0 ? <p className="mt-6 text-slate-500">No pay-period totals found.</p> : <div className="mt-6 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-slate-500"><th className="px-3 py-3">Employee</th><th className="px-3 py-3">Period</th><th className="px-3 py-3">Regular</th><th className="px-3 py-3">Overtime</th><th className="px-3 py-3">Actions</th></tr></thead><tbody>{items.map((i) => <tr key={i.id} className="border-b"><td className="px-3 py-4">{name(i.employeeId)}</td><td className="px-3 py-4">{dateValue(i.payPeriodStart)} – {dateValue(i.payPeriodEnd)}</td><td className="px-3 py-4">{Number(i.regularHours).toFixed(2)}</td><td className="px-3 py-4">{Number(i.overtimeHours).toFixed(2)}</td><td className="flex gap-2 px-3 py-4"><button type="button" onClick={() => { setEditing(i); setOpen(true); }} className="rounded border border-blue-300 px-3 py-1 text-blue-700">Edit</button><button type="button" onClick={() => remove(i)} className="rounded border border-red-300 px-3 py-1 text-red-700">Delete</button></td></tr>)}</tbody></table></div>}</div>;
}
'@ | Set-Content $component -Encoding utf8

$dashText = Get-Content $dashboard -Raw
if ($dashText -notmatch 'PayPeriodHoursPanel') {
  $dashText = $dashText -replace 'import TimeEntryPanel from "\./time-entry-panel";', 'import TimeEntryPanel from "./time-entry-panel";`r`nimport PayPeriodHoursPanel from "./pay-period-hours-panel";'
  $dashText = $dashText -replace '<TimeEntryPanel employees=\{employees\} />', '<TimeEntryPanel employees={employees} />`r`n        <PayPeriodHoursPanel employees={employees} />'
  [System.IO.File]::WriteAllText($dashboard, $dashText, $utf8)
}

Push-Location $backend
npx prisma format
if ($LASTEXITCODE -ne 0) { throw "Prisma format failed" }
npx prisma generate
if ($LASTEXITCODE -ne 0) { throw "Prisma generate failed" }
npx prisma migrate dev --name add_pay_period_hours
if ($LASTEXITCODE -ne 0) { throw "Prisma migration failed" }
Pop-Location

Write-Host "Pay-period total hours feature installed successfully."
