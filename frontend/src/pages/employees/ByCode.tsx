import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isApiError } from '../../api/client';
import { employeeQueryKey, fetchEmployeeByCode } from '../../api/employees';
import { PageHeader } from '../../components/layout/PageHeader';
import { ErrorState } from '../../components/ui/EmptyState';
import { cleanStaffCode, STAFF_CODE_MAX } from './employeeForm';
import { ResourceNotFound } from '../errors/ErrorPages';

/** `/employees/code/:staffCode`: tra mã rồi chuyển (replace) tới `/employees/:id`. */
export function EmployeeByCodePage() {
  const { staffCode = '' } = useParams();
  const code = cleanStaffCode(staffCode);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const tooLong = code.length > STAFF_CODE_MAX;
  const query = useQuery({ queryKey: ['employee-by-code', code], queryFn: () => fetchEmployeeByCode(code), enabled: !tooLong && code !== '', retry: false });

  useEffect(() => {
    if (!query.data) return;
    queryClient.setQueryData(employeeQueryKey(query.data.id), query.data);
    navigate(`/employees/${query.data.id}`, { replace: true });
  }, [query.data, navigate, queryClient]);

  const notFound = tooLong || code === '' || (isApiError(query.error) && query.error.status === 404);
  if (notFound) {
    return (
      <ResourceNotFound
        title="Không tìm thấy hồ sơ"
        description={
          <>
            Không tìm thấy hồ sơ có Mã CBVC <strong className="font-mono">{code}</strong>. Kiểm tra lại mã hoặc tìm theo họ tên.
          </>
        }
        to={`/employees?q=${encodeURIComponent(code)}`}
      />
    );
  }
  if (query.isError) return <ErrorState title={`Không tìm được hồ sơ ${code}`} error={query.error} onRetry={() => void query.refetch()} />;
  return (
    <>
      <PageHeader title="Mở hồ sơ theo Mã CBVC" breadcrumb={[{ label: 'Nhân sự' }, { label: 'Danh sách', to: '/employees' }, { label: 'Mở theo Mã CBVC' }]} />
      <p role="status">Đang tìm hồ sơ {code}…</p>
    </>
  );
}
