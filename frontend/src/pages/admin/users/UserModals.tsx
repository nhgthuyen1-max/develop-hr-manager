import { useState } from 'react';
import { createUser, resetUserPassword, updateUser } from '../../../api/users';
import type { User } from '../../../api/auth';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { Select } from '../../../components/ui/Select';
import { Switch } from '../../../components/ui/Switch';
import { toSubmitError, type SubmitError } from '../formErrors';

const ROLE_OPTIONS = [
  { value: 'USER', label: 'Cán bộ' },
  { value: 'ADMIN', label: 'Quản trị viên' },
];
const PASSWORD_HINT = 'Tối thiểu 8 ký tự, gồm cả chữ và số.';

function useSubmit() {
  const [error, setError] = useState<SubmitError | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<unknown>, onDone: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onDone();
    } catch (cause) {
      setError(toSubmitError(cause));
    } finally {
      setBusy(false);
    }
  };
  return { error, busy, run };
}

const footer = (busy: boolean, onClose: () => void, submit: () => void, label = 'Lưu') => (
  <>
    <Button onClick={onClose} disabled={busy}>Hủy</Button>
    <Button variant="primary" loading={busy} loadingText="Đang lưu…" onClick={submit}>{label}</Button>
  </>
);

/** Nhóm lỗi không gắn được vào ô nào. */
function GeneralError({ error, known }: { error: SubmitError | null; known: string[] }) {
  if (!error || Object.keys(error.fields).some((key) => known.includes(key))) return null;
  return <p role="alert" className="text-danger-700">{error.message}</p>;
}

/** Thêm tài khoản: người dùng phải đổi mật khẩu ở lần đăng nhập đầu. */
export function CreateUserModal({ onClose, onSaved }: { onClose: () => void; onSaved: (user: User) => void }) {
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'USER'>('USER');
  const { error, busy, run } = useSubmit();
  const submit = () => void run(() => createUser({ username: username.trim(), fullName: fullName.trim(), password, role }).then(onSaved), () => undefined);
  const known = ['username', 'fullName', 'password', 'role'];
  return (
    <Modal title="Thêm tài khoản" busy={busy} onClose={onClose} footer={footer(busy, onClose, submit)}>
      <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <GeneralError error={error} known={known} />
        <Input label="Tên đăng nhập" required maxLength={50} autoComplete="off" value={username} error={error?.fields.username} hint="3–50 ký tự: chữ, số, dấu chấm, gạch dưới, gạch ngang." onChange={(event) => setUsername(event.target.value)} />
        <Input label="Họ tên" required maxLength={100} value={fullName} error={error?.fields.fullName} onChange={(event) => setFullName(event.target.value)} />
        <Input label="Mật khẩu" required type="password" autoComplete="new-password" value={password} error={error?.fields.password} hint={PASSWORD_HINT} onChange={(event) => setPassword(event.target.value)} />
        <Select label="Vai trò" value={role} options={ROLE_OPTIONS} error={error?.fields.role} onChange={(value) => setRole(value as 'ADMIN' | 'USER')} />
        <p className="text-sm text-ink-600">Người dùng sẽ phải đổi mật khẩu ở lần đăng nhập đầu.</p>
      </form>
    </Modal>
  );
}

/** Sửa họ tên, vai trò, trạng thái; vai trò/khóa của chính mình bị vô hiệu sẵn. */
export function EditUserModal({ user, isSelf, onClose, onSaved }: { user: User; isSelf: boolean; onClose: () => void; onSaved: () => void }) {
  const [fullName, setFullName] = useState(user.fullName);
  const [role, setRole] = useState(user.role);
  const [isActive, setIsActive] = useState(user.isActive);
  const { error, busy, run } = useSubmit();
  const submit = () => void run(() => updateUser(user.id, { fullName: fullName.trim(), role, isActive }), onSaved);
  return (
    <Modal title={`Sửa tài khoản ${user.username}`} busy={busy} onClose={onClose} footer={footer(busy, onClose, submit)}>
      <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <GeneralError error={error} known={['fullName', 'role']} />
        <Input label="Tên đăng nhập" readOnly value={user.username} />
        <Input label="Họ tên" required maxLength={100} value={fullName} error={error?.fields.fullName} onChange={(event) => setFullName(event.target.value)} />
        <Select label="Vai trò" value={role} options={ROLE_OPTIONS} disabled={isSelf} hint={isSelf ? 'Không thể tự hạ quyền của chính mình.' : undefined} error={error?.fields.role} onChange={(value) => setRole(value as 'ADMIN' | 'USER')} />
        <Switch label="Đang hoạt động" checked={isActive} disabled={isSelf} onChange={setIsActive} />
      </form>
    </Modal>
  );
}

/** Khóa/mở khóa một bước, nêu hậu quả; lỗi từ backend ("Không thể …") hiện trong hộp. */
export function ToggleActiveDialog({ user, onClose, onSaved }: { user: User; onClose: () => void; onSaved: () => void }) {
  const { error, busy, run } = useSubmit();
  const locking = user.isActive;
  const submit = () => void run(() => updateUser(user.id, { isActive: !locking }), onSaved);
  return (
    <Modal
      title={locking ? `Khóa tài khoản ${user.username}?` : `Mở khóa tài khoản ${user.username}?`}
      role="alertdialog"
      size="sm"
      busy={busy}
      onClose={onClose}
      footer={footer(busy, onClose, submit, locking ? 'Khóa' : 'Mở khóa')}
    >
      <p>{locking ? 'Người dùng sẽ không đăng nhập được và các phiên đang mở bị hủy. Có thể mở khóa lại sau.' : 'Người dùng sẽ đăng nhập lại được.'}</p>
      {error && <p role="alert" className="mt-2 text-danger-700">{error.message}</p>}
    </Modal>
  );
}

export function ResetPasswordModal({ user, onClose, onSaved }: { user: User; onClose: () => void; onSaved: () => void }) {
  const [password, setPassword] = useState('');
  const { error, busy, run } = useSubmit();
  const submit = () => void run(() => resetUserPassword(user.id, password), onSaved);
  return (
    <Modal title={`Đặt lại mật khẩu cho ${user.username}`} size="sm" busy={busy} onClose={onClose} footer={footer(busy, onClose, submit, 'Đặt lại')}>
      <form onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <Input
          label="Mật khẩu mới"
          required
          type="password"
          autoComplete="new-password"
          value={password}
          error={error ? (error.fields.newPassword ?? error.message) : undefined}
          hint={PASSWORD_HINT}
          onChange={(event) => setPassword(event.target.value)}
        />
      </form>
    </Modal>
  );
}
