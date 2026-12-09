import { PageHeader } from '../../../components/layout/PageHeader';
import { Callout } from '../../../components/ui/Callout';

/** Cấu hình liên kết đào tạo → hồ sơ (chỉ ADMIN). Nội dung chi tiết thuộc DT-F07. */
export function TrainingLinksPage() {
  return (
    <>
      <PageHeader title="Liên kết đào tạo" breadcrumb={[{ label: 'Quản trị' }, { label: 'Liên kết đào tạo' }]} />
      <Callout tone="info">Màn hình cấu hình nơi nhận của từng loại hình đào tạo sẽ có trong bản cập nhật tới.</Callout>
    </>
  );
}
