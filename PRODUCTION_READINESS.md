# Production readiness review — December 9, 2026

## Release decision

**Do not use this version for live payroll yet.** Engineering regressions have been repaired and automated verification added, but the inherited payroll model does not implement all Canadian payroll requirements. Production finalization is disabled unless `PAYROLL_COMPLIANCE_VERIFIED=true`. That setting represents an independent compliance decision; passing synthetic regression tests does not establish statutory correctness.

## Engineering work completed

- Repaired Mac dependency installation and Linux-sensitive T4 import casing; excluded historical source backups from compilation.
- Fixed frontend TypeScript/build failures, missing pay-run detail variables, invalid legacy routes, and external-font build failures. Builds use webpack because Turbopack's worker port is unavailable in this environment.
- Replaced browser localhost API URLs with a same-origin configurable proxy. Added consistent API error/session handling, company-switch cancellation/reset, employee-edit payload fixes, and readiness refresh after hour changes. Salaried employees no longer require artificial shift hours.
- Added request validation, strict dates, nonnegative financial inputs, SIN validation, startup configuration checks, security headers, rate limits and database readiness checks. Removed logging of temporary passwords.
- Enforced active user, organization and company membership access, company roles, password changes and token revocation. Removed extra unmanaged Prisma connection pools.
- Made registration, owner creation, payroll creation/calculation/finalization and active-period changes atomic. Prevented overlapping employee payroll and recalculation after finalization. Added unique constraints preventing repeated remittance inclusion and multiple active company periods.
- Corrected per-component rounding, reconciliation, annual contribution caps, salary frequency and basic-credit application. Rules are selected by payment date, stale annual rules are rejected, and unsupported commission/mixed calculations fail explicitly.
- Secured pay-stub PDF generation by authorizing the payroll line and streaming from memory. Removed arbitrary temporary-file downloads, local-path disclosure and full SIN display on PDFs.
- Included inactive employees in T4 generation and prevented overwriting filed/amended slips. T4 and ROE XML remain development previews.
- Patched production dependencies and added regression, database integration and browser verification plus CI.

## Remaining release blockers

1. **Statutory calculation coverage:** implement and verify the full applicable CRA T4127 formulas, including CPP/EI tax credits, enhanced CPP deductions, employment amount, income-dependent personal amounts, provincial surtaxes/health premiums/reductions and exemptions. Confirm CPP age/election treatment and contribution bases. Validate against official reference cases and the CRA calculator. The current corrected engine remains a simplified calculator.
2. **Employment rules and earnings:** vacation accrual/payout, statutory holidays, province-specific overtime, salary proration, commission/mixed earnings and Quebec QPP/QPIP are not implemented. Commission/mixed earnings and partial-period salaries are rejected rather than silently miscalculated. Daily-frequency assumptions and special payments also require review.
3. **Rule data:** the existing seed file contains unverified rates. Do not treat it as an authoritative 2026 dataset or auto-seed it into production. Import reviewed, effective-dated annual rules for each supported jurisdiction. Browser minimum-wage enforcement based on the old unverified constants has been removed.
4. **Filing:** T4 and ROE XML are development previews, not validated filing packages. Validate the required CRA/Service Canada schemas and submission workflows before enabling real filings. T4 pensionable/insurable earnings boxes and ROE lookback/reason details need specialist verification.
5. **Existing database upgrade:** an old migration casts remittance enum values and fails if legacy `PER_PAY_RUN` or `YEARLY` rows remain. Choose approved replacements before that migration. The new integrity migration also fails on duplicate payroll lines/remittance inclusions or multiple active periods; reconcile those records first. Existing data has not been changed or inspected. Historical migration files were preserved to avoid checksum drift.
6. **Operational acceptance:** verify the actual hosting environment, TLS, secret storage/rotation, restricted database access, encrypted backups with a tested restore, retention of payroll/PII, monitoring and incident response. Existing sensitive sample PDFs and historical backup files remain on disk; exclude them from deployment bundles. Access tokens currently use browser local storage, and logout clears the browser token; full session management and immediate server-side logout revocation need further work.

