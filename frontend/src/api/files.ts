import { uploadWithProgress } from './client';
import { downloadBlob, saveBlob } from './download';

export interface UploadedFile {
  fileId: number;
  originalName: string;
  mime: string;
  size: number;
}

export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'jpg', 'jpeg', 'png'] as const;
export const ATTACHMENT_ERROR_MESSAGE = 'Tệp phải là PDF, DOC, DOCX, XLS, XLSX, JPG hoặc PNG, tối đa 10 MB';

/** Kiểm tra tệp đính kèm phía client (backend vẫn kiểm tra lại theo chữ ký tệp). */
export function validateAttachment(file: { name: string; size: number }): string | null {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  const allowed = (ATTACHMENT_EXTENSIONS as readonly string[]).includes(extension);
  return allowed && file.size <= ATTACHMENT_MAX_BYTES ? null : ATTACHMENT_ERROR_MESSAGE;
}

export function uploadAttachment(file: File, onProgress: (fraction: number) => void): Promise<UploadedFile> {
  const body = new FormData();
  body.append('file', file);
  return uploadWithProgress<UploadedFile>('/files', body, onProgress);
}

/** Tải tệp đính kèm về máy với tên gốc (lấy từ `Content-Disposition`). */
export async function downloadAttachment(fileId: number, fallbackName = 'tep-dinh-kem'): Promise<void> {
  const { blob, fileName } = await downloadBlob(`/files/${fileId}`);
  saveBlob(blob, fileName ?? fallbackName);
}
