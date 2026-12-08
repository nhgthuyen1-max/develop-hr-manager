import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FileSpreadsheet, History } from 'lucide-react';
import { useFunctions, type FunctionDefinition } from '../../api/functions';
import {
  downloadTemplate,
  MAX_IMPORT_BYTES,
  validateImport,
  type DuplicatePolicy,
  type ImportMode,
  type ImportTarget,
  type ValidateResult,
} from '../../api/imports';
import { useIsAdmin } from '../../auth/AuthProvider';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Checkbox } from '../../components/ui/Checkbox';
import { ErrorState } from '../../components/ui/EmptyState';
import { Stepper } from '../../components/ui/Stepper';
import { cn } from '../../utils/cn';
import { linkButtonClass } from '../employees/List';
import { FileDropZone } from './FileDropZone';
import { describeImportError, type ImportErrorView } from './importErrors';
import { ImportResult } from './ImportResult';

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

function ErrorBlock({ error, onRetry }: { error: ImportErrorView; onRetry?: () => void }) {
  return (
    <Callout tone="danger" title={error.message} actions={error.retryable && onRetry ? <Button onClick={onRetry}>Thử lại</Button> : undefined}>
      {error.details.length > 0 && (
        <ul className="ml-5 list-disc">
          {error.details.map((detail) => <li key={detail}>{detail}</li>)}
        </ul>
      )}
      {error.hint && <p className="mt-1">{error.hint}</p>}
    </Callout>
  );
}

/** `/import`: chọn đối tượng + biểu mẫu (①), tải tệp + tùy chọn (②), rồi kết quả kiểm tra (③). */
export function ImportPage() {
  const isAdmin = useIsAdmin();
  const functions = useFunctions();
  const [params] = useSearchParams();
  const [target, setTarget] = useState<ImportTarget>(params.get('target') === 'function' ? 'function' : 'employees');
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

  const definitions = useMemo(() => functions.data ?? [], [functions.data]);
  const chosenFunction = definitions.find((fn) => fn.id === functionId);
  const isUnsupported = (fn: FunctionDefinition) => blocked.has(fn.id) || functionUnsupported(fn);
  const canPickTarget = target === 'employees' || (chosenFunction !== undefined && !isUnsupported(chosenFunction));

  const chooseTarget = (nextTarget: ImportTarget, nextFunctionId: number | null) => {
    setTarget(nextTarget);
    setFunctionId(nextFunctionId);
    setTemplateError(null);
  };

  const getTemplate = async () => {
    setTemplateBusy(true);
    setTemplateError(null);
    try {
      await downloadTemplate(target, functionId ?? undefined, chosenFunction?.code);
    } catch (cause) {
      const view = describeImportError(cause);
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
      const result = await validateImport(file, { target, functionId: functionId ?? undefined, mode: target === 'employees' ? mode : 'CREATE', duplicatePolicy });
      setValidated({ result, file });
    } catch (cause) {
      setValidateError(describeImportError(cause));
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
            {RULES.map((rule) => <li key={rule}>{rule}</li>)}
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
            return (
              <label key={fn.id} className={cn('flex min-h-9 flex-wrap items-center gap-2', unsupported && 'opacity-60')}>
                <input
                  type="radio"
                  className="ctl-radio"
                  name="import-target"
                  disabled={unsupported}
                  checked={target === 'function' && functionId === fn.id}
                  onChange={() => chooseTarget('function', fn.id)}
                />
                Chức năng: {fn.name}
                {unsupported && <span className="text-sm text-ink-600">— {NOT_SUPPORTED_REASON}</span>}
              </label>
            );
          })}
        </fieldset>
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
        {target === 'function' && (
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
