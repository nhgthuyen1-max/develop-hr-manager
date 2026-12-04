import { useEffect, useState, type ComponentProps } from 'react';
import { TriangleAlert } from 'lucide-react';
import { DEFAULT_GROUP_NAME, MAX_CUSTOM_GROUPS, type PositionStandard, type StandardGroup } from '../../../api/positionStandards';
import { Button } from '../../../components/ui/Button';
import { tabId, panelId, Tabs } from '../../../components/ui/Tabs';
import { useToast } from '../../../components/ui/Toast';
import { StandardForm } from './StandardForm';

type FormProps = Pick<ComponentProps<typeof StandardForm>, 'positions' | 'sources' | 'functions' | 'certSource' | 'major' | 'onDirtyChange'>;

interface Props extends FormProps {
  standard: PositionStandard;
  /** Giá trị `groupId` trên URL: `default`, id nhóm, hoặc `null` (chưa có). */
  groupParam: string | null;
  /** Chạy `action` ngay, hoặc hỏi "Bạn có thay đổi chưa lưu" trước khi chạy. */
  requestChange: (action: () => void) => void;
  /** Ghi `groupId` lên URL mà không bị chặn bởi hộp cảnh báo chưa lưu. */
  navigateGroup: (key: string) => void;
  /** Nạp lại danh sách và đặt lại biểu mẫu. */
  onReload: () => Promise<void>;
  /** Chỉ nạp lại danh sách (giữ dữ liệu đang nhập). */
  onRefresh: () => Promise<void>;
  resetKey: number;
}

const DEFAULT_KEY = 'default';
const NEW_KEY = 'new';
const ID_PREFIX = 'std-group';

/** Tab nhóm khoa/phòng của một chức vụ + biểu mẫu tiêu chuẩn của nhóm đang chọn (UI-SPEC 18.2). */
export function StandardGroups({ standard, groupParam, requestChange, navigateGroup, onReload, onRefresh, resetKey, ...formProps }: Props) {
  const toast = useToast();
  const [draft, setDraft] = useState(false);
  const defaultGroup = standard.groups.find((group) => group.isDefault) as StandardGroup;
  const customGroups = standard.groups.filter((group) => !group.isDefault);
  const found = groupParam === null || groupParam === DEFAULT_KEY ? defaultGroup : customGroups.find((group) => String(group.id) === groupParam);

  useEffect(() => {
    if (found || draft) return;
    toast.error('Không tìm thấy nhóm');
    navigateGroup(DEFAULT_KEY);
    // chỉ phản ứng khi URL trỏ tới nhóm không tồn tại
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found, draft]);

  const activeKey = draft ? NEW_KEY : found && !found.isDefault ? String(found.id) : DEFAULT_KEY;
  const active: StandardGroup = draft
    ? { ...defaultGroup, id: null, isDefault: false, name: '', departments: [], configured: false, version: 0, updatedAt: null }
    : found ?? defaultGroup;

  const items = [
    { key: DEFAULT_KEY, label: DEFAULT_GROUP_NAME },
    ...customGroups.map((group) => ({ key: String(group.id), label: `${group.name} (${group.departments.length})` })),
    ...(draft ? [{ key: NEW_KEY, label: 'Nhóm mới' }] : []),
  ];
  const atLimit = customGroups.length >= MAX_CUSTOM_GROUPS;

  const select = (key: string) => {
    if (key === activeKey) return;
    requestChange(() => {
      setDraft(false);
      navigateGroup(key);
    });
  };
  const startDraft = () => {
    if (draft) return;
    requestChange(() => {
      setDraft(true);
      window.setTimeout(() => document.getElementById('std-group-name')?.focus(), 0);
    });
  };

  const afterSave = async (savedId?: number | null) => {
    await onReload();
    setDraft(false);
    if (savedId !== undefined) navigateGroup(active.isDefault || savedId === null ? DEFAULT_KEY : String(savedId));
    window.setTimeout(() => document.getElementById('std-panel-title')?.focus(), 0);
  };
  const afterGone = async (message?: string) => {
    await onReload();
    setDraft(false);
    navigateGroup(DEFAULT_KEY);
    if (message) toast.error(message);
    window.setTimeout(() => document.getElementById(tabId(ID_PREFIX, DEFAULT_KEY))?.focus(), 0);
  };

  return (
    <div className="flex flex-col gap-3">
      <section aria-label="Nhóm tiêu chuẩn" className="flex flex-col gap-2">
        <h3 className="text-sm font-medium text-ink-600">Nhóm tiêu chuẩn</h3>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1">
            <Tabs label="Nhóm tiêu chuẩn" idPrefix={ID_PREFIX} items={items} value={activeKey} onChange={select} />
          </div>
          <Button disabled={atLimit || draft} onClick={startDraft}>+ Thêm nhóm khoa/phòng</Button>
        </div>
        {atLimit && <p className="text-sm text-ink-600">Tối đa {MAX_CUSTOM_GROUPS} nhóm cho mỗi chức vụ</p>}
        {customGroups.length === 0 && !draft && <p className="text-sm text-ink-600">Chưa có nhóm riêng. Mọi khoa/phòng dùng nhóm &quot;{DEFAULT_GROUP_NAME}&quot;.</p>}
        {!defaultGroup.configured && customGroups.length > 0 && (
          <p role="status" className="flex items-start gap-2 rounded border border-warn-500 bg-warn-50 p-3 text-warn-800">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            Chưa khai báo nhóm &quot;{DEFAULT_GROUP_NAME}&quot;, nên các khoa/phòng ngoài nhóm tự đặt chưa được xét tiêu chuẩn.
          </p>
        )}
      </section>
      <div role="tabpanel" id={panelId(ID_PREFIX, activeKey)} aria-labelledby={tabId(ID_PREFIX, activeKey)}>
        <StandardForm
          {...formProps}
          key={`${standard.positionId}-${active.id ?? activeKey}-${active.version}-${resetKey}`}
          standard={standard}
          group={active}
          onReloadRequested={afterSave}
          onRefresh={onRefresh}
          onGroupGone={afterGone}
        />
      </div>
    </div>
  );
}
