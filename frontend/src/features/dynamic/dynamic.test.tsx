import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Catalog, FunctionField } from '../../api/functions';
import { ToastProvider } from '../../components/ui/Toast';
import { mockApi } from '../../test/mockApi';
import { buildZod, textLimit, toFormValues, toRecordData, type RecordFormValues } from './buildZod';
import { FieldDisplay } from './FieldDisplay';
import { FieldInput } from './FieldInput';

afterEach(() => vi.unstubAllGlobals());

const field = (overrides: Partial<FunctionField> & Pick<FunctionField, 'key' | 'label' | 'type'>): FunctionField => ({
  id: 1, functionId: 1, required: false, sortOrder: 1, filterable: false, showInList: true, options: {}, ...overrides,
});

const catalog: Catalog = {
  id: 5,
  name: 'Loại bằng',
  items: [
    { id: 50, code: 'CN', name: 'Cử nhân', sortOrder: 1, isActive: true, deleted: false },
    { id: 51, code: 'ThS', name: 'Thạc sĩ', sortOrder: 2, isActive: true, deleted: false },
    { id: 52, code: 'CD', name: 'Cao đẳng', sortOrder: 3, isActive: false, deleted: false },
    { id: 53, code: 'TS', name: 'Tiến sĩ', sortOrder: 4, isActive: true, deleted: true },
  ],
};

const FIELDS: FunctionField[] = [
  field({ id: 1, key: 'noi_dao_tao', label: 'Nơi đào tạo', type: 'text', required: true, options: { maxLength: 20 } }),
  field({ id: 2, key: 'ghi_chu', label: 'Ghi chú', type: 'text', options: { multiline: true } }),
  field({ id: 3, key: 'nam_tn', label: 'Năm tốt nghiệp', type: 'number', options: { integer: true, min: 1950, max: 2100 } }),
  field({ id: 4, key: 'ngay_cap', label: 'Ngày cấp', type: 'date' }),
  field({ id: 5, key: 'loai_bang', label: 'Loại bằng', type: 'catalog', required: true, options: { catalogId: 5 } }),
  field({ id: 6, key: 'chinh_quy', label: 'Hệ chính quy', type: 'checkbox' }),
  field({ id: 7, key: 'tep', label: 'Bản sao bằng', type: 'file' }),
];

function Harness({ initial, fields = FIELDS }: { initial?: RecordFormValues; fields?: FunctionField[] }) {
  const [values, setValues] = useState<RecordFormValues>(initial ?? toFormValues(fields));
  return (
    <ToastProvider>
      <form>
        {fields.map((f) => (
          <FieldInput key={f.key} field={f} catalog={f.type === 'catalog' ? catalog : undefined} value={values[f.key]} onChange={(v) => setValues((c) => ({ ...c, [f.key]: v }))} />
        ))}
        <output data-testid="values">{JSON.stringify(toRecordData(fields, values))}</output>
      </form>
    </ToastProvider>
  );
}
const current = () => JSON.parse(screen.getByTestId('values').textContent ?? '{}');

describe('FieldInput — 6 kiểu trường', () => {
  it('render đúng input cho từng kiểu và ghi giá trị đúng kiểu', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.type(screen.getByRole('textbox', { name: /Nơi đào tạo/ }), '  ĐH Y Dược ');
    expect(screen.getByRole('textbox', { name: 'Ghi chú' }).tagName).toBe('TEXTAREA');
    await user.type(screen.getByRole('textbox', { name: 'Năm tốt nghiệp' }), '2015');
    expect(screen.getByText('Từ 1950 đến 2100')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Ngày cấp'), '01072015');
    await user.click(screen.getByRole('combobox', { name: /Loại bằng/ }));
    await user.click(screen.getByRole('option', { name: /Thạc sĩ/ }));
    await user.click(screen.getByRole('checkbox', { name: 'Hệ chính quy' }));
    expect(screen.getByLabelText('Bản sao bằng')).toHaveAttribute('type', 'file');

    expect(current()).toEqual({ noi_dao_tao: 'ĐH Y Dược', nam_tn: 2015, ngay_cap: '2015-07-01', loai_bang: 51, chinh_quy: true });
  });

  it('số nguyên: không nhận ký tự thập phân; số thực nhận dấu phẩy', async () => {
    const user = userEvent.setup();
    const fields = [field({ key: 'a', label: 'Số nguyên', type: 'number', options: { integer: true } }), field({ key: 'b', label: 'Số thực', type: 'number' })];
    render(<Harness fields={fields} />);
    await user.type(screen.getByRole('textbox', { name: 'Số nguyên' }), '1,5');
    await user.type(screen.getByRole('textbox', { name: 'Số thực' }), '1,5');
    expect(screen.getByRole('textbox', { name: 'Số nguyên' })).toHaveValue('15');
    expect(current()).toEqual({ a: 15, b: 1.5 });
  });

  it('text có maxLength theo options, nhiều dòng tối đa 4.000', () => {
    expect(textLimit(FIELDS[0])).toBe(20);
    expect(textLimit(field({ key: 'x', label: 'X', type: 'text' }))).toBe(500);
    expect(textLimit(field({ key: 'x', label: 'X', type: 'text', options: { multiline: true } }))).toBe(4000);
    expect(textLimit(field({ key: 'x', label: 'X', type: 'text', options: { maxLength: 99999 } }))).toBe(500);
    render(<Harness />);
    expect(screen.getByRole('textbox', { name: /Nơi đào tạo/ })).toHaveAttribute('maxlength', '20');
    expect(screen.getByRole('textbox', { name: 'Ghi chú' })).toHaveAttribute('maxlength', '4000');
  });

  it('mục danh mục đã ẩn/đã xóa hiện "(đã ẩn)"/"(đã xóa)", không có trong danh sách chọn, giữ nguyên được', async () => {
    const user = userEvent.setup();
    render(<Harness initial={{ ...toFormValues(FIELDS), loai_bang: 52 }} />);
    const combo = screen.getByRole('combobox', { name: /Loại bằng/ });
    expect(combo).toHaveValue('Cao đẳng (đã ẩn)');
    await user.click(combo);
    const names = within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent);
    expect(names.join(' ')).not.toMatch(/Cao đẳng|Tiến sĩ/);
    await user.keyboard('{Escape}');
    expect(current().loai_bang).toBe(52);
  });
});

