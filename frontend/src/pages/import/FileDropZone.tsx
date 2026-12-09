import { useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { UploadCloud, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { FileTypeIcon } from '../../components/ui/FileTypeIcon';
import { cn } from '../../utils/cn';
import { formatBytes } from '../../utils/format';
import { checkChosenFile } from './importErrors';

interface Props {
  file: File | null;
  maxBytes: number;
  disabled?: boolean;
  /** `id` phần tử mô tả quy tắc (cho trình đọc màn hình). */
  describedBy?: string;
  onChange: (file: File | null) => void;
}

/** Vùng kéo thả/chọn tệp `.xlsx`; chặn phía client tệp sai định dạng hoặc quá cỡ (không gửi request). */
export function FileDropZone({ file, maxBytes, disabled, describedBy, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const accept = (candidate: File | undefined) => {
    if (!candidate) return;
    const problem = checkChosenFile(candidate, maxBytes);
    setError(problem);
    onChange(problem ? null : candidate);
  };
  const open = () => !disabled && inputRef.current?.click();
  const handleKey = (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      open();
    }
  };
  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    if (!disabled) accept(event.dataTransfer.files[0]);
  };

  return (
    <div className="flex flex-col gap-2">
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled || undefined}
        aria-describedby={describedBy}
        aria-label="Chọn tệp Excel .xlsx hoặc kéo thả vào đây"
        onClick={open}
        onKeyDown={handleKey}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          'flex flex-col items-center gap-1 rounded-lg border-2 border-dashed p-8 text-center transition-colors',
          dragging ? 'border-primary-600 bg-primary-50' : 'border-line-strong bg-surface-muted',
          disabled ? 'opacity-50' : 'cursor-pointer hover:border-primary-600',
        )}
      >
        <UploadCloud className="h-10 w-10 text-ink-500" aria-hidden="true" />
        <p>Kéo thả tệp .xlsx vào đây hoặc <span className="font-semibold text-primary-700">Chọn tệp</span></p>
        <p className="text-sm text-ink-600">Tối đa {formatBytes(maxBytes)}</p>
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx"
          hidden
          data-testid="import-file-input"
          onChange={(event) => {
            accept(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      </div>
      {error && <Callout tone="danger">{error}</Callout>}
      {file && (
        <p className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface px-3 py-2">
          <FileTypeIcon name={file.name} className="h-5 w-5 shrink-0 text-success-700" />
          <span className="font-medium">{file.name}</span>
          <span className="text-ink-600">({formatBytes(file.size)})</span>
          <Button size="sm" variant="ghost" className="ml-auto" icon={<X className="h-4 w-4" aria-hidden="true" />} disabled={disabled} onClick={() => { setError(null); onChange(null); }}>Bỏ chọn</Button>
        </p>
      )}
    </div>
  );
}
