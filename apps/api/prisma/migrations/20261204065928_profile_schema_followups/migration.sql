-- DropForeignKey
ALTER TABLE "module_ownership_history" DROP CONSTRAINT "module_ownership_history_newOwnerId_fkey";

-- AlterTable
ALTER TABLE "module_ownership_history" ALTER COLUMN "newOwnerId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "name" TEXT;

-- AddForeignKey
ALTER TABLE "module_ownership_history" ADD CONSTRAINT "module_ownership_history_newOwnerId_fkey" FOREIGN KEY ("newOwnerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
