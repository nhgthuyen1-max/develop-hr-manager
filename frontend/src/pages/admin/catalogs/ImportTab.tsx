import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FileSpreadsheet, History } from 'lucide-react';
import type { LookupCatalog } from '../../../api/catalogs';
import { downloadCatalogTemplate, MAX_IMPORT_BYTES, validateImport, type ValidateResult } from '../../../api/imports';
import { Button } from '../../../components/ui/Button';
import { Callout } from '../../../components/ui/Callout';
import { Card, CardBody, CardHeader } from '../../../components/ui/Card';
import { Stepper } from '../../../components/ui/Stepper';
import { linkButtonClass } from '../../employees/List';
import { FileDropZone } from '../../import/FileDropZone';
import { ErrorBlock } from '../../import/ImportErrorBlock';
import { ImportResult } from '../../import/ImportResult';
import { describeImportError, type ImportErrorView } from '../../import/importErrors';

const STEPS = [
  { key: 'template', label: 'Tải biểu mẫu' },
  { key: 'upload', label: 'Tải tệp & kiểm tra' },
  { key: 'confirm', label: 'Xác nhận nhập' },
];
const RULES_ID = 'catalog-import-rules';
const RULES = [
  'Chỉ nhận tệp Excel .xlsx (tệp .xls/.csv: mở bằng Excel → Lưu thành → Excel Workbook)',
  'Tối đa 10.000 dòng, 10 MB',
  '2 cột: Mã *, Tên * (Mã ≤ 50, Tên ≤ 200 ký tự)',
  'Mã trùng với biểu ghi đã có thì bị bỏ qua',
  'Các trường thông tin khác nhập tay sau khi nhập xong',
  'Còn dòng lỗi thì không dòng nào được nhập',
  'Hệ thống tự sao lưu trước khi ghi',
];

interface Validated {
  result: ValidateResult;
  file: File;
}

/** Tab "Nhập Excel" của một danh mục (UI-SPEC 20.8): tải mẫu → tải tệp → xem trước → xác nhận → kết quả. Chỉ ADMIN; mỗi tệp một danh mục. */
export function ImportTab({ catalog }: { catalog: LookupCatalog }) {
  const [file, setFile] = useState<File | null>(null);
  const [templateBusy, setTemplateBusy] = useState(false);
  const [templateError, setTemplateError] = useState<ImportErrorView | null>(null);
  const [validating, setValidating] = useState(false);
  const [validateError, setValidateError] = useState<ImportErrorView | null>(null);
  const [validated, setValidated] = useState<Validated | null>(null);

  const getTemplate = async () => {
    setTemplateBusy(true);
    setTemplateError(null);
    try {
      await downloadCatalogTemplate(catalog.id, catalog.code);
    } catch (cause) {
      setTemplateError(describeImportError(cause, catalog.name));
    } finally {
      setTemplateBusy(false);
    }
  };

  const runValidate = async () => {
    if (!file) return;
    setValidating(true);
    setValidateError(null);
    try {
      setValidated({ result: await validateImport(file, { target: 'catalog', catalogId: catalog.id, mode: 'CREATE', duplicatePolicy: 'SKIP' }), file });
    } catch (cause) {
      setValidateError(describeImportError(cause, catalog.name));
    } finally {
      setValidating(false);
    }
  };

  const stepper = <Stepper items={STEPS} current={validated ? 2 : file ? 1 : 0} label="Các bước nhập biểu ghi danh mục" />;

  if (validated) {
    return (
      <div className="flex flex-col gap-4">
        {stepper}
        <ImportResult
          result={validated.result}
          file={validated.file}
          catalog={{ code: catalog.code, name: catalog.name }}
          onBack={() => setValidated(null)}
          onResult={(result) => setValidated({ result, file: validated.file })}
        />
      </div>
    );
  }

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">Nhập Excel vào &quot;{catalog.name}&quot;</h3>
        <Link to="/import/history?target=catalog" className={linkButtonClass()}><History className="h-4 w-4" aria-hidden="true" />Lịch sử nhập</Link>
      </div>
      {stepper}
      <section aria-label="Quy tắc nhập danh mục">
        <Callout tone="info" title="Quy tắc">
          <ul id={RULES_ID} className="ml-5 list-disc text-sm">
            {RULES.map((rule) => <li key={rule}>{rule}</li>)}
          </ul>
        </Callout>
      </section>

      <section aria-label="Bước 1: Tải biểu mẫu">
        <Card>
          <CardHeader title="Tải biểu mẫu" divider />
          <CardBody className="flex flex-col gap-2">
            <p>Danh mục: {catalog.name} (<code className="font-mono">{catalog.code}</code>)</p>
            <div>
              <Button icon={<FileSpreadsheet className="h-4 w-4" aria-hidden="true" />} loading={templateBusy} loadingText="Đang tạo biểu mẫu…" onClick={() => void getTemplate()}>
                Tải biểu mẫu
              </Button>
            </div>
            {templateError && <ErrorBlock error={templateError} />}
          </CardBody>
        </Card>
      </section>

      <section aria-label="Bước 2: Tải tệp lên">
        <Card>
          <CardHeader title="Tải tệp lên" divider />
          <CardBody className="flex flex-col gap-3">
            <FileDropZone file={file} maxBytes={MAX_IMPORT_BYTES} disabled={validating} describedBy={RULES_ID} onChange={setFile} />
            <div className="flex flex-col gap-2">
              <div>
                <Button variant="primary" disabled={!file} loading={validating} loadingText="Đang kiểm tra…" onClick={() => void runValidate()}>
                  Kiểm tra tệp
                </Button>
              </div>
              {validating && <p role="status" className="text-sm text-ink-600">Tệp 10.000 dòng có thể mất đến 15 giây.</p>}
              {validateError && <ErrorBlock error={validateError} onRetry={() => void runValidate()} />}
            </div>
          </CardBody>
        </Card>
      </section>
    </div>
  );
}
