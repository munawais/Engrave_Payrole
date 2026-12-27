# Engrave Payrole

NestJS/PostgreSQL API and Next.js frontend. Node.js 22+ and PostgreSQL 16 are supported by the verification setup.

The application is suitable for further staging evaluation. **Live payroll is not yet certified for production.** See [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) before handling real payroll.

## Install and run

1. Run `npm ci --prefix backend` and `npm ci --prefix frontend`.
2. Copy `backend/.env.example` to `backend/.env`, configure a PostgreSQL database, and generate a strong JWT secret. Never commit secrets. The existing local `.env` was preserved.
3. Back up any existing database and review pending migrations before running `npm --prefix backend run db:deploy`. Do not run migrations against a production database without reviewing the existing data.
4. For local demo data, run `npm --prefix backend run db:seed`.
5. Run `npm --prefix backend run start:dev` and `npm --prefix frontend run dev -- --webpack`. Open http://localhost:3000.

Browser requests use `/api` on the frontend origin. Next proxies them to `API_BASE_URL` (default `http://127.0.0.1:3001`). Set that environment variable **before** building for another environment.

## Local development through ngrok

Expose the **frontend** port with ngrok; the frontend forwards `/api` to the local backend. A second backend tunnel is unnecessary.

1. Add your ngrok hostname to `frontend/.env.local`, for example `DEV_ALLOWED_ORIGINS=your-tunnel.ngrok-free.app`. Use only hostnames, separated by commas. Update this value when the tunnel address changes. Next.js reloads this file during development; restart the frontend if a configuration change is not picked up.
2. Keep `API_BASE_URL` pointed at the backend's actual local address. Its default is `http://127.0.0.1:3001`. If you start the API on port 3000, set `API_BASE_URL=http://127.0.0.1:3000` in the frontend environment. Shell environment variables take precedence over `.env` files.
3. For a frontend running on port 4000, run `ngrok http 4000`, then open its HTTPS address. Refresh the page after updating the allowed hostname.

Next.js rejects unconfigured origins for development scripts and WebSockets. A rejected script prevents the login page from becoming interactive. You can check API connectivity at `/api/ready` on the frontend or tunnel URL; it should return `{"status":"ok"}`. Browser API requests stay on the same HTTPS origin, so backend CORS does not need a wildcard or a separate public backend address.

## Workspace access and local demo accounts

Public signup is disabled. `/register` redirects into the authenticated admin area. Only a **platform admin** (`PLATFORM_ADMIN`) can create a workspace at `/admin/workspaces`; both the new API and the legacy registration API enforce this on the server. Existing `ADMIN` users remain workspace administrators and do not gain platform privileges.

Run `npm --prefix backend run db:seed` after migrations to create these local demo accounts:

| Access | Email | Initial password |
| --- | --- | --- |
| Platform admin | `admin@engrave.local` | `EngraveAdmin!2026` |
| Workspace admin | `workspace.admin@engrave.local` | `WorkspaceAdmin!2026` |
| Workspace user | `workspace.user@engrave.local` | `WorkspaceUser!2026` |
| Employee (Ava Chen) | `employee@engrave.local` | `Employee!2026` |

The platform admin lands in the workspace-management console. The workspace admin owns both demo companies and can manage their members and company settings. The workspace user is a payroll clerk in Lavender Studio only: they can work with employees, hours and payroll drafts, and cannot create workspaces, create companies or finalize payroll.

The seed creates an Engrave Demo Workspace, two companies, five synthetic employee profiles, period totals, daily shifts, a gross-only draft payroll preview and one sample payslip for download testing. It does not create statutory tax rules, finalized payroll or payments. It is limited to local, non-production databases and preserves existing records and changed passwords on reruns. The listed passwords apply to newly seeded accounts; seeding does not reset an existing account's password.

Administrators created through the workspace form must change their temporary password at first sign-in. All four demo logins can be used immediately. There is no public path to promote an account to platform admin.

To provision your actual platform administrator using `ADMIN_EMAIL` and `ADMIN_PASSWORD`, follow [Platform admin provisioning](backend/prisma/ADMIN.md). Its dedicated command previews the target database, creates only the admin account, and preserves existing accounts and credentials.

For a separate sample workspace in a hosted database that already contains customer data, follow [Hosted sample workspace](backend/prisma/SAMPLE_WORKSPACE.md). Its dedicated preview/apply command creates one customer login, four employee profiles and twelve explicitly SAMPLE payslips, reuses or privately provisions a platform admin, and preserves existing records and passwords. Production sample visibility is enabled only for explicitly configured workspace IDs.

## Workspace, user and employee management

The platform-admin workspace list provides **Edit** and **Remove** actions. Edit changes the name and active status. Inactive workspaces block every workspace administrator, workspace user and employee from signing in. Valid credentials receive “Your workspace has been deactivated. Please contact the platform administrator.” Existing sessions are rejected on their next API request and return to sign-in with the same explanation. Reactivation allows fresh logins; old sessions stay revoked. Remove permanently deletes an inactive, empty workspace only after the exact name is entered. Workspaces containing company/payroll records can be deactivated while their records are retained. Platform-administration organizations are protected from these actions, and changes are audited.

