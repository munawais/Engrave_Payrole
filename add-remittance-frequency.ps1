Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$root = 'C:\payroll-saas'
$backend = "$root\backend"
$frontend = "$root\frontend"

# -------------------------
# Backend: update DTO
# -------------------------

$dtoPath = "$backend\src\company\dto\update-company.dto.ts"

$dtoContent = @'
import { IsEnum, IsOptional, IsString } from 'class-validator';

export enum RemittanceFrequency {
  PER_PAY_RUN = 'PER_PAY_RUN',
  MONTHLY = 'MONTHLY',
  QUARTERLY = 'QUARTERLY',
  YEARLY = 'YEARLY',
}

export class UpdateCompanyDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  legalName?: string;

  @IsOptional()
  @IsString()
  craPayrollAccount?: string;

  @IsOptional()
  @IsString()
  province?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  postalCode?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsEnum(RemittanceFrequency)
  remittanceFrequency?: RemittanceFrequency;
}
'@

Set-Content -Path $dtoPath -Value $dtoContent -Encoding UTF8 -NoNewline
Write-Host "Updated: $dtoPath"

# Regenerate Prisma Client
Set-Location $backend
Write-Host "Regenerating Prisma Client..."
npx prisma generate

# -------------------------
# Frontend: create settings page
# -------------------------

$settingsDir = "$frontend\app\companies\[id]\settings"
$settingsPage = "$settingsDir\page.tsx"

if (-not (Test-Path $settingsDir)) {
  New-Item -ItemType Directory -Path $settingsDir | Out-Null
  Write-Host "Created directory: $settingsDir"
}

$pageContent = @'
'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

type RemittanceFrequency = 'PER_PAY_RUN' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';

type Company = {
  id: string;
  name: string;
  remittanceFrequency: RemittanceFrequency;
};

export default function CompanySettingsPage() {
  const params = useParams();
  const companyId = params.id as string;

  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/companies/${companyId}`)
      .then((r) => r.json())
      .then((data) => {
        setCompany(data);
        setLoading(false);
      });
  }, [companyId]);

  if (loading || !company) return <div>Loading...</div>;

  const updateFrequency = async (value: RemittanceFrequency) => {
    await fetch(`/api/companies/${companyId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ remittanceFrequency: value }),
    });
    setCompany({ ...company, remittanceFrequency: value });
  };

  return (
    <div className="p-4">
      <h1 className="text-xl font-semibold">Company settings</h1>

      <div className="mt-4 max-w-md">
        <label htmlFor="remittanceFrequency" className="block text-sm font-medium">
          Remittance frequency
        </label>
        <select
          id="remittanceFrequency"
          className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2"
          value={company.remittanceFrequency}
          onChange={(e) => updateFrequency(e.target.value as RemittanceFrequency)}
        >
          <option value="PER_PAY_RUN">Per pay run</option>
          <option value="MONTHLY">Monthly</option>
          <option value="QUARTERLY">Quarterly</option>
          <option value="YEARLY">Yearly</option>
        </select>
      </div>
    </div>
  );
}
'@

Set-Content -Path $settingsPage -Value $pageContent -Encoding UTF8 -NoNewline
Write-Host "Created: $settingsPage"

Write-Host "Done. Restart your frontend dev server if it is running, then visit:"
Write-Host "http://localhost:3000/companies/<COMPANY_ID>/settings"