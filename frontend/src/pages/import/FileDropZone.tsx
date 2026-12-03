import { useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { Upload, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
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
        className={`flex flex-col items-center gap-1 rounded-md border-2 border-dashed p-6 text-center ${dragging ? 'border-primary-600 bg-primary-50' : 'border-line-strong'} ${disabled ? 'opacity-50' : 'cursor-pointer'}`}
      >
        <Upload className="h-6 w-6 text-ink-500" aria-hidden="true" />
        <p>Kéo thả tệp .xlsx vào đây hoặc <span className="font-semibold text-primary-700">Chọn tệp</span></p>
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
      {error && <p role="alert" className="text-danger-700">{error}</p>}
      {file && (
        <p className="flex items-center gap-2">
          <span className="font-medium">{file.name}</span>
          <span className="text-ink-600">({formatBytes(file.size)})</span>
          <Button size="sm" variant="ghost" icon={<X className="h-4 w-4" aria-hidden="true" />} disabled={disabled} onClick={() => { setError(null); onChange(null); }}>Bỏ chọn</Button>
        </p>
      )}
    </div>
  );
}
