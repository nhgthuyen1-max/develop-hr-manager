/** "Hồ sơ mở gần đây": chỉ lưu trên trình duyệt này (localStorage), tối đa 5 mục, mới nhất trước. */
export interface RecentProfile {
  id: number;
  staffCode: string;
  fullName: string;
}

const KEY = 'hr.recentProfiles';
const MAX_ITEMS = 5;

const isRecentProfile = (value: unknown): value is RecentProfile => {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'number' && typeof item.staffCode === 'string' && typeof item.fullName === 'string';
};

export function readRecentProfiles(): RecentProfile[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isRecentProfile).slice(0, MAX_ITEMS) : [];
  } catch {
    return []; // localStorage bị chặn hoặc dữ liệu hỏng
  }
}

export function rememberProfile(profile: RecentProfile): void {
  const next = [profile, ...readRecentProfiles().filter((item) => item.id !== profile.id)].slice(0, MAX_ITEMS);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // localStorage bị chặn: bỏ qua, chỉ mất tính năng "gần đây"
  }
}

/** Xóa danh sách khi đăng xuất/hết phiên để người dùng kế tiếp trên máy dùng chung không thấy. */
export function clearRecentProfiles(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // localStorage bị chặn: không có gì để xóa
  }
}
