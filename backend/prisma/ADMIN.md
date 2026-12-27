# Provision the actual platform administrator

Use `ADMIN_EMAIL` and `ADMIN_PASSWORD` to provision a real `PLATFORM_ADMIN` account independently of sample data. An existing active platform admin is reused without changing its password. An email belonging to any other role or an inactive account is rejected. New administrators must change their temporary password at first login.

This is a manual command. Setting the environment variables alone does not create an account, and the command is not run during Vercel builds or server startup.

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

Review the target database. Before writing to an existing production database, take a current backup or snapshot. Apply once:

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
