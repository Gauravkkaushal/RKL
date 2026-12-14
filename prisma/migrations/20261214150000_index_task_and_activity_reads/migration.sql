BEGIN;

CREATE INDEX "Task_organizationId_createdAt_id_idx" ON "Task"("organizationId", "createdAt", "id");
CREATE INDEX "Task_organizationId_assigneeId_createdAt_id_idx" ON "Task"("organizationId", "assigneeId", "createdAt", "id");
CREATE INDEX "AuditLog_organizationId_createdAt_id_idx" ON "AuditLog"("organizationId", "createdAt", "id");

DROP INDEX "Task_organizationId_assigneeId_idx";
DROP INDEX "AuditLog_organizationId_createdAt_idx";

COMMIT;
