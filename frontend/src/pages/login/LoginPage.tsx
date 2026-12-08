import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { login } from '../../api/auth';
import { isApiError } from '../../api/client';
import { errorMessage } from '../../api/errors';
import { fetchHealth } from '../../api/health';
import { useAuth } from '../../auth/AuthProvider';
import { AuthCard } from '../../components/layout/AuthCard';
import { usePageTitle } from '../../components/layout/usePageTitle';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';

const MAX_USERNAME_LENGTH = 64;
export const MAINTENANCE_MESSAGE = 'Hệ thống đang bảo trì do lỗi khôi phục dữ liệu. Vui lòng liên hệ quản trị.';
const IMPORTING_MESSAGE = 'Hệ thống đang nhập dữ liệu, vui lòng thử lại sau ít phút.';

const schema = z.object({
  username: z.string().trim().min(1, 'Tên đăng nhập là bắt buộc').max(MAX_USERNAME_LENGTH, `Tên đăng nhập tối đa ${MAX_USERNAME_LENGTH} ký tự`),
  password: z.string().min(1, 'Mật khẩu là bắt buộc'),
});
type LoginForm = z.infer<typeof schema>;

/** Thông điệp cho lỗi đăng nhập không gắn trường (UI-SPEC 8.1). */
function loginErrorMessage(error: unknown): string {
  if (!isApiError(error)) return errorMessage(error);
  if (error.code === 'IMPORT_IN_PROGRESS') return IMPORTING_MESSAGE;
  if (error.status === 429 && error.retryAfterS) {
    return `${error.message}. Có thể thử lại sau khoảng ${Math.ceil(error.retryAfterS / 60)} phút.`;
  }
  return error.message;
}

export function LoginPage() {
  usePageTitle('Đăng nhập');
  const { setUser } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [blockedForS, setBlockedForS] = useState(0);
  const [maintenance, setMaintenance] = useState(false);

  const health = useQuery({ queryKey: ['health'], queryFn: fetchHealth, retry: false, staleTime: Infinity });
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginForm>({ resolver: zodResolver(schema), defaultValues: { username: '', password: '' } });

  // Khóa nút theo Retry-After khi bị 429.
  useEffect(() => {
    if (blockedForS <= 0) return;
    const timer = window.setTimeout(() => setBlockedForS((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [blockedForS]);

  const mutation = useMutation({
    mutationFn: (values: LoginForm) => login(values.username, values.password),
    onSuccess: setUser, // GuestOnly chuyển trang (tôn trọng ?next và mustChangePassword)
    onError: (error) => {
      setFormError(null);
      if (isApiError(error)) {
        if (error.code === 'MAINTENANCE_RESTORE_FAILED') return setMaintenance(true);
        if (error.status === 400 && error.details.username) return setError('username', { message: error.details.username });
        if (error.status === 429 && error.retryAfterS) setBlockedForS(error.retryAfterS);
      }
      setFormError(loginErrorMessage(error));
    },
  });

  if (maintenance || health.data?.maintenance === 'RESTORE_FAILED') {
    return (
      <AuthCard>
        <div role="alert" className="rounded-md border border-danger-700 bg-danger-50 p-4 text-danger-700">
          {MAINTENANCE_MESSAGE}
        </div>
      </AuthCard>
    );
  }

  const submit = handleSubmit((values) => {
    setFormError(null);
    mutation.mutate(values);
  });
  const blocked = blockedForS > 0;

  return (
    <AuthCard>
      <h1 className="mb-3 text-2xl font-semibold">Đăng nhập</h1>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <p role="alert" className="rounded border border-danger-700 bg-danger-50 p-3 text-danger-700">
            <span className="sr-only">Lỗi: </span>
            {formError}
          </p>
        )}
        <Input
          label="Tên đăng nhập"
          required
          autoComplete="username"
          autoFocus
          error={errors.username?.message}
          {...register('username')}
        />
        <div className="flex items-end gap-2">
          <Input
            wrapperClassName="flex-1"
            label="Mật khẩu"
            required
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            error={errors.password?.message}
            {...register('password')}
          />
          <Button aria-pressed={showPassword} aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} onClick={() => setShowPassword((value) => !value)}>
            {showPassword ? 'Ẩn' : 'Hiện'}
          </Button>
        </div>
        <Button type="submit" variant="primary" loading={mutation.isPending} loadingText="Đang đăng nhập…" disabled={blocked}>
          Đăng nhập
        </Button>
        <p className="text-sm text-ink-600">Quên mật khẩu? Liên hệ quản trị.</p>
      </form>
    </AuthCard>
  );
}
