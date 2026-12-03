-- AlterTable
ALTER TABLE "Ticket" ADD COLUMN "task_details" TEXT;

-- Backfill: existing tickets stored the "Task Description" as a custom field.
UPDATE "Ticket"
SET "task_details" = "fields"->>'task_description'
WHERE "fields" IS NOT NULL AND "fields" ? 'task_description';

UPDATE "Ticket"
SET "fields" = "fields" - 'task_description'
WHERE "fields" IS NOT NULL AND "fields" ? 'task_description';
