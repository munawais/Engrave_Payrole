$ErrorActionPreference = "Stop"

function Stop-WithError([string]$Message) {
    Write-Host "`nFAILED: $Message" -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

$backend = "C:\payroll-saas\backend"
$frontend = "C:\payroll-saas\frontend"
$schema = Join-Path $backend "prisma\schema.prisma"
$appModule = Join-Path $backend "src\app.module.ts"

if (!(Test-Path $schema)) { Stop-WithError "Schema not found: $schema" }
if (!(Test-Path $appModule)) { Stop-WithError "App module not found: $appModule" }
if (!(Test-Path $frontend)) { Stop-WithError "Frontend folder not found: $frontend" }

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backup = Join-Path $backend ".payrollcloud-backups\company-pay-period-$stamp"
New-Item -ItemType Directory -Force -Path $backup | Out-Null
Copy-Item $schema (Join-Path $backup "schema.prisma")
Copy-Item $appModule (Join-Path $backup "app.module.ts")

$schemaText = Get-Content $schema -Raw

if ($schemaText -notmatch "model\s+CompanyPayPeriod\s*\{") {
    $companyMatch = [regex]::Match($schemaText, "model\s+Company\s*\{")
    if (!$companyMatch.Success) { Stop-WithError "Could not find model Company in schema.prisma." }

    $companyOpen = $companyMatch.Index + $companyMatch.Length
    $companyCloseRelative = $schemaText.IndexOf("`n}", $companyOpen)
    if ($companyCloseRelative -lt 0) { Stop-WithError "Could not find the end of model Company." }

    $companyBlock = $schemaText.Substring($companyMatch.Index, $companyCloseRelative + 2 - $companyMatch.Index)
    if ($companyBlock -notmatch "payPeriods\s+CompanyPayPeriod\[\]") {
        $companyBlock = $companyBlock.Substring(0, $companyBlock.Length - 2) + "`r`n  payPeriods CompanyPayPeriod[]`r`n}"
        $schemaText = $schemaText.Substring(0, $companyMatch.Index) + $companyBlock + $schemaText.Substring($companyCloseRelative + 2)
    }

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

    Set-Content -Path $schema -Value $schemaText -NoNewline
}

$periodFolder = Join-Path $backend "src\company-pay-period"
New-Item -ItemType Directory -Force -Path $periodFolder | Out-Null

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
Set-Content -Path (Join-Path $periodFolder "company-pay-period.dto.ts") -Value $dto -NoNewline

$service = @'
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../prisma.service";
import { SaveCompanyPayPeriodDto } from "./company-pay-period.dto";

@Injectable()
export class CompanyPayPeriodService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertAccess(companyId: string, organizationId: string) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
    });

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
Set-Content -Path (Join-Path $periodFolder "company-pay-period.service.ts") -Value $service -NoNewline

$controller = @'
import { Body, Controller, Get, Post, Query, Req, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { SaveCompanyPayPeriodDto } from "./company-pay-period.dto";
import { CompanyPayPeriodService } from "./company-pay-period.service";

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
Set-Content -Path (Join-Path $periodFolder "company-pay-period.controller.ts") -Value $controller -NoNewline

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
Set-Content -Path (Join-Path $periodFolder "company-pay-period.module.ts") -Value $module -NoNewline

$appText = Get-Content $appModule -Raw
if ($appText -notmatch "CompanyPayPeriodModule") {
    $appText = "import { CompanyPayPeriodModule } from './company-pay-period/company-pay-period.module';`r`n" + $appText
    $appText = $appText.Replace("PayPeriodHoursModule,", "PayPeriodHoursModule,`r`nCompanyPayPeriodModule,")
    Set-Content -Path $appModule -Value $appText -NoNewline
}

Push-Location $backend
try {
    Write-Host "`nFormatting Prisma schema..." -ForegroundColor Cyan
    npx prisma format

    Write-Host "`nCreating database migration..." -ForegroundColor Cyan
    npx prisma migrate dev --name add_company_pay_period

    Write-Host "`nGenerating Prisma client..." -ForegroundColor Cyan
    npx prisma generate
}
finally {
    Pop-Location
}

Write-Host "`nSUCCESS" -ForegroundColor Green
Write-Host "Database-backed CompanyPayPeriod backend is installed."
Write-Host "Backup saved to: $backup"
Write-Host "`nNext: restart backend, then send the current page.tsx again so I can create one complete replacement frontend file that uses the new API."
Read-Host "Press Enter to exit"
