import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FileSpreadsheet, History } from 'lucide-react';
import { useFunctions, type FunctionDefinition } from '../../api/functions';
import { useLookupItems } from '../../api/lookups';
import { TRAINING_TYPE_LOOKUP, useLinkConfig } from '../../api/training';
import {
  downloadTemplate,
  downloadTrainingTemplate,
  MAX_IMPORT_BYTES,
  validateImport,
  type DuplicatePolicy,
  type ImportMode,
  type ImportTarget,
  type ValidateResult,
} from '../../api/imports';
import { useIsAdmin } from '../../auth/AuthProvider';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Checkbox } from '../../components/ui/Checkbox';
import { ErrorState } from '../../components/ui/EmptyState';
import { Stepper } from '../../components/ui/Stepper';
import { cn } from '../../utils/cn';
import { NHAP_TT_CODE, NHAP_TT_NAME } from './importErrors';
import { linkButtonClass } from '../employees/List';
import { FileDropZone } from './FileDropZone';
import { ErrorBlock } from './ImportErrorBlock';
import { describeImportError, type ImportErrorView } from './importErrors';
import { ImportResult } from './ImportResult';

const MANAGED_REASON = 'Nhập tại Đào tạo, bồi dưỡng.';
const NOT_SUPPORTED_REASON = 'Chức năng này không hỗ trợ nhập từ Excel (có trường tệp bắt buộc)';
const MODE_OPTIONS: Array<{ value: ImportMode; label: string; description: string; adminOnly: boolean }> = [
  { value: 'CREATE', label: 'Chỉ thêm mới', description: 'Mã CBVC đã có sẽ báo lỗi.', adminOnly: false },
  { value: 'UPDATE', label: 'Chỉ cập nhật', description: 'Mã CBVC phải đã có. Ô trống = giữ nguyên. Không đổi được Mã CBVC.', adminOnly: true },
  { value: 'UPSERT', label: 'Thêm mới hoặc cập nhật', description: 'Có mã thì cập nhật (ô trống = giữ nguyên), chưa có thì thêm mới.', adminOnly: true },
];
const RULES = [
  'Chỉ nhận tệp Excel .xlsx (tệp .xls/.csv: mở bằng Excel → Lưu thành → Excel Workbook)',
  'Tối đa 10.000 dòng, 10 MB',
  'Cột đầu là Mã CBVC (bắt buộc)',
  'Danh mục nhập MÃ (xem sheet "Danh mục")',
  'Ngày dạng dd/MM/yyyy',
  'Toàn bộ hoặc không: còn lỗi thì không dòng nào được nhập',
  'Hệ thống tự sao lưu trước khi ghi',
];

const TRAINING_RULES = [
  'Chỉ nhận tệp Excel .xlsx, tối đa 10.000 dòng, 10 MB',
  'Cột bắt buộc: Mã CBVC, Tên lớp',
  'Cột "Đã hoàn thành (C/K)": để trống = C; lớp K chưa ghi vào hồ sơ và không bắt buộc cột văn bằng',
  'Cột danh mục nhập bằng Mã (xem sheet "Danh mục")',
  'Trùng = cùng Mã CBVC, loại hình, Tên lớp và Ngày bắt đầu với lớp đã có hoặc dòng trước trong tệp',
  'Còn dòng lỗi thì không dòng nào được nhập',
  'Hệ thống tự sao lưu trước khi ghi',
];
const NHAP_TT_LABEL = 'Đào tạo, bồi dưỡng — Tệp NHAP TT (Excel thống kê cũ)';
const NHAP_TT_INTRO =
  'Dùng đúng tệp Excel thống kê đào tạo cũ (sheet "NHAP TT"; không có thì lấy sheet đầu). Hệ thống nhận cột theo tiêu đề, bỏ qua các cột công thức (khoa/phòng, tuổi…).';
const NHAP_TT_RULES = [
  'Chỉ nhận .xlsx, tối đa 10.000 dòng, 10 MB',
  'Cột bắt buộc: Họ và tên, Tên lớp',
  'Có cột "Mã CBVC" thì dùng cột đó; không có thì khớp theo họ tên (bỏ hậu tố năm như "-1980" ở cuối tên)',
  'Trùng tên thì báo lỗi, không tự đoán — thêm cột Mã CBVC để phân biệt',
  'Nhóm thời gian bồi dưỡng nước ngoài tự tính từ ngày bắt đầu/kết thúc',
  'Lớp Đào tạo chuyên môn, Lý luận chính trị, Chứng chỉ quản lý được nhập ở trạng thái "Chưa hoàn thành" để bạn xác nhận sau',
  'Còn dòng lỗi thì không dòng nào được nhập',
  'Hệ thống tự sao lưu trước khi ghi',
  'Chỉ thêm mới, không sửa hay xóa lớp đã có',
];
const TRAINING_ADD_ONLY = 'Chỉ thêm mới: nhập không sửa hoặc xóa lớp đã có.';

