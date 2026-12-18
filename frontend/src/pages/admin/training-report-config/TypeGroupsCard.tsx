import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { ReportGroup, TypeGroupConfig } from '../../../api/trainingReports';
import { Badge } from '../../../components/ui/Badge';
import { Card, CardBody, CardHeader } from '../../../components/ui/Card';
import { Checkbox } from '../../../components/ui/Checkbox';
import { inputClass } from '../../../components/ui/Input';
import { GROUP_OPTIONS } from './constants';

const MANY = 10;

interface Props {
  types: TypeGroupConfig[];
  values: Record<number, ReportGroup>;
  errors: Record<string, string>;
  onChange: (typeItemId: number, group: ReportGroup) => void;
}

/** Bảng 1: xếp loại hình vào nhóm của biểu (UI-SPEC 26.5). */
export function TypeGroupsCard({ types, values, errors, onChange }: Props) {
  const [onlyUnset, setOnlyUnset] = useState(false);
  const shown = onlyUnset ? types.filter((item) => (values[item.typeItemId] ?? 'NONE') === 'NONE') : types;
  return (
    <section aria-labelledby="loai-hinh" className="scroll-mt-20">
      <Card>
        <CardHeader id="loai-hinh" title="1. Loại hình → nhóm trong biểu" divider />
        <CardBody className="flex flex-col gap-3">
          {types.length > MANY && <Checkbox label="Chỉ hiện chưa xếp" checked={onlyUnset} onChange={setOnlyUnset} />}
          {types.length === 0 ? (
            <p className="text-ink-600">Danh mục chưa có mục nào. Thêm ở <Link to="/admin/lookups" className="text-primary-700 underline">Quản trị › Danh mục</Link>.</p>
          ) : (
            <table className="w-full text-sm">
              <caption className="sr-only">Xếp loại hình vào nhóm của biểu</caption>
              <thead className="text-left text-xs text-ink-600">
                <tr><th scope="col" className="px-2 py-1">Loại hình</th><th scope="col" className="px-2 py-1">Nhóm trong biểu</th></tr>
              </thead>
              <tbody>
                {shown.map((item) => {
                  const value = values[item.typeItemId] ?? 'NONE';
                  const error = errors[`type:${item.typeItemId}`];
                  return (
                    <tr key={item.typeItemId} className="border-t border-line align-top">
                      <th scope="row" className="px-2 py-2 text-left font-medium">
                        {item.name} <span className="font-mono text-xs font-normal text-ink-600">{item.code}</span>
                      </th>
                      <td className="px-2 py-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`Nhóm biểu của loại hình ${item.name}`}
                            aria-invalid={error ? true : undefined}
                            value={value}
                            className={inputClass(error, 'select-arrow w-72 appearance-none pr-9')}
                            onChange={(event) => onChange(item.typeItemId, event.target.value as ReportGroup)}
                          >
                            {GROUP_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                          </select>
                          {value === 'NONE' && <Badge tone="warn" size="sm">Chưa xếp</Badge>}
                          {value === 'NONE' && <span className="text-xs text-ink-600">lượt thuộc loại này bị chặn biểu</span>}
                        </div>
                        {error && <p role="alert" className="mt-1 text-sm text-danger-700">{error}</p>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <p className="text-xs text-ink-600">ANQP đối tượng 1 không có loại hình nào nên luôn bằng 0. Cấp lý luận chính trị (cao/trung/sơ cấp) lấy theo trình độ của lớp, không cấu hình ở đây.</p>
        </CardBody>
      </Card>
    </section>
  );
}
