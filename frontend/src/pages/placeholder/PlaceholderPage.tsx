import { PageHeader } from '../../components/layout/PageHeader';

/** Chỗ giữ cho màn hình của các task sau (F04+); thay bằng trang thật khi làm task đó. */
export function PlaceholderPage({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <p className="text-ink-600">Màn hình này đang được xây dựng.</p>
    </>
  );
}
