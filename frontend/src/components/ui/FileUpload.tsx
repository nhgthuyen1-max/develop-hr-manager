import { useId, useRef, useState, type ChangeEvent } from 'react';
import { Paperclip, X } from 'lucide-react';
import { uploadAttachment, validateAttachment, ATTACHMENT_EXTENSIONS } from '../../api/files';
import { errorMessage } from '../../api/errors';
import { Button } from './Button';
import { FieldShell } from './Input';
import { FileDownloadButton } from './FileDownloadButton';

export interface FileUploadProps {
  id?: string;
  label: string;
  /** `fileId` đã tải lên (hoặc đã gắn vào bản ghi), `null` nếu chưa có. */
  value: number | null;
  onChange: (fileId: number | null) => void;
  required?: boolean;
  disabled?: boolean;
  error?: string;
}

/** Tệp đính kèm ≤ 10 MB: kiểm tra loại/kích thước, thanh tiến trình, liên kết tải về, nút gỡ. */
export function FileUpload({ id, label, value, onChange, required, disabled, error }: FileUploadProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const inputRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const invalid = validateAttachment(file);
    setLocalError(invalid);
    if (invalid) return;
    setProgress(0);
    try {
      const uploaded = await uploadAttachment(file, setProgress);
      setUploadedName(uploaded.originalName);
      onChange(uploaded.fileId);
    } catch (cause) {
      setLocalError(errorMessage(cause));
    } finally {
      setProgress(null);
    }
  };

  const percent = progress === null ? null : Math.round(progress * 100);
  const shownError = error ?? localError ?? undefined;
  return (
    <FieldShell id={inputId} label={label} required={required} error={shownError} hint="PDF, DOC, DOCX, XLS, XLSX, JPG, PNG — tối đa 10 MB">
      <div className="flex min-h-9 flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          className="sr-only"
          tabIndex={-1}
          accept={ATTACHMENT_EXTENSIONS.map((extension) => `.${extension}`).join(',')}
          disabled={disabled}
          aria-invalid={shownError ? true : undefined}
          onChange={(event) => void handleChange(event)}
        />
        {percent !== null ? (
          <div className="flex flex-1 items-center gap-2">
            <progress role="progressbar" aria-label={`Đang tải lên ${label}`} max={100} value={percent} className="h-2 flex-1" />
            <span className="text-sm text-ink-600">Đang tải lên… {percent}%</span>
          </div>
        ) : (
          <>
            {value !== null && (
              <>
                <FileDownloadButton fileId={value} name={uploadedName} />
                {!disabled && (
                  <Button size="sm" variant="ghost" aria-label={`Gỡ tệp ${label}`} icon={<X className="h-3 w-3" aria-hidden="true" />} onClick={() => { setUploadedName(null); onChange(null); }}>
                    Gỡ
                  </Button>
                )}
              </>
            )}
            {!disabled && (
              <Button size="sm" icon={<Paperclip className="h-3 w-3" aria-hidden="true" />} onClick={() => inputRef.current?.click()}>
                {value === null ? 'Chọn tệp' : 'Thay tệp'}
              </Button>
            )}
          </>
        )}
      </div>
    </FieldShell>
  );
}