/** Chức năng không nhập được: có trường tệp bắt buộc, hoặc không còn trường nào nhập được (toàn trường tệp). */
export const functionUnsupported = (fn: FunctionDefinition): boolean =>
  fn.fields.some((field) => field.type === 'file' && field.required) || (fn.fields.length > 0 && fn.fields.every((field) => field.type === 'file'));

const STEPS = [
  { key: 'choose', label: 'Chọn dữ liệu' },
  { key: 'upload', label: 'Tải tệp & kiểm tra' },
  { key: 'confirm', label: 'Xác nhận nhập' },
];

const targetKey = (target: ImportTarget, functionId: number | null): string => (target === 'employees' ? 'employees' : `fn-${functionId}`);

interface Validated {
  result: ValidateResult;
  file: File;
}

/** `/import`: chọn đối tượng + biểu mẫu (①), tải tệp + tùy chọn (②), rồi kết quả kiểm tra (③). */
export function ImportPage() {
  const isAdmin = useIsAdmin();
  const functions = useFunctions();
  const [params] = useSearchParams();
  const lookupTarget = params.get('target');
  const [target, setTarget] = useState<ImportTarget>(lookupTarget === 'function' || lookupTarget === 'training' ? lookupTarget : 'employees');
  const [trainingType, setTrainingType] = useState<string | null>(lookupTarget === 'training' ? params.get('trainingType') : null);
  const [functionId, setFunctionId] = useState<number | null>(Number(params.get('functionId')) || null);
  const [mode, setMode] = useState<ImportMode>('CREATE');
  const [duplicatePolicy, setDuplicatePolicy] = useState<DuplicatePolicy>('SKIP');
  const [file, setFile] = useState<File | null>(null);
  const [blocked, setBlocked] = useState<ReadonlySet<number>>(new Set());
  const [templateBusy, setTemplateBusy] = useState(false);
  const [templateError, setTemplateError] = useState<ImportErrorView | null>(null);
  const [validating, setValidating] = useState(false);
  const [validateError, setValidateError] = useState<ImportErrorView | null>(null);
  const [validated, setValidated] = useState<Validated | null>(null);

  const trainingTypes = useLookupItems(TRAINING_TYPE_LOOKUP);
  const linkConfig = useLinkConfig();
  const activeTypes = useMemo(() => (trainingTypes.data ?? []).filter((item) => item.isActive && !item.deleted), [trainingTypes.data]);
  const isNhapTt = target === 'training' && trainingType === NHAP_TT_CODE;
  const chosenType = target === 'training' ? activeTypes.find((item) => item.code === trainingType) : undefined;
  const chosenLink = linkConfig.data?.find((item) => item.typeCode === chosenType?.code);
  const noTarget = (code: string) => linkConfig.data?.find((item) => item.typeCode === code)?.status === 'NO_TARGET';
  const definitions = useMemo(() => functions.data ?? [], [functions.data]);
  const chosenFunction = definitions.find((fn) => fn.id === functionId);
  const isManaged = (fn: FunctionDefinition) => Boolean(fn.managedBy);
  const isUnsupported = (fn: FunctionDefinition) => isManaged(fn) || blocked.has(fn.id) || functionUnsupported(fn);
  const canPickTarget =
    target === 'employees' ||
    (target === 'function' && chosenFunction !== undefined && !isUnsupported(chosenFunction)) ||
    isNhapTt ||
    (target === 'training' && chosenType !== undefined && !noTarget(chosenType.code));

  const chooseTarget = (nextTarget: ImportTarget, nextFunctionId: number | null, nextTrainingType: string | null = null) => {
    setTarget(nextTarget);
    setFunctionId(nextFunctionId);
    setTrainingType(nextTrainingType);
    setTemplateError(null);
    setValidateError(null);
  };

  const getTemplate = async () => {
    setTemplateBusy(true);
    setTemplateError(null);
    try {
      if (target === 'training' && chosenType) await downloadTrainingTemplate(chosenType.code);
      else await downloadTemplate(target, functionId ?? undefined, chosenFunction?.code);
    } catch (cause) {
      const view = describeImportError(cause, undefined, chosenType?.name);
      setTemplateError(view);
      if (view.notSupported && functionId !== null) setBlocked((current) => new Set(current).add(functionId));
    } finally {
      setTemplateBusy(false);
    }
  };

  const runValidate = async () => {
    if (!file) return;
    setValidating(true);
    setValidateError(null);
    try {
      const result = await validateImport(file, { target, functionId: functionId ?? undefined, trainingType: isNhapTt ? NHAP_TT_CODE : chosenType?.code, mode: target === 'employees' ? mode : 'CREATE', duplicatePolicy });
      setValidated({ result, file });
    } catch (cause) {
      setValidateError(describeImportError(cause, undefined, isNhapTt ? NHAP_TT_NAME : chosenType?.name));
    } finally {
      setValidating(false);
    }
  };

  const stepper = <Stepper items={STEPS} current={validated ? 2 : file ? 1 : 0} label="Các bước nhập dữ liệu" />;
  const header = (
    <PageHeader
      title="Nhập dữ liệu từ Excel"
      breadcrumb={[{ label: 'Nhân sự' }, { label: 'Nhập từ Excel' }]}
      actions={<Link to="/import/history" className={linkButtonClass()}><History className="h-4 w-4" aria-hidden="true" />Lịch sử nhập</Link>}
    />
  );

  if (validated) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        {stepper}
        <ImportResult
          result={validated.result}
          file={validated.file}
          onBack={() => setValidated(null)}
          onResult={(result) => setValidated({ result, file: validated.file })}
          training={target === 'training' ? { targetName: chosenLink?.target?.functionName ?? null, nhapTt: isNhapTt } : undefined}
        />
      </div>
    );
  }

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      {header}
      {stepper}
      <section aria-label="Quy tắc nhập">
        <Callout tone="info" title="Quy tắc">
          <ul id="import-rules" className="ml-5 list-disc text-sm">
            {(isNhapTt ? NHAP_TT_RULES : target === 'training' ? TRAINING_RULES : RULES).map((rule) => <li key={rule}>{rule}</li>)}
          </ul>
        </Callout>
      </section>

      <section aria-label="Bước 1: Chọn đối tượng và tải biểu mẫu">
      <Card>
        <CardHeader title="Chọn đối tượng & tải biểu mẫu" divider />
        <CardBody className="flex flex-col gap-3">
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Đối tượng nhập</legend>
          <label className="flex min-h-9 items-center gap-2">
            <input type="radio" className="ctl-radio" name="import-target" checked={targetKey(target, functionId) === 'employees'} onChange={() => chooseTarget('employees', null)} />
            Hồ sơ nhân sự (thông tin chung)
          </label>
          {functions.isPending && <p role="status" className="text-ink-600">Đang tải danh sách chức năng…</p>}
          {functions.isError && <ErrorState title="Không tải được danh sách chức năng" error={functions.error} onRetry={() => void functions.refetch()} />}
          {definitions.map((fn) => {
            const unsupported = isUnsupported(fn);
            const managed = isManaged(fn);
            return (
              <label key={fn.id} className={cn('flex min-h-9 flex-wrap items-center gap-2', unsupported && 'opacity-60')}>
                <input
                  type="radio"
                  className="ctl-radio"
                  name="import-target"
                  disabled={unsupported}
                  aria-describedby={managed ? `managed-reason-${fn.id}` : undefined}
                  checked={target === 'function' && functionId === fn.id}
                  onChange={() => chooseTarget('function', fn.id)}
                />
                Chức năng: {fn.name}
                {managed ? (
                  <span id={`managed-reason-${fn.id}`} className="text-sm text-ink-600">— {MANAGED_REASON}</span>
                ) : (
                  unsupported && <span className="text-sm text-ink-600">— {NOT_SUPPORTED_REASON}</span>
                )}
              </label>
            );
          })}
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="mt-1 text-sm font-medium text-ink-600">Đào tạo, bồi dưỡng</legend>
          {trainingTypes.isPending && <p role="status" className="text-ink-600">Đang tải danh sách loại hình…</p>}
          {trainingTypes.isError && <ErrorState title="Không tải được danh sách loại hình" error={trainingTypes.error} onRetry={() => void trainingTypes.refetch()} />}
          {activeTypes.map((item) => (
            <label key={item.code} className="flex min-h-9 flex-wrap items-center gap-2">
              <input
                type="radio"
                className="ctl-radio"
                name="import-target"
                checked={target === 'training' && trainingType === item.code}
                onChange={() => chooseTarget('training', null, item.code)}
              />
              Đào tạo, bồi dưỡng — {item.name}
              {noTarget(item.code) && <Badge tone="warn" size="sm">Chưa có nơi nhận</Badge>}
            </label>
          ))}
          <label className="flex min-h-9 flex-wrap items-center gap-2">
            <input
              type="radio"
              className="ctl-radio"
              name="import-target"
              checked={isNhapTt}
              onChange={() => chooseTarget('training', null, NHAP_TT_CODE)}
            />
            {NHAP_TT_LABEL}
          </label>
        </fieldset>
        {isNhapTt && <Callout tone="info">{NHAP_TT_INTRO}</Callout>}
        {chosenType && chosenLink?.target && <p className="text-sm text-ink-600">Đối tượng: {chosenType.name} → ghi vào &quot;{chosenLink.target.functionName}&quot;</p>}
        {chosenType && noTarget(chosenType.code) && (
          <Callout tone="warn">
            Chưa cấu hình nơi nhận cho loại hình &quot;{chosenType.name}&quot; — báo quản trị viên (Quản trị › Nguồn dữ liệu tiêu chí).
            {isAdmin && <> <Link to="/admin/criteria-sources" className="underline">Mở Nguồn dữ liệu tiêu chí</Link></>}
          </Callout>
        )}
        {!isNhapTt && (
        <div>
          <Button icon={<FileSpreadsheet className="h-4 w-4" aria-hidden="true" />} disabled={!canPickTarget} loading={templateBusy} loadingText="Đang tạo biểu mẫu…" onClick={() => void getTemplate()}>
            Tải biểu mẫu
          </Button>
          <p className="mt-1 text-sm text-ink-600">Hàng 1 là tên cột, hàng 2 là mã kỹ thuật — đừng sửa 2 hàng này; dữ liệu bắt đầu từ hàng 3.</p>
          {target === 'function' && chosenFunction?.fields.some((field) => field.type === 'lookup') && (
            <p className="mt-1 text-sm text-ink-600">
              Cột kiểu Danh mục hệ thống (vd Chức vụ, Chức danh): nhập <strong>MÃ</strong> (không phân biệt hoa/thường), xem sheet &quot;Danh mục&quot;.
            </p>
          )}
          {templateError && <div className="mt-2"><ErrorBlock error={templateError} /></div>}
        </div>
        )}
        </CardBody>
      </Card>
      </section>

      <section aria-label="Bước 2: Tải tệp lên" aria-disabled={!canPickTarget || undefined}>
      <Card>
        <CardHeader title="Tải tệp lên" divider />
        <CardBody className="flex flex-col gap-3">
        <FileDropZone file={file} maxBytes={MAX_IMPORT_BYTES} disabled={validating || !canPickTarget} describedBy="import-rules" onChange={setFile} />
        {target === 'employees' && (
          <fieldset className="flex flex-col gap-1">
            <legend className="text-sm font-medium text-ink-600">Chế độ nhập hồ sơ</legend>
            {MODE_OPTIONS.filter((option) => isAdmin || !option.adminOnly).map((option) => (
              <label key={option.value} className="flex flex-wrap items-center gap-2">
                <input type="radio" className="ctl-radio" name="import-mode" checked={mode === option.value} onChange={() => setMode(option.value)} />
                {option.label}
                <span className="text-sm text-ink-600">— {option.description}</span>
              </label>
            ))}
          </fieldset>
        )}
        {target === 'training' && <p className="text-sm text-ink-600">{TRAINING_ADD_ONLY}</p>}
        {(target === 'function' || target === 'training') && (
          <div>
            <Checkbox label="Vẫn nhập dòng trùng" checked={duplicatePolicy === 'ALLOW'} onChange={(checked) => setDuplicatePolicy(checked ? 'ALLOW' : 'SKIP')} />
            <p className="text-sm text-ink-600">Mặc định dòng trùng với bản ghi đã có hoặc trùng dòng trên trong tệp sẽ bị bỏ qua.</p>
          </div>
        )}
        <div className="flex flex-col gap-2">
          <div>
            <Button variant="primary" disabled={!file || !canPickTarget} loading={validating} loadingText="Đang kiểm tra…" onClick={() => void runValidate()}>
              Kiểm tra tệp
            </Button>
          </div>
          {validating && (
            <div role="status" className="text-sm text-ink-600">
              <div className="mb-1 h-1.5 w-full overflow-hidden rounded bg-line"><div className="h-full w-1/3 animate-pulse bg-primary-600" /></div>
              Tệp 10.000 dòng có thể mất đến 15 giây.
            </div>
          )}
          {validateError && <ErrorBlock error={validateError} onRetry={() => void runValidate()} />}
        </div>
        </CardBody>
      </Card>
      </section>
    </div>
  );
}
