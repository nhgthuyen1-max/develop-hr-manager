import { Navigate, useLocation } from 'react-router-dom';

/** `/admin/lookups` cũ → `/admin/catalogs` (giữ `?type=X` thành `?c=X`) để liên kết và dấu trang cũ vẫn dùng được. */
export function LookupsRedirect() {
  const { search } = useLocation();
  const type = new URLSearchParams(search).get('type');
  return <Navigate to={type ? `/admin/catalogs?c=${encodeURIComponent(type)}` : '/admin/catalogs'} replace />;
}
