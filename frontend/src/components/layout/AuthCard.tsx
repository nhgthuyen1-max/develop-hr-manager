import type { ReactNode } from 'react';

/** Khung thẻ giữa màn hình cho đăng nhập / đổi mật khẩu bắt buộc. */
export function AuthCard({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-canvas p-4">
      <div className="w-[calc(100%-32px)] max-w-[400px] rounded-md bg-surface p-6 shadow-sm sm:w-full">
        <div className="mb-4 border-b border-line pb-4">
          <p className="text-2xl font-semibold text-primary-700">HR Manager</p>
          <p className="text-ink-600">Quản lý thông tin nhân sự</p>
        </div>
        {children}
      </div>
    </div>
  );
}
