import { File, FileSpreadsheet, FileText, Image } from 'lucide-react';

const extensionOf = (name: string): string => (name.includes('.') ? (name.split('.').pop() ?? '').toLowerCase() : '');

/** Nhãn loại tệp theo đuôi: "pdf" → "PDF". */
export const fileTypeLabel = (name: string): string => extensionOf(name).toUpperCase() || '—';

/** Icon theo đuôi tệp (trang trí: loại tệp luôn có chữ ở nơi khác). */
export function FileTypeIcon({ name, className = 'h-4 w-4 shrink-0' }: { name: string; className?: string }) {
  const extension = extensionOf(name);
  const Icon = extension === 'xls' || extension === 'xlsx' ? FileSpreadsheet : ['jpg', 'jpeg', 'png'].includes(extension) ? Image : ['pdf', 'doc', 'docx'].includes(extension) ? FileText : File;
  return <Icon className={className} aria-hidden="true" />;
}
