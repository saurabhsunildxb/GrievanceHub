-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "GrievanceCategory" ADD VALUE 'RFI_INSPECTION_DELAY';
ALTER TYPE "GrievanceCategory" ADD VALUE 'DRAWING_APPROVAL_DELAY';
ALTER TYPE "GrievanceCategory" ADD VALUE 'LAND_SITE_HINDRANCE';
ALTER TYPE "GrievanceCategory" ADD VALUE 'UTILITY_SHIFTING';
ALTER TYPE "GrievanceCategory" ADD VALUE 'EXTENSION_OF_TIME';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "GrievanceStatus" ADD VALUE 'UNDER_REVIEW';
ALTER TYPE "GrievanceStatus" ADD VALUE 'AWAITING_CONTRACTOR';
ALTER TYPE "GrievanceStatus" ADD VALUE 'REOPENED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "HistoryAction" ADD VALUE 'INFO_REQUESTED';
ALTER TYPE "HistoryAction" ADD VALUE 'INFO_PROVIDED';
ALTER TYPE "HistoryAction" ADD VALUE 'ACCEPTED';
ALTER TYPE "HistoryAction" ADD VALUE 'DISPUTED';
ALTER TYPE "HistoryAction" ADD VALUE 'REOPENED';
ALTER TYPE "HistoryAction" ADD VALUE 'AUTO_CLOSED';

-- AlterTable
ALTER TABLE "Grievance" ADD COLUMN     "attachments" JSONB DEFAULT '[]',
ADD COLUMN     "disputeReason" TEXT,
ADD COLUMN     "disputedAt" TIMESTAMPTZ(3),
ADD COLUMN     "reopenedAt" TIMESTAMPTZ(3),
ADD COLUMN     "resolutionDeadline" TIMESTAMPTZ(3);

