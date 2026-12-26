$ErrorActionPreference = "Stop"

function Fail([string]$message) {
    Write-Host "`nFAILED: $message" -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

$backend = Read-Host "Enter backend path (example: C:\payroll-saas\backend)"
$frontend = Read-Host "Enter frontend path (example: C:\payroll-saas\frontend)"

if (!(Test-Path $backend)) { Fail "Backend folder not found." }
if (!(Test-Path $frontend)) { Fail "Frontend folder not found." }

$schema = Join-Path $backend "prisma\schema.prisma"
$appModule = Join-Path $backend "src\app.module.ts"
$dashboard = Join-Path $frontend "src\app\dashboard\page.tsx"

if (!(Test-Path $schema)) { Fail "prisma\schema.prisma not found." }
if (!(Test-Path $appModule)) { Fail "src\app.module.ts not found." }
if (!(Test-Path $dashboard)) { Fail "src\app\dashboard\page.tsx not found." }

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backup = Join-Path $backend ".payrollcloud-backups\active-period-$stamp"
New-Item -ItemType Directory -Force -Path $backup | Out-Null
Copy-Item $schema (Join-Path $backup "schema.prisma")
Copy-Item $appModule (Join-Path $backup "app.module.ts")
Copy-Item $dashboard (Join-Path $backup "page.tsx")

$periodDir = Join-Path $backend "src\company-pay-period"
New-Item -ItemType Directory -Force -Path $periodDir | Out-Null

$schemaText = Get-Content $schema -Raw
if ($schemaText -notmatch "model\s+CompanyPayPeriod\s*\{") {
    $schemaText += @"

model CompanyPayPeriod {
  id        String       @id @default(uuid())
  companyId String
  startDate DateTime
  endDate   DateTime
  payDate   DateTime
  frequency PayFrequency
  isActive  Boolean      @default(true)
  createdAt DateTime     @default(now())
  updatedAt DateTime     @updatedAt

  company Company @relation(fields: [companyId], references: [id], onDelete: Cascade)

  @@index([companyId])
  @@index([companyId, isActive])
}
"@
}

$companyMatch = [regex]::Match($schemaText, "model\s+Company\s*\{")
if (!$companyMatch.Success) { Fail "Company model not found." }
$companyStart = $companyMatch.Index + $companyMatch.Length
$companyEndMatch = [regex]::Match($schemaText.Substring($companyStart), "\r?\n\}\s*\r?\n\s*model\s+")
if (!$companyEndMatch.Success) { Fail "Could not locate Company model end." }
$companyEnd = $companyStart + $companyEndMatch.Index + 2
$companyBlock = $schemaText.Substring($companyMatch.Index, $companyEnd - $companyMatch.Index)
if ($companyBlock -notmatch "\bpayPeriods\s+CompanyPayPeriod\[\]") {
    $companyBlock = $companyBlock -replace "(\r?\n\s*roes\s+ROE\[\])", '$1' + "`r`n  payPeriods CompanyPayPeriod[]"
    $schemaText = $schemaText.Substring(0, $companyMatch.Index) + $companyBlock + $schemaText.Substring($companyEnd)
}

Set-Content -Path $schema -Value $schemaText -NoNewline

$dto = @'
import { IsDateString, IsEnum, IsString } from "class-validator";
import { PayFrequency } from "@prisma/client";

export class SaveCompanyPayPeriodDto {
  @IsString()
  companyId: string;

  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;

  @IsDateString()
  payDate: string;

  @IsEnum(PayFrequency)
  frequency: PayFrequency;
}
'@
Set-Content -Path (Join-Path $periodDir "company-pay-period.dto.ts") -Value $dto

$service = @'
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma.service";
import { SaveCompanyPayPeriodDto } from "./company-pay-period.dto";

@Injectable()
export class CompanyPayPeriodService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertAccess(companyId: string, organizationId: string) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId } });
    if (!company) throw new NotFoundException("Company not found");
    if (company.organizationId !== organizationId) {
      throw new ForbiddenException("You do not have access to this company");
    }
  }

  async getActive(companyId: string, organizationId: string) {
    await this.assertAccess(companyId, organizationId);
    return this.prisma.companyPayPeriod.findFirst({
      where: { companyId, isActive: true },
      orderBy: { updatedAt: "desc" },
    });
  }

  async save(dto: SaveCompanyPayPeriodDto, organizationId: string) {
    await this.assertAccess(dto.companyId, organizationId);
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    const payDate = new Date(dto.payDate);

    if (startDate > endDate) {
      throw new BadRequestException("Period start must be before period end");
    }
    if (payDate < endDate) {
      throw new BadRequestException("Pay date must be on or after the period end");
    }

    await this.prisma.companyPayPeriod.updateMany({
      where: { companyId: dto.companyId, isActive: true },
      data: { isActive: false },
    });

    return this.prisma.companyPayPeriod.create({
      data: {
        companyId: dto.companyId,
        startDate,
        endDate,
        payDate,
        frequency: dto.frequency,
        isActive: true,
      },
    });
  }
}
'@
Set-Content -Path (Join-Path $periodDir "company-pay-period.service.ts") -Value $service

