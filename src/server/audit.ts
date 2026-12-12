import type { Tx } from "./db";

export const audit = (
  tx: Tx,
  entry: { organizationId?: string | null; actorId?: string | null; action: string; message: string },
) => tx.auditLog.create({ data: entry });
