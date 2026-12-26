-- AlterTable
ALTER TABLE "CompanyMembership" ADD COLUMN     "canManageRoles" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isOwner" BOOLEAN NOT NULL DEFAULT false;
