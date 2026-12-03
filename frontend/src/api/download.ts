import { apiRequest, type RequestOptions } from './client';

export interface DownloadedFile {
  blob: Blob;
  fileName: string | null;
}

/** Tên tệp từ `Content-Disposition` (ưu tiên `filename*=UTF-8''…`). */
export function fileNameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const star = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      /* rơi xuống filename thường */
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(header);
  return plain ? plain[1].trim() : null;
}

/** Tải tệp bằng `fetch` → blob để bắt được lỗi JSON (400 "thu hẹp bộ lọc"…). */
export async function downloadBlob(path: string, query?: RequestOptions['query']): Promise<DownloadedFile> {
  const response = await apiRequest(path, { query });
  return { blob: await response.blob(), fileName: fileNameFromDisposition(response.headers.get('Content-Disposition')) };
}

/** Lưu blob xuống máy qua thẻ `<a download>` tạm. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