describe('buildZod — khớp quy tắc backend', () => {
  const schema = buildZod(FIELDS);
  const check = (values: Partial<RecordFormValues>) => {
    const result = schema.safeParse({ ...toFormValues(FIELDS), noi_dao_tao: 'A', loai_bang: 50, ...values });
    return result.success ? {} : Object.fromEntries(result.error.issues.map((i) => [String(i.path[0]), i.message]));
  };

  it('hợp lệ khi đủ trường bắt buộc; checkbox chưa tick (false) không báo bắt buộc', () => {
    expect(check({})).toEqual({});
    expect(buildZod([field({ key: 'c', label: 'C', type: 'checkbox', required: true })]).safeParse({ c: false }).success).toBe(true);
  });

  it('bắt buộc', () => {
    expect(check({ noi_dao_tao: '  ', loai_bang: null })).toEqual({ noi_dao_tao: 'Nơi đào tạo là bắt buộc', loai_bang: 'Loại bằng là bắt buộc' });
  });

  it('độ dài text và nhiều dòng', () => {
    expect(check({ noi_dao_tao: 'x'.repeat(21) })).toEqual({ noi_dao_tao: 'Nơi đào tạo tối đa 20 ký tự' });
    expect(check({ ghi_chu: 'x'.repeat(4000) })).toEqual({});
    expect(check({ ghi_chu: 'x'.repeat(4001) })).toEqual({ ghi_chu: 'Ghi chú tối đa 4000 ký tự' });
  });

  it('số: đúng kiểu, nguyên, min/max', () => {
    expect(check({ nam_tn: 'abc' })).toEqual({ nam_tn: 'Năm tốt nghiệp phải là số' });
    expect(check({ nam_tn: '2015,5' })).toEqual({ nam_tn: 'Năm tốt nghiệp phải là số nguyên' });
    expect(check({ nam_tn: '1949' })).toEqual({ nam_tn: 'Năm tốt nghiệp phải ≥ 1950' });
    expect(check({ nam_tn: '2101' })).toEqual({ nam_tn: 'Năm tốt nghiệp phải ≤ 2100' });
    expect(check({ nam_tn: '1950' })).toEqual({});
  });

  it('ngày phải có thật', () => {
    expect(check({ ngay_cap: '2015-02-31' })).toHaveProperty('ngay_cap');
    expect(check({ ngay_cap: '2015-02-28' })).toEqual({});
  });

  it('toRecordData bỏ trường trống, parse số, luôn gửi checkbox', () => {
    expect(toRecordData(FIELDS, { ...toFormValues(FIELDS), noi_dao_tao: ' A ', nam_tn: '2015' })).toEqual({ noi_dao_tao: 'A', nam_tn: 2015, chinh_quy: false });
  });
});