Workspace admins manage staff under **Settings → Company members**. They can edit a workspace user's name/login email and activate or deactivate the account. Inactive users remain visible for reactivation. Account deactivation blocks sign-in; reactivation requires a fresh login. Owner/admin accounts cannot be disabled from the staff controls. Employee login emails and sign-in access are managed separately in the employee self-service section.

Workspace admins and company payroll/HR staff can use **Employees** to edit employee profiles, deactivate employment with a date/reason, and reactivate employees. Read-only roles cannot modify employees, and company membership restrictions are enforced by the API. Employment status and employee portal access are separate: former employees can retain payslip access until an administrator revokes their login access.

## My profile

Every signed-in role can open **Account menu → My profile** to edit their first/last name, optional date of birth, optional contact number, login email and password. Birth dates must be valid dates from 1900 through today; contact numbers accept common formatting with 7–15 digits.

Changing the login email requires the current password and a unique email address. Password changes require the current password and at least 12 characters. Both changes revoke previous sessions and issue a fresh session for the current browser. Basic profile changes keep other sessions active. Role, workspace membership, account status and payroll fields cannot be changed through this page.

Employee self-service name and birth-date changes also update the linked employee profile. Published payslip snapshots retain their recorded identity. Profile responses use `Cache-Control: no-store`; birth dates and contact numbers are not included in the session data saved in browser storage. Profile audit events record changed field names without storing passwords or personal-field values.

## Employee logins and payslip downloads

Everyone signs in at `/`. Employee accounts are sent to `/employee/payslips`; workspace staff use `/dashboard/pay-stubs` for payslip history.

As a workspace admin, select a company and open **Settings → Company members**:

- **Create employee login** links a unique login email to an existing employee profile. Share the temporary password securely. On first sign-in, the employee must change it.
- **View and download payslips** grants a workspace staff member access to that company’s published payslips. Admins/owners always have access. Other staff start without it; delegated role managers cannot grant this permission.
- Employee access can be revoked/restored from the employee table. Revocation takes effect on the next API request, including PDF downloads. Former employees may retain their historical access while their login and membership remain active.

The payslip archive includes **FINALIZED** and **PAID** payroll across all pay periods, with company/year filters, search, PDF preview and PDF download. Draft/calculated runs stay in payroll preparation. Employee accounts cannot view other employees or company payroll administration. Published payroll detail endpoints also enforce the staff payslip permission.

Newly finalized payroll captures the employee’s name, number, province, pay type/rate and employer identity for historical statements. Older payroll retains its stored amounts; profiles without a historical snapshot use current names but do not invent a historical pay rate. Payslip responses are private and uncached, and PDFs do not contain SINs.

The seed provides an employee login linked to Ava Chen, but deliberately leaves payroll as a draft. It also includes one clearly labeled **Sample** payslip for Ava Chen (November 1–14, 2026; net CAD 1,900) so `employee@engrave.local` can test PDF preview/download immediately. This sample uses a separate `SAMPLE` status, cannot be processed as payroll, and is excluded from payroll history, year-to-date calculations and statutory reports. Sample downloads are unavailable in production.

## Verification

- `npm run check`: frontend lint, both TypeScript checks, backend regression tests, and both production builds. Lint currently retains advisory React effect/dependency and navigation warnings; it has no errors.
- Set `TEST_DATABASE_URL` to a disposable PostgreSQL database whose name starts with `payroll_test`, apply migrations using `DATABASE_URL` pointing at that same database, and run `npm run test:integration`.
- Run `npx --prefix frontend playwright install chromium`, then `npm --prefix frontend run test:e2e` with `TEST_DATABASE_URL` set. Browser tests start their own API on port 3302 and frontend on port 3300.
- Run `npm audit --prefix backend --omit=dev` and `npm audit --prefix frontend` to check dependency advisories.

Integration and browser tests create and remove their own synthetic data. They explicitly reject database names outside the `payroll_test` prefix. Never point them at production. CI runs these checks against a fresh PostgreSQL service.

## Production processes

Run `npm run build`, deploy the backend `dist`, Prisma schema/migrations and installed production dependencies, and start with `npm --prefix backend run start:prod`. Run the frontend with `npm --prefix frontend start`; a standalone build is also emitted. Provide `NODE_ENV=production`, database credentials, the JWT secret, and the correct frontend origin in `CORS_ORIGIN` (comma-separated when necessary).

Use `/api/health` for liveness and `/api/ready` for database readiness. Terminate TLS at the deployment proxy. The API installs security headers, limits request rates, validates DTOs, closes database connections on shutdown, and scopes payroll resources to active company memberships.

Temporary passwords must be changed before accessing payroll. Changing a password invalidates previously issued tokens. Company owners manage company settings; clerks enter payroll, while owners, supervisors and accounts managers can finalize or record payments. Auditor access is read-only. Employee self-service accounts can access only their own published payslips.

The `mark-paid` endpoints record payments made elsewhere. They do not transfer money. Production rejects the `TEST` payment method. `PAYROLL_COMPLIANCE_VERIFIED` defaults to false; do not enable it just to bypass the live-payroll gate.
