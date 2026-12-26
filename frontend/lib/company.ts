export type CompanyMembership = {
  role: string;
  isOwner: boolean;
  canManageRoles: boolean;
  canViewPayslips: boolean;
};

export type CompanyAccess = { membership?: CompanyMembership };

// These capabilities mirror the API's company-role checks; the API remains authoritative.
export function companyPermissions(company?: CompanyAccess, userRole?: string) {
  const member = company?.membership;
  const role = member?.role || '';
  const payrollRead = ['OWNER', 'PAYROLL_CLERK', 'PAYROLL_SUPERVISOR', 'ACCOUNTS_MANAGER', 'ACCOUNTANT', 'AUDITOR'].includes(role);
  const payrollWrite = ['OWNER', 'PAYROLL_CLERK', 'PAYROLL_SUPERVISOR', 'ACCOUNTS_MANAGER'].includes(role);
  return {
    payrollRead,
    payrollWrite,
    peopleRead: payrollRead || role === 'HR_MANAGER',
    peopleWrite: payrollWrite || role === 'HR_MANAGER',
    approvePayroll: ['OWNER', 'PAYROLL_SUPERVISOR', 'ACCOUNTS_MANAGER'].includes(role),
    manageCompany: role === 'OWNER',
    manageMembers: !!member && (userRole === 'ADMIN' || member.isOwner || member.canManageRoles),
  };
}

export function preferredCompanyId(companies: { id: string }[], requestedId?: string | null) {
  const savedId = requestedId || sessionStorage.getItem('engrave.activeCompanyId');
  return companies.find(company => company.id === savedId)?.id || companies[0]?.id || '';
}
