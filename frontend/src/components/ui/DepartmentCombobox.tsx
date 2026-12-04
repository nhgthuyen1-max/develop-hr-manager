import { useMemo } from 'react';
import { useAllDepartments, useUnits } from '../../api/lookups';
import { Combobox } from './Combobox';

export interface DepartmentComboboxProps {
  id?: string;
  label?: string;
  value: number | null;
  onChange: (value: number | null) => void;
  /** Chỉ liệt kê khoa/phòng của đơn vị này. */
  unitId?: number | null;
  required?: boolean;
  clearable?: boolean;
  disabled?: boolean;
  error?: string;
  hint?: string;
}

/** Chọn khoa/phòng; mỗi dòng kèm tên đơn vị. Mục đã ẩn/xóa đang được chọn vẫn hiện "(đã ẩn)"/"(đã xóa)". */
export function DepartmentCombobox({ id, label = 'Khoa/phòng', value, onChange, unitId, required, clearable = true, disabled, error, hint }: DepartmentComboboxProps) {
  const departments = useAllDepartments();
  const units = useUnits();
  const options = useMemo(() => {
    const unitName = new Map((units.data ?? []).map((unit) => [unit.id, unit.name]));
    return (departments.data ?? [])
      .filter((department) => unitId == null || department.unitId === unitId || department.id === value)
      .map((department) => ({
        value: department.id,
        label: department.name,
        code: department.code,
        isActive: department.isActive,
        deleted: department.deleted,
        description: unitName.get(department.unitId),
      }));
  }, [departments.data, units.data, unitId, value]);
  return (
    <Combobox
      id={id}
      label={label}
      required={required}
      clearable={clearable}
      disabled={disabled}
      loading={departments.isLoading}
      options={options}
      value={value}
      error={error ?? (departments.isError ? 'Không tải được danh sách khoa/phòng' : undefined)}
      hint={hint}
      onChange={(next) => onChange(next === null ? null : Number(next))}
    />
  );
}
