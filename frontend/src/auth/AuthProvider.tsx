import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clearRecentProfiles } from '../utils/recentProfiles';
import { fetchMe, logout as logoutRequest, type User } from '../api/auth';
import { isApiError, onApiError } from '../api/client';
import { useToast } from '../components/ui/Toast';

export const ME_QUERY_KEY = ['me'] as const;
export const SESSION_EXPIRED_MESSAGE = 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.';

/** Các đường dẫn mà 401 là kết quả bình thường (chưa đăng nhập / sai mật khẩu), không phải hết phiên. */
const SILENT_401_PATHS = new Set(['/auth/login', '/auth/me']);

export interface AuthContextValue {
  /** `null` khi chưa đăng nhập. */
  user: User | null;
  isLoading: boolean;
  error: unknown;
  refetch: () => void;
  /** `true` khi người dùng vừa chủ động đăng xuất (guard về /login không kèm `?next`). */
  signedOut: boolean;
  setUser: (user: User) => void;
  /** Đăng xuất phía server và xóa toàn bộ cache phía client. */
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth phải nằm trong <AuthProvider>');
  return value;
}

/** Ẩn nút quản trị/xóa với USER (backend vẫn kiểm tra quyền). */
export function useIsAdmin(): boolean {
  return useAuth().user?.role === 'ADMIN';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [signedOut, setSignedOut] = useState(false);

  const query = useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: async (): Promise<User | null> => {
      try {
        return await fetchMe();
      } catch (error) {
        if (isApiError(error) && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: Infinity,
    retry: false,
  });

  const clearSession = useCallback(() => {
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== ME_QUERY_KEY[0] });
    queryClient.setQueryData(ME_QUERY_KEY, null);
    clearRecentProfiles();
  }, [queryClient]);

  useEffect(
    () =>
      onApiError((error, request) => {
        if (error.status === 401 && !SILENT_401_PATHS.has(request.path)) {
          clearSession();
          toast.error(SESSION_EXPIRED_MESSAGE);
        } else if (error.status === 403 && error.code === 'PASSWORD_CHANGE_REQUIRED') {
          void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
        }
      }),
    [clearSession, queryClient, toast],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user: query.data ?? null,
      isLoading: query.isPending,
      error: query.error,
      refetch: () => void query.refetch(),
      signedOut,
      setUser: (user) => {
        setSignedOut(false);
        queryClient.setQueryData(ME_QUERY_KEY, user);
      },
      logout: async () => {
        try {
          await logoutRequest();
        } finally {
          setSignedOut(true);
          clearSession();
        }
      },
    }),
    [query, queryClient, clearSession, signedOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
