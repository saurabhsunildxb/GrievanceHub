-- AlterEnum
ALTER TYPE "GrievanceStatus" ADD VALUE 'BREACHED';

-- AlterEnum
ALTER TYPE "HistoryAction" ADD VALUE 'BREACHED';

-- AlterTable
ALTER TABLE "Grievance" ADD COLUMN     "acknowledgementDeadline" TIMESTAMPTZ(3),
ADD COLUMN     "linkedGrievanceId" TEXT;

-- AlterTable
ALTER TABLE "InternalNote" ADD COLUMN     "attachments" JSONB DEFAULT '[]';

-- AddForeignKey
ALTER TABLE "Grievance" ADD CONSTRAINT "Grievance_linkedGrievanceId_fkey" FOREIGN KEY ("linkedGrievanceId") REFERENCES "Grievance"("id") ON DELETE SET NULL ON UPDATE CASCADE;

