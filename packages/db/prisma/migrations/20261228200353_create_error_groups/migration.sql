-- CreateEnum
CREATE TYPE "error_status" AS ENUM ('open', 'resolved', 'ignored');

-- CreateTable
CREATE TABLE "error_groups" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "stack" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "status" "error_status" NOT NULL DEFAULT 'open',
    "first_seen_at" TIMESTAMPTZ(3) NOT NULL,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "error_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "error_events" (
    "session_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "group_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "error_events_pkey" PRIMARY KEY ("session_id","seq","position")
);

-- CreateIndex
CREATE INDEX "error_groups_project_id_last_seen_at_id_idx" ON "error_groups"("project_id", "last_seen_at" DESC, "id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "error_groups_project_id_fingerprint_key" ON "error_groups"("project_id", "fingerprint");

-- CreateIndex
CREATE INDEX "error_events_group_id_received_at_idx" ON "error_events"("group_id", "received_at" DESC);

-- AddForeignKey
ALTER TABLE "error_groups" ADD CONSTRAINT "error_groups_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "error_events" ADD CONSTRAINT "error_events_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "error_events" ADD CONSTRAINT "error_events_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "error_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;
