import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { z } from 'zod';
import { changePassword } from '../../api/auth';
import { isApiError } from '../../api/client';
import { errorMessage } from '../../api/errors';
import { useAuth } from '../../auth/AuthProvider';
import { AppLayout } from '../../components/layout/AppLayout';
import { AuthCard } from '../../components/layout/AuthCard';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { useToast } from '../../components/ui/Toast';

export const PASSWORD_CHANGED_MESSAGE = 'Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.';

const schema = z
  .object({
    currentPassword: z.string().min(1, 'Mật khẩu hiện tại là bắt buộc'),
    newPassword: z
      .string()
      .min(8, 'Mật khẩu phải có ít nhất 8 ký tự')
      .max(128, 'Mật khẩu tối đa 128 ký tự')
      .refine((value) => /\p{L}/u.test(value) && /\d/.test(value), 'Mật khẩu phải gồm cả chữ và số'),
    confirmPassword: z.string().min(1, 'Hãy nhập lại mật khẩu mới'),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu nhập lại không khớp',
  });
type ChangePasswordForm = z.infer<typeof schema>;

function ChangePasswordForm({ forced, onChanged }: { forced: boolean; onChanged: () => void }) {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ChangePasswordForm>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const mutation = useMutation({
    mutationFn: (values: ChangePasswordForm) => changePassword(values.currentPassword, values.newPassword),
    onSuccess: (user) => {
      setUser(user);
      onChanged();
    },
    onError: (error) => {
      if (isApiError(error) && error.status === 400) {
        const { currentPassword, newPassword } = error.details;
        if (currentPassword) setError('currentPassword', { message: currentPassword });
        if (newPassword) setError('newPassword', { message: newPassword });
        if (currentPassword || newPassword) return;
      }
      setFormError(errorMessage(error)); // gồm 503: giữ nguyên form để thử lại
    },
  });

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={handleSubmit((values) => {
        setFormError(null);
        mutation.mutate(values);
      })}
    >
      {forced && (
        <p role="status" className="rounded border border-success-700 bg-success-50 p-3 text-success-700">
          Bạn cần đổi mật khẩu trước khi tiếp tục.
        </p>
      )}
      {formError && (
        <p role="alert" className="rounded border border-danger-700 bg-danger-50 p-3 text-danger-700">
          <span className="sr-only">Lỗi: </span>
          {formError}
        </p>
      )}
      <Input label="Mật khẩu hiện tại" type="password" required autoComplete="current-password" error={errors.currentPassword?.message} {...register('currentPassword')} />
      <Input
        label="Mật khẩu mới"
        type="password"
        required
        autoComplete="new-password"
        hint="Ít nhất 8 ký tự, gồm chữ và số."
        error={errors.newPassword?.message}
        {...register('newPassword')}
      />
      <Input label="Nhập lại mật khẩu mới" type="password" required autoComplete="new-password" error={errors.confirmPassword?.message} {...register('confirmPassword')} />
      <div className="flex justify-end gap-2">
        {!forced && <Button onClick={() => navigate('/employees')}>Hủy</Button>}
        <Button type="submit" variant="primary" loading={mutation.isPending} loadingText="Đang đổi…">
          Đổi mật khẩu
        </Button>
      </div>
    </form>
  );
}

/** Bắt buộc (mustChangePassword): thẻ giữa màn hình, không sidebar, không Hủy. Tự nguyện: trong layout thường. */
export function ChangePasswordPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [changed, setChanged] = useState(false);
  const forced = user?.mustChangePassword === true;

  // Chỉ chuyển trang khi context đã nhận người dùng mới (mustChangePassword = false), tránh guard đọc dữ liệu cũ.
  useEffect(() => {
    if (!changed || forced) return;
    toast.success(PASSWORD_CHANGED_MESSAGE);
    navigate('/employees', { replace: true });
  }, [changed, forced, navigate, toast]);

  if (forced) {
    return (
      <AuthCard>
        <h1 className="mb-3 text-2xl font-semibold">Đổi mật khẩu</h1>
        <ChangePasswordForm forced onChanged={() => setChanged(true)} />
      </AuthCard>
    );
  }
  return (
    <AppLayout>
      <PageHeader title="Đổi mật khẩu" />
      <div className="max-w-md rounded-md bg-surface p-6 shadow-sm">
        <ChangePasswordForm forced={false} onChanged={() => setChanged(true)} />
      </div>
    </AppLayout>
  );
}
