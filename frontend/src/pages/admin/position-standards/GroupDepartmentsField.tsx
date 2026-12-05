import { useMemo } from 'react';
import { useAllDepartments, useUnits } from '../../../api/lookups';
import type { GroupDepartment, StandardGroup } from '../../../api/positionStandards';
import { MultiCombobox, type MultiComboboxOption, type MultiValue } from '../../../components/ui/MultiCombobox';

interface Props {
  value: number[];
  /** Khoa/phòng của nhóm đang sửa theo bản đã lưu (tên, đơn vị, trạng thái ẩn/xóa của khoa không còn trong danh sách chung). */
  current: GroupDepartment[];
  /** Các nhóm tự đặt khác của cùng chức vụ: khoa đã thuộc nhóm đó bị khóa (CS3-Q5). */
  otherGroups: StandardGroup[];
  error?: string;
  onChange: (ids: number[]) => void;
}

/** Ô chọn nhiều khoa/phòng của một nhóm, chia theo đơn vị (UI-SPEC 18.2). */
export function GroupDepartmentsField({ value, current, otherGroups, error, onChange }: Props) {
  const departments = useAllDepartments();
  const units = useUnits();
  const options = useMemo<MultiComboboxOption[]>(() => {
    const unitName = new Map((units.data ?? []).map((unit) => [unit.id, unit.name]));
    const owner = new Map<number, string>();
    for (const group of otherGroups) for (const department of group.departments) owner.set(department.id, group.name);
    const known = new Map<number, MultiComboboxOption>();
    for (const department of current) {
      known.set(department.id, { value: department.id, label: department.name, group: department.unitName, isActive: department.isActive, deleted: department.deleted });
    }
    for (const department of departments.data ?? []) {
      const group = unitName.get(department.unitId) ?? known.get(department.id)?.group ?? '';
      const taken = owner.get(department.id);
      known.set(department.id, {
        value: department.id,
        label: department.name,
        group,
        code: department.code,
        isActive: department.isActive,
        deleted: department.deleted,
        disabled: taken !== undefined,
        hint: taken === undefined ? undefined : `thuộc nhóm ${taken}`,
      });
    }
    return [...known.values()].sort((a, b) => (a.group ?? '').localeCompare(b.group ?? '', 'vi') || a.label.localeCompare(b.label, 'vi'));
  }, [departments.data, units.data, current, otherGroups]);

  return (
    <MultiCombobox
      id="std-group-departments"
      label="Khoa/phòng"
      required
      options={options}
      value={value}
      loading={departments.isLoading}
      placeholder="Chọn khoa/phòng…"
      error={error ?? (departments.isError ? 'Không tải được danh sách khoa/phòng' : undefined)}
      emptyMessage="Chưa có khoa/phòng nào."
      missingLabel={(id: MultiValue) => `Khoa/phòng #${id}`}
      onChange={(next) => onChange(next.map(Number))}
    />
  );
}
