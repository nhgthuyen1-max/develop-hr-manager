import { useState } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../App';
import type { LibraryItem } from '../../api/library';
import { stubUpload } from '../../test/fakeUpload';
import { errorResponse, jsonResponse, mockApi } from '../../test/mockApi';
import { LibraryPicker, type LibrarySelection } from './LibraryPicker';
import { ToastProvider } from './Toast';

afterEach(() => vi.unstubAllGlobals());

const item = (id: number, name: string, size = 1_258_291): LibraryItem => ({
  id, name, originalName: name, displayName: null, mime: 'application/pdf', size, version: 1, createdAt: '2026-12-04T03:00:00.000Z',
});
const page = (data: LibraryItem[], total = data.length) => jsonResponse(200, { data, total, page: 1, pageSize: 25 });

function Harness({ initial = null, missing = false }: { initial?: LibrarySelection | null; missing?: boolean }) {
  const [value, setValue] = useState<LibrarySelection | null>(initial);
  return (
    <>
      <LibraryPicker value={value} onChange={setValue} missing={missing} />
      <output aria-label="id đã chọn">{value?.id ?? 'none'}</output>
    </>
  );
}

const mount = (props: Parameters<typeof Harness>[0] = {}) =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ToastProvider>
        <Harness {...props} />
      </ToastProvider>
    </QueryClientProvider>,
  );

const chosen = () => screen.getByLabelText('id đã chọn');

describe('LibraryPicker', () => {
  it('mặc định tab "Chọn từ thư viện": tìm (gửi q), chọn tệp có sẵn → trả id + tên; có Đổi tệp / Gỡ tệp', async () => {
    const user = userEvent.setup();
    const { calls } = mockApi({
      'GET /library': (call) => (call.query.q ? page([item(5, 'QD-45-bo-nhiem.pdf')]) : page([item(4, 'QD-123.pdf'), item(5, 'QD-45-bo-nhiem.pdf', 80 * 1024)])),
    });
    mount();
    expect(screen.getByText('Ưu tiên chọn tệp đã có trong thư viện.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Chọn tệp từ thư viện…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Chọn tệp quyết định' });
    expect(within(dialog).getByRole('tab', { name: 'Chọn từ thư viện' })).toHaveAttribute('aria-selected', 'true');
    expect(within(dialog).getByRole('button', { name: 'Chọn tệp' })).toBeDisabled();
    await within(dialog).findByText('QD-123.pdf');

    await user.type(within(dialog).getByRole('textbox', { name: 'Tìm theo tên tệp' }), 'bo nhiem');
    await waitFor(() => expect(calls.at(-1)?.query).toMatchObject({ q: 'bo nhiem', pageSize: '25' }));
    await user.click(await within(dialog).findByRole('radio'));
    await user.click(within(dialog).getByRole('button', { name: 'Chọn tệp' }));

    expect(chosen()).toHaveTextContent('5');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /QD-45-bo-nhiem\.pdf/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đổi tệp' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Gỡ tệp' }));
    expect(chosen()).toHaveTextContent('none');
  });

  it('thư viện rỗng và rỗng khi tìm có câu hướng dẫn riêng; lỗi có Thử lại', async () => {
    const user = userEvent.setup();
    let fail = true;
    mockApi({ 'GET /library': (call) => (fail ? errorResponse(500, 'INTERNAL', 'Lỗi') : page([], call.query.q ? 0 : 0)) });
    mount();
    await user.click(screen.getByRole('button', { name: 'Chọn tệp từ thư viện…' }));
    const dialog = await screen.findByRole('dialog');
    const retry = await within(dialog).findByRole('button', { name: 'Thử lại' });
    fail = false;
    await user.click(retry);
    expect(await within(dialog).findByText('Thư viện chưa có tệp nào. Hãy tải tệp mới.')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Tìm theo tên tệp' }), 'xyz');
    expect(await within(dialog).findByText('Không có tệp phù hợp trong thư viện.')).toBeInTheDocument();
  });

  it('tab "Tải tệp mới": kiểm tra loại/cỡ ở client; 201 → đóng hộp, trả {id, tên tệp}', async () => {
    const user = userEvent.setup({ applyAccept: false });
    mockApi({ 'GET /library': page([]) });
    const sent = stubUpload(() => ({ status: 201, body: { id: 77, duplicate: false } }));
    mount();
    await user.click(screen.getByRole('button', { name: 'Chọn tệp từ thư viện…' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('tab', { name: 'Tải tệp mới' }));
    expect(within(dialog).getByRole('button', { name: 'Tải lên và chọn' })).toBeDisabled();

    await user.upload(within(dialog).getByLabelText('Tệp mới'), new File(['x'], 'a.exe'));
    expect(await within(dialog).findByText('Chỉ nhận tệp PDF, DOC, DOCX, XLS, XLSX, JPG, PNG')).toBeInTheDocument();
    expect(sent).toHaveLength(0);

    await user.upload(within(dialog).getByLabelText('Tệp mới'), new File(['%PDF'], 'qd-moi.pdf', { type: 'application/pdf' }));
    await user.click(within(dialog).getByRole('button', { name: 'Tải lên và chọn' }));
    await waitFor(() => expect(chosen()).toHaveTextContent('77'));
    expect(await screen.findByText('Đã thêm vào thư viện và chọn tệp')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /qd-moi\.pdf/ })).toBeInTheDocument();
  });

  it('tải trùng nội dung (duplicate): không đóng hộp, báo "đã chọn tệp có sẵn", chuyển về tab 1 với tệp cũ đã chọn, bấm Chọn tệp để xác nhận', async () => {
    const user = userEvent.setup();
    mockApi({ 'GET /library': page([item(3, 'QD-co-san.pdf')]) });
    stubUpload(() => ({ status: 200, body: { id: 3, duplicate: true } }));
    mount();
    await user.click(screen.getByRole('button', { name: 'Chọn tệp từ thư viện…' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('tab', { name: 'Tải tệp mới' }));
    await user.upload(within(dialog).getByLabelText('Tệp mới'), new File(['%PDF'], 'ban-sao.pdf', { type: 'application/pdf' }));
    await user.click(within(dialog).getByRole('button', { name: 'Tải lên và chọn' }));

    expect(await within(dialog).findByText('Tệp này đã có trong thư viện nên không tải thêm. Đã chọn tệp có sẵn.')).toBeInTheDocument();
    expect(chosen()).toHaveTextContent('none');
    expect(within(dialog).getByRole('tab', { name: 'Chọn từ thư viện' })).toHaveAttribute('aria-selected', 'true');
    expect(await within(dialog).findByRole('radio', { checked: true })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Chọn tệp' }));
    expect(chosen()).toHaveTextContent('3');
    expect(screen.getByRole('button', { name: /QD-co-san\.pdf/ })).toBeInTheDocument();
  });

  it('tệp đã bị xóa khỏi thư viện: cảnh báo + nút "Chọn tệp khác"; Esc đóng hộp không đổi lựa chọn', async () => {
    const user = userEvent.setup();
    mockApi({ 'GET /library': page([]) });
    mount({ missing: true });
    expect(screen.getByText('Tệp đã bị xóa khỏi thư viện')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Chọn tệp khác' }));
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(chosen()).toHaveTextContent('none');
  });
});
