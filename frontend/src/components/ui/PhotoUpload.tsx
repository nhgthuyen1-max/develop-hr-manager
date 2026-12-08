import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera } from 'lucide-react';
import { Avatar, initialOf } from './Avatar';
import { uploadPhoto } from '../../api/employees';
import { errorMessage } from '../../api/errors';
import { Button } from './Button';
import { useToast } from './Toast';

export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const PHOTO_ERROR_MESSAGE = 'Ảnh phải là JPG hoặc PNG, tối đa 2 MB';
const PHOTO_TYPES = ['image/jpeg', 'image/png'];

/** Kiểm tra ảnh phía client; trả thông điệp lỗi hoặc `null` nếu hợp lệ. */
export function validatePhoto(file: { type: string; size: number }): string | null {
  return PHOTO_TYPES.includes(file.type) && file.size <= PHOTO_MAX_BYTES ? null : PHOTO_ERROR_MESSAGE;
}

interface PhotoUploadProps {
  /** `null` khi đang tạo mới (chưa có hồ sơ để gắn ảnh). */
  employeeId: number | null;
  photoUrl: string | null;
  fullName: string;
  readOnly?: boolean;
  /** `portrait`: ảnh 3x4 (mặc định); `avatar`: ảnh tròn 64px có nút "Đổi ảnh" cho đầu form. */
  layout?: 'portrait' | 'avatar';
  /** Gọi sau khi tải lên thành công (để làm mới cache hồ sơ). */
  onUploaded?: () => void;
}

/** Ảnh đại diện 3x4: xem trước ngay khi chọn, gửi `PUT /api/employees/:id/photo` độc lập với nút Lưu. */
export function PhotoUpload({ employeeId, photoUrl, fullName, readOnly, layout = 'portrait', onUploaded }: PhotoUploadProps) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const shown = preview ?? photoUrl;
  const alt = `Ảnh đại diện của ${fullName || 'nhân sự'}`;

  const handleChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || employeeId === null) return;
    const invalid = validatePhoto(file);
    setError(invalid);
    if (invalid) return;
    setPreview(URL.createObjectURL(file));
    setBusy(true);
    try {
      await uploadPhoto(employeeId, file);
      toast.success('Đã cập nhật ảnh đại diện.');
      onUploaded?.();
    } catch (cause) {
      setError(errorMessage(cause));
      setPreview(null);
    } finally {
      setBusy(false);
    }
  };

  if (layout === 'avatar') {
    return (
      <div className="flex items-center gap-3">
        <Avatar name={fullName || '?'} src={shown} seed={employeeId ?? fullName} size={64} alt={alt} />
        <div className="flex flex-col items-start gap-1">
          {employeeId === null ? (
            <p className="text-sm text-ink-600">Lưu hồ sơ rồi mới thêm ảnh</p>
          ) : (
            !readOnly && (
              <>
                <input ref={inputRef} type="file" accept="image/jpeg,image/png" className="sr-only" aria-label="Chọn ảnh đại diện" tabIndex={-1} onChange={(event) => void handleChange(event)} />
                <Button size="sm" loading={busy} loadingText="Đang tải ảnh…" onClick={() => inputRef.current?.click()}>
                  Đổi ảnh
                </Button>
                <p className="text-xs text-ink-600">JPG/PNG ≤ 2 MB</p>
              </>
            )
          )}
          {error && (
            <p role="alert" className="text-xs text-danger-700">
              {error}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex w-40 flex-col items-stretch gap-2">
      <div className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-md border border-line bg-primary-100 shadow-sm">
        {shown ? (
          <img src={shown} alt={alt} className="h-full w-full object-cover" />
        ) : (
          <span role="img" aria-label={alt} className="text-4xl font-semibold text-primary-800">
            {fullName.trim() ? initialOf(fullName) : <Camera className="h-8 w-8" aria-hidden="true" />}
          </span>
        )}
      </div>
      {employeeId === null ? (
        <p className="text-xs text-ink-600">Lưu hồ sơ rồi mới thêm ảnh</p>
      ) : (
        !readOnly && (
          <>
            <input ref={inputRef} type="file" accept="image/jpeg,image/png" className="sr-only" aria-label="Chọn ảnh đại diện" tabIndex={-1} onChange={(event) => void handleChange(event)} />
            <Button size="sm" loading={busy} loadingText="Đang tải ảnh…" onClick={() => inputRef.current?.click()}>
              Chọn ảnh
            </Button>
            <p className="text-xs text-ink-600">JPG/PNG ≤ 2 MB</p>
          </>
        )
      )}
      {error && (
        <p role="alert" className="text-xs text-danger-700">
          {error}
        </p>
      )}
    </div>
  );
}