$controller = @'
import { Body, Controller, Get, Post, Query, Req, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CompanyPayPeriodService } from "./company-pay-period.service";
import { SaveCompanyPayPeriodDto } from "./company-pay-period.dto";

@Controller("company-pay-periods")
@UseGuards(JwtAuthGuard)
export class CompanyPayPeriodController {
  constructor(private readonly service: CompanyPayPeriodService) {}

  @Get("active")
  getActive(@Query("companyId") companyId: string, @Req() req: any) {
    return this.service.getActive(companyId, req.user.organizationId);
  }

  @Post()
  save(@Body() dto: SaveCompanyPayPeriodDto, @Req() req: any) {
    return this.service.save(dto, req.user.organizationId);
  }
}
'@
Set-Content -Path (Join-Path $periodDir "company-pay-period.controller.ts") -Value $controller

$module = @'
import { Module } from "@nestjs/common";
import { CompanyPayPeriodController } from "./company-pay-period.controller";
import { CompanyPayPeriodService } from "./company-pay-period.service";

@Module({
  controllers: [CompanyPayPeriodController],
  providers: [CompanyPayPeriodService],
  exports: [CompanyPayPeriodService],
})
export class CompanyPayPeriodModule {}
'@
Set-Content -Path (Join-Path $periodDir "company-pay-period.module.ts") -Value $module

$appText = Get-Content $appModule -Raw
if ($appText -notmatch "CompanyPayPeriodModule") {
    $appText = "import { CompanyPayPeriodModule } from './company-pay-period/company-pay-period.module';`r`n" + $appText
    $appText = $appText -replace "(\s+PayPeriodHoursModule,)", '$1' + "`r`nCompanyPayPeriodModule,"
    Set-Content -Path $appModule -Value $appText -NoNewline
}

$dashboardText = Get-Content $dashboard -Raw
$dashboardText = $dashboardText -replace 'window\.localStorage\.setItem\(PAY_PERIOD_STORAGE_KEY,\s*JSON\.stringify\(savedPeriod\),\s*\);', ''
$dashboardText = $dashboardText -replace 'function applyPeriod\(event: FormEvent<HTMLFormElement>\) \{', 'async function applyPeriod(event: FormEvent<HTMLFormElement>) {'

$apiApply = @'
  async function savePeriodToDatabase() {
    const response = await fetch(`${API}/company-pay-periods`, {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({
        companyId,
        startDate: periodDraftStart,
        endDate: periodDraftEnd,
        payDate: periodDraftPayDate,
        frequency: periodDraftFrequency,
      }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Unable to save pay period.");
  }
'@
$dashboardText = $dashboardText -replace '(\s+function applyPeriod\(event: FormEvent<HTMLFormElement>\) \{)', "$apiApply`$1"
$dashboardText = $dashboardText -replace '(const validation = validatePeriod\([^;]+;)', '$1'
$dashboardText = $dashboardText -replace '(if \(validation\) \{[\s\S]*?return; \})', '$1`r`n    await savePeriodToDatabase();'
$dashboardText = $dashboardText -replace 'setMessage\("Pay period applied\.', 'setMessage("Pay period saved to the database and applied.'
Set-Content -Path $dashboard -Value $dashboardText -NoNewline

Push-Location $backend
try {
    npx prisma format
    npx prisma migrate dev --name add_company_pay_period
    npx prisma generate
}
finally { Pop-Location }

Write-Host "`nSUCCESS" -ForegroundColor Green
Write-Host "Database-backed active pay-period files created."
Write-Host "Backup: $backup"
Write-Host "Restart backend and frontend, then apply a period and verify CompanyPayPeriod in Prisma Studio."
Read-Host "Press Enter to exit"
