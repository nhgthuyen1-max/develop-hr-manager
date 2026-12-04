import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import type { Kysely, Transaction } from 'kysely';
import multer from 'multer';
import { getDb } from '../db/connection';
import type { Database } from '../db/schema';
import type { AppConfig } from '../config';
import { badRequest } from './errors';
import { isGateOpen } from './write-gate';

export type FileKind = 'PHOTO' | 'ATTACHMENT';
/** Khu lưu trên đĩa: thêm `LIBRARY` (thư viện dùng chung, bảng `library_files`, không nằm trong bảng `files`). */
export type StorageKind = FileKind | 'LIBRARY';
type Signature = 'pdf' | 'ole' | 'zip' | 'jpg' | 'png';

export const MB = 1024 * 1024;
export const PHOTO_MAX_BYTES = 2 * MB;
export const ATTACHMENT_MAX_BYTES = 10 * MB;
/** Tệp tải lên mà không gắn vào bản ghi sau chừng này thì bị dọn (US-09). */
export const ORPHAN_MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface TypeRule {
  signature: Signature;
  mime: string;
}

const TYPE_RULES: Record<string, TypeRule> = {
  pdf: { signature: 'pdf', mime: 'application/pdf' },
  doc: { signature: 'ole', mime: 'application/msword' },
  docx: { signature: 'zip', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  xls: { signature: 'ole', mime: 'application/vnd.ms-excel' },
  xlsx: { signature: 'zip', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  jpg: { signature: 'jpg', mime: 'image/jpeg' },
  jpeg: { signature: 'jpg', mime: 'image/jpeg' },
  png: { signature: 'png', mime: 'image/png' },
};

const KIND_RULES: Record<StorageKind, { extensions: string[]; maxBytes: number; label: string }> = {
  PHOTO: { extensions: ['jpg', 'jpeg', 'png'], maxBytes: PHOTO_MAX_BYTES, label: 'JPG, PNG' },
  ATTACHMENT: {
    extensions: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'jpg', 'jpeg', 'png'],
    maxBytes: ATTACHMENT_MAX_BYTES,
    label: 'PDF, DOC, DOCX, XLS, XLSX, JPG, PNG',
  },
  LIBRARY: {
    extensions: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'jpg', 'jpeg', 'png'],
    maxBytes: ATTACHMENT_MAX_BYTES,
    label: 'PDF, DOC, DOCX, XLS, XLSX, JPG, PNG',
  },
};

const SIGNATURES: Record<Signature, number[]> = {
  pdf: [0x25, 0x50, 0x44, 0x46, 0x2d], // %PDF-
  ole: [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1],
  zip: [0x50, 0x4b, 0x03, 0x04],
  jpg: [0xff, 0xd8, 0xff],
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
};

const hasSignature = (buffer: Buffer, signature: Signature): boolean =>
  SIGNATURES[signature].every((byte, i) => buffer[i] === byte);

export interface UploadedFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}

export interface ValidatedUpload {
  originalName: string;
  mime: string;
  size: number;
}

/** Tên gốc để hiển thị: bỏ đường dẫn và ký tự điều khiển; giữ nguyên tiếng Việt. */
export function cleanOriginalName(name: string): string {
  // eslint-disable-next-line no-control-regex
  return path.basename(name.replace(/\\/g, '/')).replace(/[\u0000-\u001f\u007f]/g, '').trim();
}

/** Kiểm tra phần mở rộng, kích thước và chữ ký tệp (không tin mimetype do trình duyệt gửi). */
export function validateUpload(file: UploadedFile | undefined, kind: StorageKind): ValidatedUpload {
  const rule = KIND_RULES[kind];
  if (!file) throw badRequest('Chưa chọn tệp', { file: 'Chưa chọn tệp' });
  const originalName = cleanOriginalName(file.originalname);
  const extension = path.extname(originalName).slice(1).toLowerCase();
  if (!originalName || originalName.length > 255) throw badRequest('Tên tệp không hợp lệ', { file: 'Tên tệp không hợp lệ' });
  if (!rule.extensions.includes(extension)) {
    throw badRequest(`Chỉ nhận tệp ${rule.label}`, { file: `Chỉ nhận tệp ${rule.label}` });
  }
  if (file.size === 0) throw badRequest('Tệp rỗng', { file: 'Tệp rỗng' });
  if (file.size > rule.maxBytes) {
    const message = `Tệp vượt quá ${rule.maxBytes / MB} MB`;
    throw badRequest(message, { file: message });
  }
  const { signature, mime } = TYPE_RULES[extension];
  if (!hasSignature(file.buffer, signature)) {
    const message = 'Nội dung tệp không khớp với phần mở rộng';
    throw badRequest(message, { file: message });
  }
  return { originalName, mime, size: file.size };
}

