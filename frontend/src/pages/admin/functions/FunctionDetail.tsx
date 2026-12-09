import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '../../../api/errors';
import { updateFunction, useAdminFunctions } from '../../../api/functionAdmin';
import { FUNCTIONS_QUERY_KEY } from '../../../api/functions';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ErrorState, Skeleton } from '../../../components/ui/EmptyState';
import { Switch } from '../../../components/ui/Switch';
import { panelId, Tabs, tabId } from '../../../components/ui/Tabs';
import { useToast } from '../../../components/ui/Toast';
import { ResourceNotFound } from '../../errors/ErrorPages';
import { CatalogsTab } from './CatalogsTab';
import { FieldsTab } from './FieldsTab';
import { FunctionFormModal } from './FunctionFormModal';
import { PreviewTab } from './PreviewTab';

type TabKey = 'fields' | 'catalogs' | 'preview';
const ID_PREFIX = 'function';

/** `/admin/functions/:id`: tên, mã, trạng thái + 3 tab Trường | Danh mục | Xem trước. */
export function FunctionDetailPage() {
  const params = useParams();
  const id = Number(params.id);
  const toast = useToast();
  const queryClient = useQueryClient();
  const functions = useAdminFunctions();
  const [tab, setTab] = useState<TabKey>('fields');
  const [editing, setEditing] = useState(false);
  const [toggling, setToggling] = useState(false);
  const definition = functions.data?.find((item) => item.id === id);

  if (!Number.isInteger(id)) return <ResourceNotFound title="Không tìm thấy chức năng" description="Đường dẫn không đúng." to="/admin/functions" actionLabel="Về danh sách chức năng" />;
  if (functions.isPending) return <Skeleton className="h-8 w-64" />;
  if (functions.isError) return <ErrorState title="Không tải được chức năng" error={functions.error} onRetry={() => void functions.refetch()} />;
  if (!definition) return <ResourceNotFound title="Không tìm thấy chức năng" description="Chức năng có thể đã bị xóa." to="/admin/functions" actionLabel="Về danh sách chức năng" />;

  const refresh = () => queryClient.invalidateQueries({ queryKey: FUNCTIONS_QUERY_KEY });
  const toggleActive = async (isActive: boolean) => {
    setToggling(true);
    try {
      await updateFunction(definition.id, { isActive });
      await refresh();
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setToggling(false);
    }
  };

  const tabs = [
    { key: 'fields', label: `Trường (${definition.fields.length})` },
    { key: 'catalogs', label: `Danh mục (${definition.catalogs.length})` },
    { key: 'preview', label: 'Xem trước' },
  ];

  return (
    <div>
      <PageHeader
        title={definition.name}
        breadcrumb={[{ label: 'Quản trị' }, { label: 'Chức năng', to: '/admin/functions' }, { label: definition.name }]}
        actions={
          <>
            <span className="font-mono text-sm text-ink-600">{definition.code}</span>
            <Badge tone={definition.isActive ? 'success' : 'neutral'}>{definition.isActive ? 'Đang dùng' : 'Đang tắt'}</Badge>
            <Switch label="Đang dùng" checked={definition.isActive} disabled={toggling} onChange={(value) => void toggleActive(value)} />
            <Button onClick={() => setEditing(true)}>Sửa thông tin</Button>
          </>
        }
      />
      <Tabs items={tabs} value={tab} onChange={(key) => setTab(key as TabKey)} label="Thiết kế chức năng" idPrefix={ID_PREFIX} />
      <div role="tabpanel" id={panelId(ID_PREFIX, tab)} aria-labelledby={tabId(ID_PREFIX, tab)} className="pt-4">
        {tab === 'fields' && <FieldsTab definition={definition} onGoToCatalogs={() => setTab('catalogs')} />}
        {tab === 'catalogs' && <CatalogsTab definition={definition} />}
        {tab === 'preview' && <PreviewTab definition={definition} />}
      </div>
      {editing && (
        <FunctionFormModal
          existing={definition}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            toast.success('Đã lưu thông tin chức năng.');
            void refresh();
          }}
        />
      )}
    </div>
  );
}