describe('FieldDisplay', () => {
  const show = (f: FunctionField, value: unknown) =>
    render(
      <ToastProvider>
        <FieldDisplay field={f} catalog={f.type === 'catalog' ? catalog : undefined} value={value} />
      </ToastProvider>,
    );

  it('định dạng theo kiểu: số vi-VN, ngày dd/MM/yyyy, Có/Không, trống "—"', () => {
    show(FIELDS[2], 1250000);
    expect(screen.getByText('1.250.000')).toBeInTheDocument();
    show(FIELDS[3], '2015-07-01');
    expect(screen.getByText('01/07/2015')).toBeInTheDocument();
    show(FIELDS[5], true);
    expect(screen.getByText('Có')).toBeInTheDocument();
    show(FIELDS[5], false);
    expect(screen.getByText('Không')).toBeInTheDocument();
    show(FIELDS[0], null);
    expect(screen.getByLabelText('Chưa có dữ liệu')).toBeInTheDocument();
  });

  it('mục danh mục đã xóa hiện "(đã xóa)"; nhiều dòng giữ xuống dòng', () => {
    show(FIELDS[4], 53);
    expect(screen.getByText(/Tiến sĩ/)).toHaveTextContent('Tiến sĩ (đã xóa)');
    show(FIELDS[1], 'dòng 1\ndòng 2');
    expect(screen.getByText(/dòng 1/)).toHaveClass('whitespace-pre-wrap');
  });
});

class FakeXhr {
  static last: FakeXhr | undefined;
  upload: { onprogress: ((event: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  status = 0;
  responseText = '';
  headers: Record<string, string> = {};
  sent: unknown;
  open = vi.fn();
  setRequestHeader = (key: string, value: string) => {
    this.headers[key] = value;
  };
  getResponseHeader = () => null;
  send = (body: unknown) => {
    this.sent = body;
    FakeXhr.last = this;
  };
}

describe('FileUpload', () => {
  const fileField = FIELDS[6];
  const mount = () => {
    FakeXhr.last = undefined;
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    return render(<Harness fields={[fileField]} />);
  };

  it('hiện tiến trình khi tải lên rồi lưu fileId; gửi CSRF và multipart `file`', async () => {
    const user = userEvent.setup();
    mount();
    await user.upload(screen.getByLabelText('Bản sao bằng'), new File(['%PDF'], 'bang-cu-nhan.pdf', { type: 'application/pdf' }));

    expect(await screen.findByRole('progressbar', { name: /Bản sao bằng/ })).toHaveAttribute('value', '0');
    const xhr = FakeXhr.last as FakeXhr;
    expect(xhr.headers['X-Requested-With']).toBe('hr-manager');
    expect((xhr.sent as FormData).get('file')).toBeInstanceOf(File);
    act(() => xhr.upload.onprogress?.({ lengthComputable: true, loaded: 40, total: 100 }));
    await waitFor(() => expect(screen.getByRole('progressbar')).toHaveAttribute('value', '40'));
    expect(screen.getByText(/Đang tải lên… 40%/)).toBeInTheDocument();

    xhr.status = 201;
    xhr.responseText = JSON.stringify({ fileId: 7, originalName: 'bang-cu-nhan.pdf', mime: 'application/pdf', size: 4 });
    act(() => xhr.onload?.());
    expect(await screen.findByRole('button', { name: /bang-cu-nhan\.pdf/ })).toBeInTheDocument();
    expect(current()).toEqual({ tep: 7 });

    await user.click(screen.getByRole('button', { name: 'Gỡ tệp Bản sao bằng' }));
    expect(current()).toEqual({});
  });

  it('chặn sai loại tệp và tệp > 10 MB ngay ở client (không gửi)', async () => {
    const user = userEvent.setup({ applyAccept: false });
    mount();
    const input = screen.getByLabelText('Bản sao bằng');
    await user.upload(input, new File(['x'], 'virus.exe', { type: 'application/x-msdownload' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('tối đa 10 MB');
    await user.upload(input, new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'lon.pdf', { type: 'application/pdf' }));
    expect(screen.getByRole('alert')).toHaveTextContent('tối đa 10 MB');
    expect(FakeXhr.last).toBeUndefined();
  });

  it('lỗi 400 từ backend hiện dưới ô', async () => {
    const user = userEvent.setup();
    mount();
    await user.upload(screen.getByLabelText('Bản sao bằng'), new File(['x'], 'a.pdf', { type: 'application/pdf' }));
    const xhr = FakeXhr.last as FakeXhr;
    xhr.status = 400;
    xhr.responseText = JSON.stringify({ error: { code: 'VALIDATION_ERROR', message: 'Tệp không hợp lệ (nội dung không khớp phần mở rộng)' } });
    act(() => xhr.onload?.());
    expect(await screen.findByRole('alert')).toHaveTextContent('nội dung không khớp');
  });

  it('tải xuống bằng đúng tên gốc từ Content-Disposition', async () => {
    mockApi({
      'GET /files/7': () =>
        new Response('pdf', { status: 200, headers: { 'Content-Disposition': "attachment; filename=\"bang.pdf\"; filename*=UTF-8''B%E1%BA%B1ng%20c%E1%BB%AD%20nh%C3%A2n.pdf" } }),
    });
    const created = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: created, revokeObjectURL: vi.fn() }));
    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <FieldDisplay field={fileField} value={7} />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: /Tệp đính kèm/ }));
    await waitFor(() => expect(names).toEqual(['Bằng cử nhân.pdf']));
    click.mockRestore();
  });
});
