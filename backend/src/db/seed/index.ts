import type { AppConfig } from '../../config';
import { migrateWithBackup } from '../migrate-safely';
import { ADMIN_USERNAME, seedBase } from './base';
import { seedDemo } from './demo';
import { seedLarge } from './large';

export type SeedMode = 'base' | 'demo' | 'large';

export const isSeedMode = (value: string): value is SeedMode => value === 'base' || value === 'demo' || value === 'large';

/**
 * Chạy migration rồi seed: `base` (admin, danh mục chung, 9 chức năng), `demo` (+50 nhân sự) hoặc `large` (+3.000 nhân sự).
 * Trả các dòng thông báo để CLI in ra; mật khẩu admin chỉ xuất hiện đúng lần tạo tài khoản.
 */
export async function runSeed(config: AppConfig, mode: SeedMode): Promise<string[]> {
  const lines: string[] = [];
  await migrateWithBackup(config);
  const base = await seedBase();
  if (base.adminPassword) {
    lines.push(`Đã tạo tài khoản ${ADMIN_USERNAME}, mật khẩu: ${base.adminPassword}`);
    lines.push('Hãy ghi lại mật khẩu này (chỉ hiện một lần); hệ thống bắt đổi mật khẩu ở lần đăng nhập đầu.');
  } else {
    lines.push(`Tài khoản ${ADMIN_USERNAME} đã có, giữ nguyên.`);
  }
  lines.push(`Danh mục chung: thêm ${base.lookupsAdded} mục; chức năng mặc định: thêm ${base.functionsAdded}.`);
  if (mode !== 'base') {
    const sample = mode === 'demo' ? await seedDemo() : await seedLarge();
    lines.push(`Dữ liệu ${mode}: thêm ${sample.employeesAdded} nhân sự, ${sample.recordsAdded} bản ghi chức năng.`);
  }
  return lines;
}
