export async function logAudit(db, { actorId = null, action, entity, entityId = null, details = {}, ip = null }) {
  await db.query(
    `INSERT INTO audit_logs (actor_id, action, entity, entity_id, details, ip)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
    [actorId, action, entity, entityId === null ? null : String(entityId), JSON.stringify(details || {}), ip]
  );
}
