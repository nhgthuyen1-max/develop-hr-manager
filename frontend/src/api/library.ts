import { useQuery } from '@tanstack/react-query';
import { apiFetch, uploadWithProgress } from './client';
import { downloadBlob, saveBlob } from './download';

/** Mục thư viện tệp (backend `LibraryItem`). `name` = tên hiển thị nếu có, không thì tên gốc. */
export interface LibraryItem {
  id: number;
  name: string;
  originalName: string;
  displayName: string | null;
  mime: string;
  size: number;
  version: number;
  createdAt: string;
}

export interface LibraryPage {
  data: LibraryItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface LibraryUploadResult {
  id: number;
  duplicate: boolean;
}

export const LIBRARY_QUERY_KEY = ['library'] as const;

export const LIBRARY_MAX_BYTES = 10 * 1024 * 1024;
export const LIBRARY_EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'jpg', 'jpeg', 'png'] as const;
export const LIBRARY_EXTENSION_MESSAGE = 'Chỉ nhận tệp PDF, DOC, DOCX, XLS, XLSX, JPG, PNG';

/** Kiểm tra tệp trước khi gửi (UI-SPEC 15.10): đuôi, cỡ, rỗng. Trả thông điệp lỗi hoặc `null`. */
export function validateLibraryFile(file: { name: string; size: number }): string | null {
  const extension = file.name.includes('.') ? (file.name.split('.').pop()?.toLowerCase() ?? '') : '';
  if (!(LIBRARY_EXTENSIONS as readonly string[]).includes(extension)) return LIBRARY_EXTENSION_MESSAGE;
  if (file.size === 0) return 'Tệp rỗng';
  if (file.size > LIBRARY_MAX_BYTES) return 'Tệp vượt quá 10 MB';
  return null;
}

export interface LibraryListParams {
  q?: string;
  page?: number;
  pageSize?: number;
}

export const fetchLibrary = (params: LibraryListParams): Promise<LibraryPage> => apiFetch<LibraryPage>('/library', { query: { ...params } });

export const useLibrary = (params: LibraryListParams) =>
  useQuery({ queryKey: [...LIBRARY_QUERY_KEY, params], queryFn: () => fetchLibrary(params), placeholderData: (previous) => previous });

export function uploadLibraryFile(file: File, onProgress: (fraction: number) => void = () => undefined): Promise<LibraryUploadResult> {
  const body = new FormData();
  body.append('file', file);
  return uploadWithProgress<LibraryUploadResult>('/library', body, onProgress);
}

export const renameLibraryFile = (id: number, displayName: string | null, version: number): Promise<LibraryItem> =>
  apiFetch<LibraryItem>(`/library/${id}`, { method: 'PATCH', body: { displayName, version } });

/** Tải tệp thư viện về máy (fetch → blob để bắt được lỗi 404 dạng JSON). */
export async function downloadLibraryFile(id: number, fallbackName = 'tep-thu-vien'): Promise<void> {
  const { blob, fileName } = await downloadBlob(`/library/${id}/download`);
  saveBlob(blob, fileName ?? fallbackName);
}

const FIND_PAGE_SIZE = 100;
const FIND_MAX_PAGES = 20;

/**
 * Tìm một mục theo id bằng cách duyệt các trang (backend chưa có `GET /library/:id`; `POST /library` trùng tệp chỉ trả `id`).
 * Dừng sau `FIND_MAX_PAGES` trang; không thấy → `null`.
 */
export async function findLibraryItem(id: number): Promise<LibraryItem | null> {
  for (let page = 1; page <= FIND_MAX_PAGES; page += 1) {
    const result = await fetchLibrary({ page, pageSize: FIND_PAGE_SIZE });
    const found = result.data.find((item) => item.id === id);
    if (found) return found;
    if (page * FIND_PAGE_SIZE >= result.total) return null;
  }
  return null;
}
