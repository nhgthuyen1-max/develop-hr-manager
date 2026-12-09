import { PageHeader } from '../../components/layout/PageHeader';

const BREADCRUMB = [{ label: 'Đào tạo, bồi dưỡng' }, { label: 'Thông tin đào tạo, bồi dưỡng' }];

/** Trang danh sách lớp đào tạo, bồi dưỡng. */
export function TrainingListPage() {
  return (
    <PageHeader
      title="Thông tin đào tạo, bồi dưỡng"
      breadcrumb={BREADCRUMB}
      description="Lớp đào tạo, bồi dưỡng của toàn đơn vị. Lớp đã hoàn thành tự ghi vào hồ sơ nhân sự."
    />
  );
}
