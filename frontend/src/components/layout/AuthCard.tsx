import type { ReactNode } from 'react';
import { Check } from 'lucide-react';

const HIGHLIGHTS = [
  'Hồ sơ nhân sự tập trung, tra cứu theo Mã CBVC',
  'Nhập danh sách từ Excel có kiểm tra từng dòng',
  'Quy hoạch và rà soát tiêu chuẩn chức vụ',
];

function Logo({ className = '' }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex h-9 w-9 items-center justify-center rounded-md bg-white text-sm font-bold text-primary-700 ${className}`}>
      HR
    </span>
  );
}

/** Hoa văn hình học mờ ở dải thương hiệu (trang trí). */
function BrandPattern() {
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice" viewBox="0 0 400 600">
      <circle cx="380" cy="40" r="170" fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="48" />
      <rect x="-60" y="470" width="220" height="220" rx="36" transform="rotate(18 50 580)" fill="rgb(255 255 255 / 0.06)" />
    </svg>
  );
}

/** Khung đăng nhập / đổi mật khẩu bắt buộc: ≥ 1024px chia 2 cột (thương hiệu + thẻ form), nhỏ hơn một cột có dải thương hiệu mỏng. */
export function AuthCard({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-full lg:grid-cols-[45%_1fr]">
      <section
        aria-label="Giới thiệu"
        className="relative flex items-center gap-3 overflow-hidden bg-gradient-to-br from-[#312E81] via-[#4338CA] to-[#4F46E5] px-6 py-4 text-white lg:flex-col lg:items-stretch lg:justify-between lg:gap-0 lg:p-12"
      >
        <BrandPattern />
        <div className="relative flex items-center gap-2.5 text-lg font-semibold">
          <Logo />
          HR Manager
        </div>
        <div className="relative hidden lg:block">
          <p className="mb-4 max-w-[420px] text-3xl font-semibold leading-9">Quản lý thông tin nhân sự</p>
          <ul className="grid gap-3">
            {HIGHLIGHTS.map((text) => (
              <li key={text} className="flex items-center gap-2.5">
                <Check className="h-5 w-5 shrink-0" aria-hidden="true" />
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative hidden text-sm lg:block">Chạy trong mạng LAN nội bộ — dữ liệu không rời khỏi máy chủ của đơn vị.</p>
        <p className="relative ml-auto text-sm lg:hidden">Quản lý thông tin nhân sự</p>
      </section>
      <main className="flex items-center justify-center bg-canvas p-4 lg:p-6">
        <div className="w-full max-w-[400px] rounded-lg border border-line bg-surface p-6 shadow-md sm:p-8">{children}</div>
      </main>
    </div>
  );
}
