import { Link } from 'react-router-dom';
import { useCatalogs } from '../../../api/catalogs';
import type { FunctionDefinition } from '../../../api/functions';
import { Callout } from '../../../components/ui/Callout';

/** Đầu tab Trường (UI-SPEC 20.6.2): danh mục nay quản lý ở trang Danh mục; liệt kê danh mục chuyển từ chức năng này. */
export function CatalogsNotice({ definition }: { definition: FunctionDefinition }) {
  const catalogs = useCatalogs();
  const migrated = (catalogs.data ?? []).filter((catalog) => catalog.originFunction?.id === definition.id && !catalog.deleted);
  return (
    <Callout tone="info">
      <p>
        Danh mục dùng cho các trường được quản lý ở Quản trị › Danh mục.{' '}
        <Link to="/admin/catalogs" className="font-medium text-primary-700 underline">Mở trang Danh mục</Link>
      </p>
      {migrated.length > 0 && (
        <p className="mt-1">
          Danh mục chuyển từ chức năng này:{' '}
          {migrated.map((catalog, index) => (
            <span key={catalog.id}>
              {index > 0 && ', '}
              <Link to={`/admin/catalogs?c=${encodeURIComponent(catalog.code)}`} className="text-primary-700 underline">{catalog.name}</Link>
            </span>
          ))}
        </p>
      )}
    </Callout>
  );
}
