import { Controller, useFormContext, useWatch } from 'react-hook-form';
import type { ReactNode } from 'react';
import { useDepartments, useLookupItems, useUnits, toOptions } from '../../api/lookups';
import { Combobox } from '../../components/ui/Combobox';
import { DateInput } from '../../components/ui/DateInput';
import { Input } from '../../components/ui/Input';
import { RadioGroup } from '../../components/ui/RadioGroup';
import { TextArea } from '../../components/ui/TextArea';
import { cn } from '../../utils/cn';
import type { EmployeeFieldSpec, EmployeeFormValues, FormValue } from './employeeForm';

export const fieldDomId = (key: string): string => `emp-${key}`;

interface FieldProps {
  spec: EmployeeFieldSpec;
  /** Báo ô ngày đang gõ dở/sai để chặn Lưu (ô này tự hiện lỗi). */
  onDateValidity: (key: string, valid: boolean) => void;
}

function LookupField({ spec, error, value, onChange }: { spec: EmployeeFieldSpec; error?: string; value: FormValue; onChange: (value: number | null) => void }) {
  const items = useLookupItems(spec.lookupType as NonNullable<EmployeeFieldSpec['lookupType']>);
  return (
    <Combobox
      id={fieldDomId(spec.key)}
      label={spec.label}
      required={spec.required}
      options={toOptions(items.data)}
      loading={items.isLoading}
      value={typeof value === 'number' ? value : null}
      clearable={!spec.required}
      error={error}
      onChange={(next) => onChange(next === null ? null : Number(next))}
    />
  );
}

function UnitField({ spec, error, value, onChange }: { spec: EmployeeFieldSpec; error?: string; value: FormValue; onChange: (value: number | null) => void }) {
  const units = useUnits();
  return (
    <Combobox
      id={fieldDomId(spec.key)}
      label={spec.label}
      required
      options={toOptions(units.data)}
      loading={units.isLoading}
      value={typeof value === 'number' ? value : null}
      clearable={false}
      error={error}
      onChange={(next) => onChange(next === null ? null : Number(next))}
    />
  );
}

function DepartmentField({ spec, error, value, unitId, onChange }: { spec: EmployeeFieldSpec; error?: string; value: FormValue; unitId: number | null; onChange: (value: number | null) => void }) {
  const departments = useDepartments(unitId);
  return (
    <Combobox
      id={fieldDomId(spec.key)}
      label={spec.label}
      required
      options={toOptions(departments.data)}
      loading={departments.isLoading}
      disabled={unitId === null}
      hint={unitId === null ? 'Chọn đơn vị trước' : undefined}
      value={typeof value === 'number' ? value : null}
      clearable={false}
      error={error}
      onChange={(next) => onChange(next === null ? null : Number(next))}
    />
  );
}

/** Một trường của hồ sơ, nối với React Hook Form qua `FormProvider`. */
export function EmployeeField({ spec, onDateValidity }: FieldProps): ReactNode {
  const { control, setValue, formState } = useFormContext<EmployeeFormValues>();
  const status = useWatch({ control, name: 'status' });
  const unitId = useWatch({ control, name: 'unitId' });
  const message = formState.errors[spec.key]?.message as string | undefined;
  const id = fieldDomId(spec.key);

  if (spec.key === 'leftDate' && status !== 'LEFT') return null;

  return (
    <Controller
      control={control}
      name={spec.key}
      render={({ field }) => {
        switch (spec.kind) {
          case 'text':
            return (
              <Input id={id} label={spec.label} required={spec.required} maxLength={spec.max} value={(field.value as string) ?? ''} error={message} ref={field.ref} onBlur={field.onBlur} onChange={(event) => field.onChange(event.target.value)} />
            );
          case 'multiline':
            return (
              <TextArea id={id} label={spec.label} maxLength={spec.max} value={(field.value as string) ?? ''} error={message} onBlur={field.onBlur} onChange={(event) => field.onChange(event.target.value)} wrapperClassName="md:col-span-2" />
            );
          case 'date':
            return (
              <DateInput
                id={id}
                label={spec.label}
                required={spec.required}
                value={(field.value as string) || null}
                error={message}
                onChange={(next, valid) => {
                  onDateValidity(spec.key, valid);
                  field.onChange(next);
                }}
              />
            );
          case 'gender':
            return (
              <RadioGroup id={id} label={spec.label} required options={[{ value: 'MALE', label: 'Nam' }, { value: 'FEMALE', label: 'Nữ' }]} value={(field.value as string) ?? ''} error={message} onChange={field.onChange} />
            );
          case 'status':
            return (
              <RadioGroup id={id} label={spec.label} options={[{ value: 'WORKING', label: 'Đang làm việc' }, { value: 'LEFT', label: 'Nghỉ việc' }]} value={(field.value as string) ?? 'WORKING'} onChange={field.onChange} />
            );
          case 'unit':
            return (
              <UnitField
                spec={spec}
                value={field.value}
                error={message}
                onChange={(next) => {
                  if (next !== field.value) setValue('departmentId', null, { shouldDirty: true });
                  field.onChange(next);
                }}
              />
            );
          case 'department':
            return <DepartmentField spec={spec} value={field.value} unitId={typeof unitId === 'number' ? unitId : null} error={message} onChange={field.onChange} />;
          default:
            return <LookupField spec={spec} value={field.value} error={message} onChange={field.onChange} />;
        }
      }}
    />
  );
}

export const gridClass = (extra?: string): string => cn('grid gap-x-4 gap-y-3 md:grid-cols-2 xl:grid-cols-3', extra);
