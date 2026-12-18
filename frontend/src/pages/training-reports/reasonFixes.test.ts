import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fixOf, REASON_FIXES, UNKNOWN_REASON_FIX } from './reasonFixes';

const FACTS_PATH = 'backend/src/modules/training-reports/facts.ts';
/** Chạy từ thư mục `frontend` (npm -w) hoặc từ gốc repo: thử cả hai. */
const FACTS = [resolve(process.cwd(), '..', FACTS_PATH), resolve(process.cwd(), FACTS_PATH)].find((path) => existsSync(path)) as string;

/** Chuỗi lý do/cảnh báo khai báo trong các khối `REASON = {…}` và `WARNING = {…}` của backend. */
function backendReasons(): string[] {
  const source = readFileSync(FACTS, 'utf8');
  const blocks = [...source.matchAll(/export const (?:REASON|WARNING) = \{([\s\S]*?)\} as const;/g)];
  return blocks.flatMap((block) => [...block[1].matchAll(/:\s*'([^']+)'/g)].map((match) => match[1]));
}

describe('bảng lý do → cách sửa', () => {
  it('đối chiếu với REASON/WARNING của backend: không lý do nào thiếu và không có khóa thừa', () => {
    const reasons = backendReasons();
    expect(reasons.length).toBeGreaterThanOrEqual(14);
    expect(reasons.filter((reason) => !(reason in REASON_FIXES))).toEqual([]);
    expect(Object.keys(REASON_FIXES).filter((reason) => !reasons.includes(reason))).toEqual([]);
  });

  it('lý do chỉ ở hồ sơ không có nút Mở lớp; lý do cấu hình không có nút lớp/hồ sơ', () => {
    expect(fixOf('Thiếu dân tộc trong hồ sơ nhân sự')).toEqual({ employee: true });
    expect(fixOf('Chức danh nghề nghiệp chưa có nhóm vị trí việc làm (Cấu hình báo cáo)')).toEqual({ config: '#chuc-danh' });
    expect(fixOf('Thiếu phạm vi học (trong nước/nước ngoài)')).toEqual({ course: true });
  });

  it('lý do lạ: hiện cả hai nút', () => {
    expect(fixOf('Lý do mới của backend')).toBe(UNKNOWN_REASON_FIX);
  });
});
