import { Company, Employee } from '@prisma/client';

// Capture identity at publication; future profile edits must not rewrite a past statement.
export function payslipSnapshot(company: Company, employee: Employee) {
  return {
    companyName: company.legalName || company.name,
    companyAddress: [company.address, company.city, company.province, company.postalCode].filter(Boolean).join(', '),
    employeeName: `${employee.firstName} ${employee.lastName}`,
    employeeNumber: employee.employeeNumber,
    province: employee.province,
    payType: employee.payType,
    hourlyRate: employee.hourlyRate?.toString() ?? null,
  };
}
