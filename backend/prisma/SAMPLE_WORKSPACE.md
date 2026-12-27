# Hosted sample workspace

This creates one isolated sample customer workspace in an existing database: four employee profiles, three biweekly SAMPLE payroll periods, and twelve sample payslips. There is one customer/workspace-admin login. An active existing platform administrator is reused by email, or a new platform administrator is created with a private password. Employee login accounts are not created.

The periods are November 1–14, November 15–28, and November 29–December 12, 2026, paid on November 15, November 29, and December 13 respectively. Every amount is illustrative, not a statutory calculation or actual payment. Records retain `SAMPLE` status, and remain excluded from financial totals, YTD, remittances and T4 inputs. Calculation, finalization and payment actions remain blocked for samples. Keep `PAYROLL_COMPLIANCE_VERIFIED=false`.

The command only creates missing records under its own stable sample IDs. It never updates or deletes existing rows, resets passwords, promotes existing users, seeds tax rates, or marks payroll finalized/paid. An email/ID conflict aborts the transaction. Repeating the same seed key preserves existing credentials and records.

## Prepare

1. Take a current backup or database snapshot before any manual write to an existing production database.
2. Commit and deploy the sample-workspace code to the backend and frontend.
3. Get the **direct**, password-authenticated PostgreSQL URL from your provider. For Neon, open the database's **Open in Neon → Connect** screen and turn connection pooling off. Keep all SSL parameters.
4. From the backend directory, create the private configuration file:

   ```bash
   cp prisma/sample-seed.env.example .env.sample-seed.local
   ```

5. Edit `.env.sample-seed.local`. It is ignored by Git. Set:

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | Your direct PostgreSQL connection URL |
   | `SAMPLE_DATABASE_HOST` | The exact hostname in that URL |
   | `SAMPLE_DATABASE_NAME` | The exact database name in that URL, often `neondb` |
   | `SAMPLE_SEED_KEY` | Keep `demo-v1` for repeatable runs of the same sample workspace |
   | `ADMIN_EMAIL` | Your private platform-admin email; an active existing platform admin is reused |
   | `ADMIN_PASSWORD` | A unique private password of 16+ characters if creating a new platform admin; leave empty when reusing one |
   | `SAMPLE_CUSTOMER_EMAIL` | A distinct login email for the sample customer |
   | `SAMPLE_CUSTOMER_PASSWORD` | A unique private password of 16+ characters for the new customer |

   Generate temporary passwords locally with `openssl rand -hex 24`. Save each password privately; the seed does not print passwords. A new platform-admin login can manage real workspaces, so keep that credential private.

6. Install dependencies and generate Prisma Client:

   ```bash
   npm ci
   npx prisma generate
   ```

The database must already have the repository's existing migrations applied. This feature adds no schema migration. The existing `db:seed` command remains local-only; use `db:seed:sample` for this workflow.

To create only your actual platform administrator, follow [Platform admin provisioning](ADMIN.md). The sample seed also continues to accept the older `SAMPLE_ADMIN_EMAIL` and `SAMPLE_ADMIN_PASSWORD` names.

## Preview and apply

From `backend`, preview the exact database hostname, database name, account emails, workspace ID, employee names and pay periods:

```bash
npm run db:seed:sample
```

Preview does not open a database connection or write records. After reviewing the target and sample records, apply them once:

```bash
npm run db:seed:sample -- --apply
```

The write uses one transaction and reports whether each account was created or reused. A newly created account must change its temporary password at first login. Existing accounts retain their current passwords and activation state.

## Show the samples on Vercel

The preview and successful seed print a workspace ID. Add that exact ID to the backend project's **Production** environment variable:

```text
SAMPLE_WORKSPACE_IDS=WORKSPACE-ID-PRINTED-BY-THE-SEED
```

If the variable already contains other sample workspace IDs, append this ID separated by a comma. Redeploy the backend after saving the variable.

Sign in as the sample customer, change the temporary password, and select **Engrave On Sample Company (SAMPLE)**. Open **Payroll history** for the three labeled sample periods and **Payslip history** for all twelve illustrative statements. Each of the four employee profiles has three statements. PDF downloads carry SAMPLE labels.

The default payroll-preparation list continues to exclude samples. The history page explicitly requests samples, and Production only returns them for the workspace IDs configured above. Existing workspaces remain excluded unless explicitly added. To hide these sample statements again, remove their workspace ID from the variable and redeploy; no records need to be deleted.

Run this command manually from a trusted local terminal. Do not add it to Vercel's build command or application startup.
