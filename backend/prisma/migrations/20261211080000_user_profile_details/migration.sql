ALTER TABLE "User" ADD COLUMN "dateOfBirth" DATE;
ALTER TABLE "User" ADD COLUMN "contactNumber" TEXT;

-- Preserve known birth dates for employee logins within the same workspace.
UPDATE "User" AS u SET "dateOfBirth" = e."dateOfBirth"::date
FROM "Employee" AS e JOIN "Company" AS c ON c.id = e."companyId"
WHERE e."userId" = u.id AND c."organizationId" = u."organizationId"
  AND e."dateOfBirth" IS NOT NULL;
