import { Button } from './Button';
import { Modal } from './Modal';

interface VersionConflictDialogProps {
  /** "hồ sơ" hoặc "bản ghi" — dùng trong tiêu đề và nút. */
  subject: 'hồ sơ' | 'bản ghi';
  onReload: () => void;
  onKeep: () => void;
  busy?: boolean;
}

/** Hộp thoại xung đột phiên bản (UI-SPEC 5.5): không đóng bằng nền, nội dung đang nhập không bị mất. */
export function VersionConflictDialog({ subject, onReload, onKeep, busy }: VersionConflictDialogProps) {
  return (
    <Modal
      title={`${subject === 'hồ sơ' ? 'Hồ sơ' : 'Bản ghi'} đã được người khác cập nhật`}
      size="sm"
      role="alertdialog"
      onClose={onKeep}
      busy={busy}
      footer={
        <>
          <Button onClick={onKeep} disabled={busy}>Giữ nội dung đang nhập</Button>
          <Button variant="primary" loading={busy} loadingText="Đang tải lại…" onClick={onReload}>
            Tải lại {subject}
          </Button>
        </>
      }
    >
      <p>
        Có người vừa lưu thay đổi cho {subject} này. Hãy tải lại để xem bản mới nhất. Nội dung bạn đang nhập sẽ không bị mất — bạn có thể sao chép trước khi tải lại.
      </p>
    </Modal>
  );
}