The regression suite uses synthetic rules to verify accounting and application invariants. It does not certify legal deduction amounts. Existing finalized financial records and their historic deduction accuracy have not been audited. Lint still reports advisory warnings for legacy React effects/dependencies and navigation, and the CI workflow itself has not run on a hosted runner in this workspace.

Official verification references: [CRA T4127, effective January 2026](https://www.canada.ca/en/revenue-agency/services/forms-publications/payroll/payroll-deductions-t4127-payroll-deductions-formulas/t4127-jan-122nd-edition-effective-january-1-2026/t4127-jan-payroll-deductions-formulas-computer-programs.html), [July 2026 updates](https://www.canada.ca/en/revenue-agency/services/forms-publications/payroll/payroll-deductions-t4127-payroll-deductions-formulas/t4127-jul-123rd-edition-effective-july-1-2026/t4127-jul-payroll-deductions-formulas.html), and [Payroll Deductions Online Calculator](https://www.canada.ca/en/revenue-agency/services/e-services/digital-services-businesses/payroll-deductions-online-calculator.html).

## Verification performed

- `npm run check`: passed, including both production builds, both TypeScript checks and 10 focused regression tests. ESLint reports 0 errors and 53 advisory warnings; the inherited `set-state-in-effect` rule is explicitly advisory in the config.
- Database integration suite: all 12 tests passed. It covers authentication, registration rollback, active-period concurrency, strict inputs, nonempty hour listings, company and role isolation across payroll resources, temporary-password enforcement, token revocation, stale payroll detection, finalization/payment transitions, PDF authorization, remittance idempotency, inactive employees in T4s, account deactivation and login throttling.
- Chromium browser workflow: passed login, company and employee creation, employee editing, active-period selection, hour entry, immediate payroll readiness and company switching, then visited the payroll history, stubs, employees, remittances, T4 and ROE pages without browser exceptions. Browser testing used local development servers; production builds were checked separately.
- All 17 migrations applied successfully to a new isolated PostgreSQL 16 database. The user's existing database was not touched.
- `npm audit --prefix backend --omit=dev` and `npm audit --prefix frontend`: 0 known vulnerabilities as of this review. This is a dependency advisory check, not a penetration test.

Run instructions and CI configuration are in [README.md](README.md) and [.github/workflows/ci.yml](.github/workflows/ci.yml).

## Admin provisioning and demo seed update

Public workspace signup has been removed. A distinct `PLATFORM_ADMIN` role owns workspace creation; existing `ADMIN` users stay scoped to their workspace. Both `/api/admin/workspaces` and the legacy `/api/auth/register` endpoint require a platform administrator. New workspace administrators must change their temporary password at first login. Workspace users cannot create workspaces or companies.

The local demo seed is documented in [README.md](README.md). It creates three role-specific accounts, two demo companies, five synthetic employees, period totals, shifts, and a gross-only draft earnings preview. It preserves existing records/passwords on reruns and rejects non-local or production targets. It adds no statutory rate data, finalized payroll, or payments, so the live-payroll release blockers above still apply.

All three demo logins were verified against the configured local `engrave_payrole` database. The updated database integration suite passes 13 tests, including admin-only provisioning, duplicate rollback, first-login password changes, cross-role restrictions and seed repeatability.

The two browser workflows also pass, including platform-admin workspace creation, workspace-admin/user restrictions, login routing, absence of public signup, and the existing desktop/mobile payroll workflow. The production frontend build passes in a separate output directory while the local frontend stays running. All three demo logins were also verified through the user's running API on port 3001.

### Employee self-service and payslip history (December 9, 2026)

- Added distinct employee login role linked uniquely to an employee profile. Employees use the shared login and a dedicated portal, with own-record authorization enforced in the API.
- Workspace admins/owners manage employee logins and company-specific staff payslip permissions. Role managers cannot self-grant payslip access. Revocations and inactive accounts/companies are checked on every request.
- Payslip history spans all finalized/paid periods. JSON/PDF endpoints reject unpublished runs and enforce tenant, membership and employee scope. Published payroll details are hidden from staff without payslip permission.
- PDFKit produces branded CAD statements for preview/download without temporary files or SIN exposure. Finalization captures employer/employee identity and rate snapshots for future statements; legacy unsnapshotted records retain their stored amounts and omit historical rate claims.
- Added local employee demo credentials and documented provisioning. The demo seed still creates no finalized payroll, fake tax rules or payments.
- The existing production payroll compliance gate remains required. These application features do not certify statutory calculations or filing formats.

Validation for employee self-service: 10 regression tests, 18 API integration tests and all 3 browser workflows pass. Frontend TypeScript, lint (no errors), backend compilation and the separate production frontend build pass. Browser coverage includes employee provisioning, first-login password change, employee-only history, PDF preview/download, admin permission grants and staff downloads. API coverage also verifies revocation, cross-employee/company/tenant denial, unpublished-run rejection, historical snapshots and former-employee access. The migration and employee demo seed were applied to the configured local database; the employee login and access endpoint were checked through the running API.

### Sample payslip for download testing (December 9, 2026)

The local demo seed now includes one sample payslip for Ava Chen, dated November 15, 2026 (gross CAD 2,324, deductions CAD 424, net CAD 1,900). A separate SAMPLE status keeps it out of real payroll history, overlap checks, YTD, T4, ROE and remittance inputs. It cannot be calculated, finalized or marked paid; production payslip endpoints hide it. Both the UI and PDF label it as illustrative download test data. Existing accounts and payroll records are preserved on seed reruns. The sample was seeded locally and its PDF download was verified through the running employee API.

Sample validation: all 18 API tests pass, including repeatable seeding, sample PDF download, production exclusion, processing rejection and T4 exclusion. The employee portal browser workflow passes with the seeded sample download plus existing employee/staff access checks. Backend build, frontend TypeScript, lint (no errors) and the separate production frontend build pass.

### Ngrok development access (December 11, 2026)

Next.js was rejecting JavaScript requests from the ngrok hostname with HTTP 403, preventing React from activating the login form. Development origins can now be configured with DEV_ALLOWED_ORIGINS in the frontend environment; the current tunnel hostname is set in the ignored frontend/.env.local file. API requests continue through the same-origin /api proxy. The tunnel setup and custom-port configuration are documented in README.md.

Verified on the active HTTPS tunnel: typing in both login fields, employee sign-in, authenticated payslip loading and sample PDF download, with no page errors or failed HTTP requests. The configured origin can load development scripts (200), while an unrelated origin remains blocked (403). Frontend TypeScript, lint (no errors) and the separate production build pass.

### Workspace and user management (December 11, 2026)

Platform admins can edit workspace names/status and remove inactive empty workspaces after exact-name confirmation. Company/payroll records block permanent deletion; deactivation retains the records. Platform-administration organizations are protected, status changes revoke sessions, mutations are audited, and deletion checks lock the organization to prevent concurrent company creation.

Workspace admins can edit staff names/login emails and deactivate/reactivate staff accounts. Inactive members remain visible for restoration. Account and email changes revoke affected sessions; role and tenant restrictions remain enforced. The employee directory now includes an editor for contact, employment and rate fields, with company payroll/HR roles allowed to edit/deactivate/reactivate profiles while read-only roles remain blocked. Employee name changes also update a linked self-service account; employment status stays separate from payslip login access.

Validation: 24 API integration tests, 4 browser workflows and 10 regression tests pass. Backend compilation, frontend TypeScript, lint (no errors) and the separate production frontend build pass. Destructive and account-state tests used a disposable payroll_test database; existing application records were preserved.

### Workspace deactivation feedback (December 11, 2026)

Workspace deactivation blocks administrator, staff and employee logins with a WORKSPACE_INACTIVE response and a clear instruction to contact the platform administrator. Credentials are verified before this status is disclosed; invalid credentials retain the generic error. Existing authenticated requests receive the same reason with HTTP 401, clear the stored session, and return to sign-in with the explanation preserved. Individually disabled accounts receive a separate ACCOUNT_INACTIVE reason. Reactivated workspaces accept fresh logins while previous sessions remain revoked.

Deactivation validation: all 29 API integration tests pass, including disabled-workspace login denial for all three member roles, protected-route/session rejection, invalid-credential handling and fresh logins after reactivation. All five browser workflows pass, including sign-out with the preserved workspace error and the blocked login screen. Backend compilation, frontend TypeScript, lint (no errors) and the separate production frontend build pass. The running API reloaded the authentication changes successfully; no real workspace was deactivated during testing.

### Personal profiles for every role (December 11, 2026)

Added Account menu → My profile for platform admins, workspace admins, workspace users and employees. Each user can edit only their own first/last name, optional birth date/contact number, login email and password. The additive migration preserves known employee birth dates. Employee self-service name/birth-date changes synchronize with their linked employee profile; published payslip snapshots remain unchanged.

Email changes require the current password and a unique normalized address. Password changes verify the current password, enforce the existing password limits, and revoke previous sessions. A fresh session keeps the current browser signed in. Self-service DTOs reject role, workspace, status, user-ID and payroll-field changes; inactive workspaces/accounts and mandatory password changes remain enforced. Personal profile responses are uncached, session metadata omits birth dates/contact numbers, and profile/password audit records omit passwords and personal-field values.

Validation: all 35 API integration tests pass. All six browser workflows pass, including saved personal details, email changes, password changes and session revocation for all four roles, plus the phone layout. Backend compilation, frontend TypeScript, lint (no errors) and the separate production frontend build pass. Tests used a disposable database. The migration was applied locally, and the running API's profile endpoint was verified without changing any real profile.

### Account options verification (December 11, 2026)

Checked the platform admin, workspace admin, workspace user and employee menus and actions. Added browser coverage for all seven company roles: owner, payroll clerk, payroll supervisor, accounts manager, accountant, HR manager and auditor.

- Company responses now include only the signed-in user's own safe membership fields. Navigation and action permissions follow that company membership. Payroll clerks can prepare and calculate payroll; payroll approvers finalize, record payments and generate T4/remittance drafts. Accountants and auditors retain read-only actions. HR managers can manage people, shifts and ROE drafts, and read the active period without requesting restricted payroll data. The API enforces these permissions independently.
- The selected company persists across overview, employees, payroll history and reports. The remittance settings selector lists all assigned companies. Company and report changes cancel stale requests and clear old records/previews.
- The employee directory's Create ROE shortcut selects the correct company and employee and fills the known termination date/reason. The payroll Enter hours action opens the totals tab before scrolling to it.
- Shift edit forms reset their uncontrolled fields when changing the selected record. Cancelling a rejection makes no change. Shift/hour action failures are handled, and expired sessions use the shared sign-in feedback. Editors reset when the selected company or pay period changes.
- Shared account menus, search, password-page navigation, guides, mobile navigation and logout work for all four account types. The mobile home logo closes the drawer, the platform guide explains workspace management, and the employee company selector has an accessible name. Custom remittance dates use one shared field group for advanced and legacy per-run schedules.

Validation: 36 API integration tests and 10 regression tests pass. All nine browser workflows passed across the full suite and the targeted rerun of the corrected payroll/report workflow. That workflow exercises total-hour and shift creation/edit/deletion, approval/rejection cancellation, payroll creation/calculation/finalization, test-payment recording, history search, PDF download, T4 and ROE XML previews, remittance drafts, schedule settings and company switching. Production builds and TypeScript checks pass; lint reports zero errors and 57 advisory warnings. The running API and frontend proxy both return HTTP 200 from readiness checks. Tests used an isolated local database, which was removed afterward; real profiles, credentials and payroll data were preserved.

The existing statutory calculation and filing release blockers above remain in effect. Test-payment recording does not transfer money, T4/ROE XML remains a development preview, and these application checks do not certify payroll compliance.
