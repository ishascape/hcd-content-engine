import type { Store } from "../db/store";

export async function audit(store: Store, actor: string, action: string, entity: string, entityId: string, details?: Record<string, unknown>) {
  await store.insert("audit_events", { actor, action, entity, entityId, details });
}