/** Middleware multer (bộ nhớ) cho đúng 1 tệp ở trường `file`; lỗi multer → 400 tiếng Việt. */
export function singleFileUpload(kind: StorageKind): RequestHandler {
  const maxBytes = KIND_RULES[kind].maxBytes;
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1, fields: 5 },
    defParamCharset: 'utf8', // tên tệp tiếng Việt
  }).single('file');
  return (req, res, next) => {
    upload(req, res, (err: unknown) => {
      if (!err) return next();
      const code = (err as { code?: string }).code;
      const message = code === 'LIMIT_FILE_SIZE' ? `Tệp vượt quá ${maxBytes / MB} MB` : 'Tệp tải lên không hợp lệ';
      next(badRequest(message, { file: message }));
    });
  };
}

const SUB_DIRS: Record<StorageKind, string> = { PHOTO: 'photos', ATTACHMENT: 'files', LIBRARY: 'library' };
const subDir = (kind: StorageKind): string => SUB_DIRS[kind];

/** Đường dẫn tuyệt đối của tệp trên đĩa (tên = UUID, không phần mở rộng, nằm ngoài thư mục web). */
export function storedPath(config: Pick<AppConfig, 'uploadsDir'>, kind: StorageKind, uuid: string): string {
  return path.join(config.uploadsDir, subDir(kind), uuid);
}

/** Ghi tệp lên đĩa và trả uuid; người gọi chèn dòng `files` rồi xóa tệp nếu việc đó lỗi. */
export function writeStoredFile(config: Pick<AppConfig, 'uploadsDir'>, kind: StorageKind, buffer: Buffer): string {
  const uuid = randomUUID();
  const target = storedPath(config, kind, uuid);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, buffer, { flag: 'wx' });
  return uuid;
}

export function removeStoredFile(config: Pick<AppConfig, 'uploadsDir'>, kind: StorageKind, uuid: string): void {
  fs.rmSync(storedPath(config, kind, uuid), { force: true });
}

export interface FileRecord {
  id: number;
  uuid: string;
  original_name: string;
  mime: string;
  size: number;
  kind: StorageKind;
}

export async function insertFileRow(
  db: Kysely<Database> | Transaction<Database>,
  upload: ValidatedUpload,
  kind: FileKind,
  uuid: string,
  userId: number,
): Promise<number> {
  const row = await db
    .insertInto('files')
    .values({ uuid, original_name: upload.originalName, mime: upload.mime, size: upload.size, kind, created_by: userId })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

export interface CleanupResult {
  orphanFiles: number;
  importDirs: number;
  /** true: cổng ghi đang đóng (nhập/khôi phục) nên chưa dọn gì. */
  deferred?: boolean;
}

/**
 * Dọn tệp tạm: tệp đính kèm chưa gắn bản ghi quá 24 giờ, và thư mục phiên nhập `imports/<uuid>`
 * quá 24 giờ (PLAN 5.2). `now` truyền vào để test giả lập thời gian.
 */
export async function cleanupTemporaryFiles(
  config: Pick<AppConfig, 'uploadsDir' | 'importsDir'>,
  now: number = Date.now(),
): Promise<CleanupResult> {
  if (!isGateOpen()) return { orphanFiles: 0, importDirs: 0, deferred: true };
  const cutoff = now - ORPHAN_MAX_AGE_MS;
  const orphans = await getDb()
    .selectFrom('files')
    .select(['id', 'uuid'])
    .where('kind', '=', 'ATTACHMENT')
    .where('record_id', 'is', null)
    .where('created_at', '<', new Date(cutoff).toISOString())
    .execute();
  for (const orphan of orphans) {
    removeStoredFile(config, 'ATTACHMENT', orphan.uuid);
    await getDb().deleteFrom('files').where('id', '=', orphan.id).execute();
  }

  let importDirs = 0;
  if (fs.existsSync(config.importsDir)) {
    for (const entry of fs.readdirSync(config.importsDir, { withFileTypes: true })) {
      const full = path.join(config.importsDir, entry.name);
      if (entry.isDirectory() && fs.statSync(full).mtimeMs < cutoff) {
        fs.rmSync(full, { recursive: true, force: true });
        importDirs += 1;
      }
    }
  }
  return { orphanFiles: orphans.length, importDirs };
}
