import { PageHeader } from '../../../components/layout/PageHeader';
import { EmptyState } from '../../../components/ui/EmptyState';

/** Trang khung (QH-F01): nội dung được làm ở task tiếp theo. */
export function PositionStandardsPage() {
  return (
    <>
      <PageHeader title="Tiêu chuẩn chức vụ" />
      <EmptyState title="Đang xây dựng" description="Màn hình này sẽ được bổ sung." />
    </>
  );
}
