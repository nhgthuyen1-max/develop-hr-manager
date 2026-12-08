import { Link } from 'react-router-dom';

/** Quy ước hiển thị nhân sự ở mọi nơi: "Mã CBVC — Họ tên". */
export function StaffLabel({ staffCode, fullName, link = false }: { staffCode: string; fullName: string; link?: boolean }) {
  const content = (
    <>
      <span className="whitespace-nowrap font-mono">{staffCode}</span> — {fullName}
    </>
  );
  if (!link) return <span>{content}</span>;
  return (
    <Link className="text-primary-700 underline-offset-2 hover:underline" to={`/employees/code/${encodeURIComponent(staffCode)}`}>
      {content}
    </Link>
  );
}
