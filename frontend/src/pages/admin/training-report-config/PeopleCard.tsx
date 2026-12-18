import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { LookupItem } from '../../../api/lookups';
import { Card, CardBody, CardHeader } from '../../../components/ui/Card';
import { Checkbox } from '../../../components/ui/Checkbox';
import { Input } from '../../../components/ui/Input';
import { NumberInput } from '../../../components/ui/NumberInput';
import { normalizeText } from '../../../utils/normalize';
import { HEADCOUNT_MAX } from './constants';

const SEARCH_FROM = 12;

interface PickerProps {
  legend: string;
  description: string;
  items: LookupItem[] | undefined;
  selected: number[];
  keyPrefix: 'civil' | 'majority';
  errors: Record<string, string>;
  emptyMessage: string;
  onToggle: (id: number, checked: boolean) => void;
}

/** Nhóm checkbox chọn nhiều mục của một danh mục; mục đã chọn mà nay bị ẩn vẫn hiện "(đã ẩn)". */
function CheckGroup({ legend, description, items, selected, keyPrefix, errors, emptyMessage, onToggle }: PickerProps) {
  const [search, setSearch] = useState('');
  const visible = (items ?? []).filter((item) => !item.deleted && (item.isActive || selected.includes(item.id)));
  const needle = normalizeText(search.trim());
  const shown = needle ? visible.filter((item) => normalizeText(item.name).includes(needle)) : visible;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="font-medium">{legend} <span aria-hidden="true" className="text-danger-700">*</span></legend>
      <p className="text-sm text-ink-600">{description}</p>
      {visible.length > SEARCH_FROM && <Input label={`Tìm ${legend.toLowerCase().includes('dân tộc') ? 'dân tộc' : 'loại nhân viên'}`} type="search" value={search} onChange={(event) => setSearch(event.target.value)} />}
      <div className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((item) => (
          <div key={item.id}>
            <Checkbox label={item.isActive ? item.name : `${item.name} (đã ẩn)`} checked={selected.includes(item.id)} onChange={(checked) => onToggle(item.id, checked)} />
            {errors[`${keyPrefix}:${item.id}`] && <p role="alert" className="text-sm text-danger-700">{errors[`${keyPrefix}:${item.id}`]}</p>}
          </div>
        ))}
      </div>
      {selected.length === 0 && <p role="alert" className="text-sm text-danger-700">{emptyMessage}</p>}
    </fieldset>
  );
}

interface PeopleProps {
  employeeTypes: LookupItem[] | undefined;
  ethnicities: LookupItem[] | undefined;
  civil: number[];
  majority: number[];
  totalDoctors: string;
  totalNurses: string;
  errors: Record<string, string>;
  onToggleCivil: (id: number, checked: boolean) => void;
  onToggleMajority: (id: number, checked: boolean) => void;
  onTotals: (change: { totalDoctors?: string; totalNurses?: string }) => void;
}

/** Khối 3 (nhân sự) và khối 4 (tổng số bác sĩ, điều dưỡng nhập tay). */
export function PeopleCards(props: PeopleProps) {
  const { employeeTypes, ethnicities, civil, majority, totalDoctors, totalNurses, errors } = props;
  return (
    <>
      <section aria-labelledby="nhan-su" className="scroll-mt-20">
        <Card>
          <CardHeader id="nhan-su" title="3. Nhân sự" divider />
          <CardBody className="flex flex-col gap-5">
            {(employeeTypes?.length === 0 || ethnicities?.length === 0) && (
              <p className="text-ink-600">Danh mục chưa có mục nào. Thêm ở <Link to="/admin/lookups" className="text-primary-700 underline">Quản trị › Danh mục</Link>.</p>
            )}
            <CheckGroup
              legend={'Loại nhân viên tính là "Viên chức"'}
              description="Chỉ lượt của người thuộc các loại này vào biểu 0208b. Loại khác coi là người lao động."
              items={employeeTypes}
              selected={civil}
              keyPrefix="civil"
              errors={errors}
              emptyMessage="Hãy chọn ít nhất một loại nhân viên"
              onToggle={props.onToggleCivil}
            />
            <CheckGroup
              legend="Dân tộc đa số (không tính là thiểu số)"
              description="Dân tộc không được chọn ở đây được tính là dân tộc thiểu số. Hồ sơ chưa ghi dân tộc bị báo thiếu."
              items={ethnicities}
              selected={majority}
              keyPrefix="majority"
              errors={errors}
              emptyMessage="Hãy chọn ít nhất một dân tộc"
              onToggle={props.onToggleMajority}
            />
          </CardBody>
        </Card>
      </section>
      <section aria-labelledby="tong-so" className="scroll-mt-20">
        <Card>
          <CardHeader id="tong-so" title="4. Tổng số bác sĩ, điều dưỡng" divider />
          <CardBody className="flex flex-col gap-3">
            <p className="text-sm text-ink-600">Làm mẫu số của &quot;x/154 Bác sĩ, đạt y%&quot; ở Danh sách bồi dưỡng. Để trống thì không hiện tỷ lệ. Số này nhập tay, hệ thống không tự đếm.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <NumberInput label="Tổng số bác sĩ của đơn vị" integer value={totalDoctors} error={errors.totalDoctors} onChange={(value) => props.onTotals({ totalDoctors: value })} />
              <NumberInput label="Tổng số điều dưỡng của đơn vị" integer value={totalNurses} error={errors.totalNurses} onChange={(value) => props.onTotals({ totalNurses: value })} />
            </div>
            <p className="text-xs text-ink-600">Từ 0 đến {HEADCOUNT_MAX.toLocaleString('vi-VN')}.</p>
          </CardBody>
        </Card>
      </section>
    </>
  );
}
