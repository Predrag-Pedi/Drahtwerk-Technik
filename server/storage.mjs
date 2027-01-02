export const companyStorageLimit = 500 * 1024 * 1024;
export function companyStorageBytes(db, companyId) {
  return db.prepare(`SELECT
    (SELECT COALESCE(SUM(length(CAST(data AS BLOB))),0) FROM recycle WHERE company_id=?) +
    (SELECT COALESCE(SUM(length(f.bytes)),0) FROM recycle_files f JOIN recycle r ON f.token=r.token WHERE r.company_id=?) +
    (SELECT COALESCE(SUM(length(pdf)),0) FROM proof_files WHERE company_id=?) +
    (SELECT COALESCE(SUM(length(image)),0) FROM proof_images WHERE company_id=?) +
    (SELECT COALESCE(SUM(length(CAST(data AS BLOB))),0) FROM records WHERE company_id=?) +
    (SELECT COALESCE(SUM(length(CAST(data AS BLOB))),0) FROM workshop_templates WHERE company_id=?) +
    (SELECT COALESCE(SUM(length(bytes)),0) FROM workshop_files WHERE company_id=?) + (SELECT COALESCE(SUM(bytes),0) FROM catalog_heads WHERE company_id=?) +
    (SELECT COALESCE(SUM(bytes),0) FROM vsas_connections WHERE company_id=?) AS bytes
  `).get(companyId, companyId, companyId, companyId, companyId, companyId, companyId, companyId, companyId).bytes;
}
