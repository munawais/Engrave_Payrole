# Provision the actual platform administrator

Use `ADMIN_EMAIL` and `ADMIN_PASSWORD` to provision a real `PLATFORM_ADMIN` account independently of sample data. An existing active platform admin is reused without changing its password. An email belonging to any other role or an inactive account is rejected. New administrators must change their temporary password at first login.

The account can be provisioned automatically during a Vercel Production deployment or manually using the commands below. Server startup does not change administrator accounts.

## Automatic Vercel deployment

`backend/vercel.json` installs build dependencies and selects `npm run build:vercel`. This compiles the backend first, then performs database setup only when Vercel sets `VERCEL_ENV=production`. Preview and local builds skip database setup.

Use the backend project's existing **Production** environment variables:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | The application's PostgreSQL connection URL |
| `DATABASE_URL_UNPOOLED` | The direct connection URL for the same database/branch when using Neon pooling; the Neon integration normally supplies it |
| `ADMIN_EMAIL` | Your private platform-admin login email |
| `ADMIN_PASSWORD` | A private temporary password of 16+ characters when creating a new administrator |

The deployment applies pending migrations using the direct connection and creates the administrator if the email is unused. An existing active platform admin is preserved, including its current password. After the first administrator has been created, `ADMIN_PASSWORD` can be removed; keep `ADMIN_EMAIL` so later deployments can verify that account.

Push the configuration to `main` and deploy that commit to Production. No private local `.env` file is needed in Vercel. Ensure access to system environment variables is enabled so `VERCEL_ENV` is available. The build log reports migration progress and whether the account was created or preserved, without printing passwords.

Take a current database backup before the first automatic migration. Review later migrations before releasing them; schema changes can complete before a later deployment stage fails, so changes must remain compatible with the currently serving code. A migration or provisioning failure stops this build. Existing tables without compatible migration history require a reviewed migration/baseline rather than an automatic reset.

Automatic deployment setup does not seed sample customers, employees or payroll. Continue using the separate sample-workspace command for those records.

## Private local environment file

From `backend`:

```bash
cp prisma/admin.env.example .env.admin.local
```

Edit `.env.admin.local` and set:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Your direct PostgreSQL connection URL, retaining SSL parameters |
| `ADMIN_EMAIL` | Your private administrator login email |
| `ADMIN_PASSWORD` | A unique private password of at least 16 characters for a new account |

Generate a temporary password locally with `openssl rand -hex 24`. The private file is ignored by Git. The command never prints its password or database URL.

Install dependencies if needed, then preview the database hostname, database name and admin email:

```bash
npm ci
npx prisma generate
npm run db:admin
```

Review the target database. Before writing to an existing production database, take a current backup or snapshot. The database also needs the application's tables and migrations; configuring Vercel environment variables does not create them.

Check migration status using the same private database URL:

```bash
npm run db:production:status
```

The status command is read-only. It can exit with code 1 when migrations are pending. Review the reported migration names before applying them. If it reports failed/divergent history, or an existing nonempty database without migration history, resolve that history before proceeding; do not reset a database containing customer records.

Apply the reviewed pending migrations, then check status again:

```bash
npm run db:production:migrate
npm run db:production:status
```

Then provision the administrator once:

```bash
npm run db:admin -- --apply
```

Sign in at the deployed frontend using `ADMIN_EMAIL` and the temporary password, then change the password. The platform admin can manage workspaces at `/admin/workspaces`. The command creates no customers, employee profiles, or payroll records.

## Other environment sources

The same variables are documented in `backend/.env.example`. To load an existing environment file explicitly, run:

```bash
node --env-file=.env prisma/provision-admin.cjs
node --env-file=.env prisma/provision-admin.cjs --apply
```

If the variables are already supplied by a trusted command environment, invoke `node prisma/provision-admin.cjs` and then `node prisma/provision-admin.cjs --apply` directly. Credentials configured in Vercel are available to commands running in that Vercel environment; they are not automatically available in your local terminal.

## Using the actual admin with the sample workspace

The sample seed also accepts `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Set `ADMIN_EMAIL` in `.env.sample-seed.local` to the real platform-admin email provisioned above. Leave `ADMIN_PASSWORD` empty there when reusing that account. The sample seed preserves the actual administrator's current password.

The older `SAMPLE_ADMIN_EMAIL` and `SAMPLE_ADMIN_PASSWORD` names remain supported. If both sets are present, the explicit `SAMPLE_ADMIN_*` values take precedence.
