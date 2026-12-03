import type { AppConfig } from '../../config';
import { getDb } from '../../db/connection';
import { audit } from '../../lib/audit';
import { backup, BackupInfo, BackupKind, BackupResult, listBackups } from '../../lib/backup';

type BackupAuditConfig = Pick<AppConfig, 'backupsDir' | 'uploadsDir' | 'backupKeep'>;

/** Ghi audit `BACKUP` (không chứa đường dẫn tuyệt đối — chỉ ADMIN xem được qua API riêng). */
export async function auditBackup(userId: number | null, kind: BackupKind, result: BackupResult): Promise<void> {
  await audit(getDb(), {
    userId,
    action: 'BACKUP',
    entity: 'backup',
    after: { kind, id: result.id, sizeBytes: result.sizeBytes },
  });
}

export function listBackupsView(config: Pick<AppConfig, 'backupsDir'>, kind?: BackupKind): BackupInfo[] {
  return listBackups(config, kind);
}

/** Sao lưu ngay theo yêu cầu của ADMIN. */
export async function createManualBackup(config: BackupAuditConfig, userId: number): Promise<BackupInfo> {
  const result = await backup(config, { kind: 'MANUAL' });
  await auditBackup(userId, 'MANUAL', result);
  const created = listBackups(config, 'MANUAL').find((b) => b.name === result.id);
  return created ?? { name: result.id, kind: 'MANUAL', sizeBytes: result.sizeBytes, createdAt: new Date().toISOString(), importJobId: null };
}
