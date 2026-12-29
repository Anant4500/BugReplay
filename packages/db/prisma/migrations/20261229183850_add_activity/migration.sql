-- AlterTable
ALTER TABLE "chunks" ADD COLUMN     "activity" SMALLINT[] DEFAULT ARRAY[]::SMALLINT[],
ADD COLUMN     "started_at" TIMESTAMPTZ(3);
