import { getDb, getSqlite } from '../connection';
import { listDefinitions } from '../../modules/functions/service';
import type { FunctionDefinition } from '../../modules/functions/service';
import { managedFunctions } from '../../modules/training/managed';
import { LOOKUP_TYPES } from '../../modules/lookups/types';
import type { CatalogItemInfo, FieldDef, LookupItemInfo, RecordData } from '../../modules/records/dynamic-validator';
import { buildFilterRows, buildRecordSearchText } from '../../modules/records/indexer';
import { createRng, Rng } from './rng';

export interface PlanningSampleOptions {
  /** Tiền tố Mã CBVC của nhóm nhân sự mẫu (đã được seed bằng `seedSampleEmployees`). */
  prefix: string;
  /** Số dòng Quá trình công tác (có chức vụ/chức danh) thêm cho mỗi nhân sự. */
  workHistoryPerEmployee: number;
  /** Số mục quy hoạch mỗi nhân sự (1–3). */
  entriesPerEmployee: number;
  seed: number;
}

export interface PlanningSampleResult {
  entriesAdded: number;
  recordsAdded: number;
  standardsAdded: number;
}

const WORK_HISTORY_CODE = 'qua_trinh_cong_tac';
const EXCLUDED_TYPE_NAME = 'Nghỉ việc';
const PRO_CODE = 'trinh_do_chuyen_mon';
const POLITICAL_CODE = 'ly_luan_chinh_tri';
const CERT_CODE = 'chung_chi_boi_duong';

interface Position { id: number; code: string; rank: number | null }

interface Target {
  definition: FunctionDefinition;
  fields: FieldDef[];
  items: Map<number, CatalogItemInfo>;
  /** Id mục danh mục riêng theo mã. */
  itemByCode: Map<string, number>;
}

const pad = (n: number): string => String(n).padStart(2, '0');
const dateOf = (year: number, month: number): string => `${year}-${pad(month)}-01`;

/** Mục danh mục riêng của chức năng (ngoài 15 loại hệ thống) theo loại, từ danh mục thống nhất. */
type FunctionLookupItems = Map<string, { id: number; code: string; name: string }[]>;

function buildTarget(definition: FunctionDefinition, lookupItems: FunctionLookupItems): Target {
  const items = new Map<number, CatalogItemInfo>();
  const itemByCode = new Map<string, number>();
  for (const field of definition.fields) {
    if (field.type !== 'lookup') continue;
    for (const item of lookupItems.get(field.options.lookupType as string) ?? []) {
      items.set(item.id, { catalogId: 0, name: item.name, usable: true });
      itemByCode.set(item.code, item.id);
    }
  }
  for (const catalog of definition.catalogs) {
    for (const item of catalog.items.filter((i) => i.isActive && !i.deleted)) {
      items.set(item.id, { catalogId: catalog.id, name: item.name, usable: true });
      itemByCode.set(item.code, item.id);
    }
  }
  const fields: FieldDef[] = definition.fields.map((f) => ({
    id: f.id, key: f.key, label: f.label, type: f.type, required: f.required, filterable: f.filterable, options: f.options, deleted: false,
  }));
  return { definition, fields, items, itemByCode };
}

async function loadFunctionLookupItems(): Promise<FunctionLookupItems> {
  const rows = await getDb().selectFrom('lookup_items').select(['id', 'type', 'code', 'name']).where('deleted_at', 'is', null).where('is_active', '=', 1)
    .where('type', 'not in', LOOKUP_TYPES.map((t) => t.type)).orderBy('id').execute();
  const byType: FunctionLookupItems = new Map();
  for (const row of rows) byType.set(row.type, [...(byType.get(row.type) ?? []), row]);
  return byType;
}

async function loadTargets(): Promise<Map<string, Target>> {
  const lookupItems = await loadFunctionLookupItems();
  const wanted = new Set([WORK_HISTORY_CODE, PRO_CODE, POLITICAL_CODE, CERT_CODE]);
  const targets = new Map<string, Target>();
  for (const definition of await listDefinitions({ includeInactive: false, legacyCatalogs: true })) {
    if (wanted.has(definition.code)) targets.set(definition.code, buildTarget(definition, lookupItems));
  }
  for (const code of wanted) if (!targets.has(code)) throw new Error(`Thiếu chức năng mặc định ${code}; hãy chạy seed cơ bản trước.`);
  return targets;
}

/** Chức năng do Đào tạo quản lý; rỗng trên DB chưa có phân hệ Đào tạo (010) — dữ liệu cũ vẫn ghi thẳng để thử nâng cấp. */
async function loadManagedFunctionIds(): Promise<Set<number>> {
  const hasTraining = getSqlite().prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'training_courses'").get();
  if (!hasTraining) return new Set();
  return new Set((await getDb().transaction().execute((tx) => managedFunctions(tx))).keys());
}

async function loadPositions(): Promise<Position[]> {
  const rows = await getDb().selectFrom('lookup_items').select(['id', 'code', 'rank_level'])
    .where('type', '=', 'POSITION').where('deleted_at', 'is', null).where('is_active', '=', 1).orderBy('id').execute();
  return rows.map((r) => ({ id: r.id, code: r.code, rank: r.rank_level }));
}

// ---------------------------------------------------------------- tiêu chuẩn & nguồn tiêu chí

interface Standard {
  pro: string | null;
  political: string | null;
  /** Nhóm 1: có ít nhất 1 trong các chứng chỉ. */
  certsAny: string[];
  /** Nhóm 2: phải có đủ các chứng chỉ. */
  certsAll: string[];
  years: number;
}

/** Tiêu chuẩn mẫu theo cấp bậc: cấp càng cao càng đòi hỏi nhiều (cấp 1 chỉ cần trình độ chuyên môn). */
function standardForRank(rank: number): Standard {
  return {
    pro: rank >= 2 ? 'DAIHOC' : 'CAODANG',
    political: rank >= 4 ? 'CAO_CAP' : rank >= 3 ? 'TRUNG_CAP' : null,
    certsAny: rank >= 3 && rank < 4 ? ['QLNN_CV', 'QL_BENHVIEN', 'BDLD_PHONG'] : [],
    certsAll: rank >= 4 ? ['QLNN_CVC'] : [],
    years: rank >= 3 ? 2 : rank >= 2 ? 1 : 0,
  };
}

/** Đặt nguồn kinh nghiệm nếu chưa có (không ghi đè chỉnh sửa của ADMIN). */
function ensureCriteriaSources(targets: Map<string, Target>): void {
  const sqlite = getSqlite();
  if (sqlite.prepare("SELECT 1 FROM criteria_sources WHERE criterion = 'EXPERIENCE'").get()) return;
  const history = targets.get(WORK_HISTORY_CODE) as Target;
  const fieldId = (key: string): number => (history.fields.find((f) => f.key === key) as FieldDef).id;
  const excluded = [...history.items.entries()].filter(([, info]) => info.name === EXCLUDED_TYPE_NAME).map(([id]) => id);
  const fieldMap = {
    fromFieldId: fieldId('tu_ngay'), toFieldId: fieldId('den_ngay'), positionFieldId: fieldId('chuc_vu'), typeFieldId: fieldId('loai'), excludedTypeItemIds: excluded,
  };
  sqlite.prepare("INSERT INTO criteria_sources (criterion, function_id, field_id, field_map) VALUES ('EXPERIENCE', ?, NULL, ?)")
    .run(history.definition.id, JSON.stringify(fieldMap));
}

const DEFAULT_GROUP_NAME = 'Các khoa/phòng còn lại';
const DEMO_GROUP_POSITION_CODE = 'PHOTRUONGKHOA';
const DEMO_GROUP_NAME = 'Khối khoa lâm sàng mẫu';
const DEMO_GROUP_DEPARTMENTS = 2;

/** Thêm nhóm mặc định cho chức vụ có cấp mà chưa khai báo; trả số chức vụ được thêm. */
function ensureStandards(positions: Position[], targets: Map<string, Target>): number {
  const sqlite = getSqlite();
  const pro = targets.get(PRO_CODE) as Target;
  const political = targets.get(POLITICAL_CODE) as Target;
  const cert = targets.get(CERT_CODE) as Target;
  const exists = sqlite.prepare('SELECT 1 FROM position_standard_groups WHERE position_id = ? AND is_default = 1');
  const insert = sqlite.prepare(
    'INSERT INTO position_standard_groups (position_id, is_default, name, min_political_item_id, require_lower_experience, min_lower_years) VALUES (?, 1, ?, ?, ?, ?)',
  );
  const insertOption = sqlite.prepare('INSERT INTO position_standard_pro_options (group_id, slot, min_item_id) VALUES (?, 1, ?)');
  const insertCert = sqlite.prepare('INSERT INTO position_standard_certs (group_id, cert_group, catalog_item_id) VALUES (?, ?, ?)');
  let added = 0;
  for (const position of positions) {
    if (position.rank === null || exists.get(position.id)) continue;
    const std = standardForRank(position.rank);
    const groupId = Number(insert.run(
      position.id, DEFAULT_GROUP_NAME, std.political ? political.itemByCode.get(std.political) ?? null : null, std.years > 0 ? 1 : 0, std.years,
    ).lastInsertRowid);
    const proItem = std.pro ? pro.itemByCode.get(std.pro) : undefined;
    if (proItem !== undefined) insertOption.run(groupId, proItem);
    for (const [group, codes] of [['ANY', std.certsAny], ['ALL', std.certsAll]] as const) {
      for (const code of codes) {
        const id = cert.itemByCode.get(code);
        if (id !== undefined) insertCert.run(groupId, group, id);
      }
    }
    added += 1;
  }
  return added;
}

/**
 * Nhóm tự đặt mẫu cho "Phó trưởng khoa": 2 khoa/phòng đầu tiên, tiêu chí sao chép từ nhóm mặc định rồi đặt 2 phương án
 * trình độ (Thạc sĩ hoặc CKII). Chỉ tạo khi chức vụ có nhóm mặc định, chưa có nhóm này và còn đủ khoa/phòng; idempotent.
 */
function ensureDemoGroup(positions: Position[], targets: Map<string, Target>, departmentIds: number[]): void {
  const sqlite = getSqlite();
  const position = positions.find((p) => p.code === DEMO_GROUP_POSITION_CODE);
  if (!position || departmentIds.length < DEMO_GROUP_DEPARTMENTS) return;
  if (sqlite.prepare('SELECT 1 FROM position_standard_groups WHERE position_id = ? AND name = ?').get(position.id, DEMO_GROUP_NAME)) return;
  const base = sqlite.prepare('SELECT id, min_political_item_id, require_lower_experience, min_lower_years FROM position_standard_groups WHERE position_id = ? AND is_default = 1')
    .get(position.id) as { id: number; min_political_item_id: number | null; require_lower_experience: number; min_lower_years: number } | undefined;
  const pro = targets.get(PRO_CODE) as Target;
  const [ths, ckii] = [pro.itemByCode.get('THS'), pro.itemByCode.get('CKII')];
  if (!base || ths === undefined || ckii === undefined) return;
  const free = [...departmentIds].sort((a, b) => a - b).filter((id) => !sqlite.prepare('SELECT 1 FROM position_standard_group_departments WHERE position_id = ? AND department_id = ?').get(position.id, id));
  if (free.length < DEMO_GROUP_DEPARTMENTS) return;
  const groupId = Number(sqlite.prepare(
    'INSERT INTO position_standard_groups (position_id, is_default, name, sort_order, min_political_item_id, require_lower_experience, min_lower_years) VALUES (?, 0, ?, 1, ?, ?, ?)',
  ).run(position.id, DEMO_GROUP_NAME, base.min_political_item_id, base.require_lower_experience, base.min_lower_years).lastInsertRowid);
  for (const departmentId of free.slice(0, DEMO_GROUP_DEPARTMENTS)) {
    sqlite.prepare('INSERT INTO position_standard_group_departments (group_id, position_id, department_id) VALUES (?, ?, ?)').run(groupId, position.id, departmentId);
  }
  sqlite.prepare('INSERT INTO position_standard_pro_options (group_id, slot, min_item_id) VALUES (?, 1, ?), (?, 2, ?)').run(groupId, ths, groupId, ckii);
  sqlite.prepare('INSERT INTO position_standard_certs (group_id, cert_group, catalog_item_id) SELECT ?, cert_group, catalog_item_id FROM position_standard_certs WHERE group_id = ?').run(groupId, base.id);
}

// ---------------------------------------------------------------- bản ghi

interface Writer {
  write(target: Target, employeeId: number, data: RecordData): void;
}

function createWriter(lookups: Map<number, LookupItemInfo>): Writer {
  const sqlite = getSqlite();
  const insertRecord = sqlite.prepare('INSERT INTO function_records (function_id, employee_id, data, search_text) VALUES (?, ?, ?, ?)');
  const insertFilter = sqlite.prepare('INSERT INTO record_filter_values (record_id, field_id, employee_id, v_text, v_num, v_date) VALUES (?, ?, ?, ?, ?, ?)');
  return {
    write(target, employeeId, data) {
      const searchText = buildRecordSearchText(target.fields, data, target.items, new Map(), lookups);
      const recordId = Number(insertRecord.run(target.definition.id, employeeId, JSON.stringify(data), searchText).lastInsertRowid);
      for (const f of buildFilterRows(target.fields, data)) insertFilter.run(recordId, f.field_id, employeeId, f.v_text, f.v_num, f.v_date);
    },
  };
}

/** Chức vụ trong quá trình công tác: tiến dần về cấp cao hơn theo `progress` (0–1); một phần là chức vụ không cấp/"Không". */
function pickHistoryPosition(rng: Rng, progress: number, ranked: Position[], unranked: Position[]): Position {
  if (unranked.length > 0 && rng.chance(0.4)) return rng.pick(unranked);
  const limit = Math.max(1, Math.ceil(ranked.length * Math.min(1, 0.2 + progress)));
  return ranked[rng.int(0, limit - 1)];
}

function writeWorkHistory(writer: Writer, rng: Rng, target: Target, employeeId: number, count: number, positions: { ranked: Position[]; unranked: Position[]; titleIds: number[] }): number {
  const typeIds = [...target.items.entries()].filter(([, info]) => info.name !== EXCLUDED_TYPE_NAME).map(([id]) => id);
  let year = rng.int(1996, 2004);
  for (let i = 0; i < count; i += 1) {
    const span = rng.int(1, 2);
    const position = pickHistoryPosition(rng, i / count, positions.ranked, positions.unranked);
    const data: RecordData = {
      loai: rng.pick(typeIds), tu_ngay: dateOf(year, rng.int(1, 6)), noi_cong_tac: `Khoa ${rng.int(1, 20)}`,
      chuc_vu: position.id, so_qd: `${rng.int(1, 999)}/QĐ-${year}`, ngay_qd: dateOf(year, rng.int(1, 6)),
    };
    if (i < count - 1) data.den_ngay = dateOf(year + span, rng.int(7, 12));
    if (positions.titleIds.length > 0 && rng.chance(0.7)) data.chuc_danh = rng.pick(positions.titleIds);
    writer.write(target, employeeId, data);
    year += span;
  }
  return count;
}

/**
 * Trình độ/LLCT/chứng chỉ mẫu để rà soát có cả người đạt lẫn chưa đạt. Chức năng do Đào tạo, bồi dưỡng quản lý bị bỏ qua:
 * bản ghi của chúng chỉ sinh từ lớp (`seedTrainingSample`), không chèn thẳng.
 */
function writeQualifications(writer: Writer, rng: Rng, targets: Map<string, Target>, managed: Set<number>, employeeId: number): number {
  const pro = targets.get(PRO_CODE) as Target;
  const political = targets.get(POLITICAL_CODE) as Target;
  const cert = targets.get(CERT_CODE) as Target;
  const pick = (target: Target, codes: string[]): number => target.itemByCode.get(rng.pick(codes)) as number;
  let written = 0;
  const proCount = rng.int(1, 2);
  for (let i = 0; i < proCount; i += 1) {
    const level = pick(pro, ['TRUNGCAP', 'CAODANG', 'DAIHOC', 'DAIHOC', 'THS', 'CKI', 'CKII', 'TS']);
    if (managed.has(pro.definition.id)) continue;
    writer.write(pro, employeeId, { loai_bang: level, chuyen_nganh: 'Quản lý bệnh viện' });
    written += 1;
  }
  if (rng.chance(0.7)) {
    const level = pick(political, ['SO_CAP', 'TRUNG_CAP', 'TRUNG_CAP', 'CAO_CAP', 'CU_NHAN']);
    if (!managed.has(political.definition.id)) {
      writer.write(political, employeeId, { trinh_do: level });
      written += 1;
    }
  }
  if (rng.chance(0.5)) {
    const level = pick(cert, ['QLNN_CV', 'QLNN_CVC', 'QL_BENHVIEN', 'BDLD_PHONG', 'KHAC']);
    if (!managed.has(cert.definition.id)) {
      writer.write(cert, employeeId, { loai_chung_chi: level });
      written += 1;
    }
  }
  return written;
}

// ---------------------------------------------------------------- quy hoạch

function writeEntries(rng: Rng, employeeId: number, count: number, ranked: Position[], departmentIds: number[], insert: (row: unknown[]) => void): number {
  const used = new Set<string>();
  let slot = 0;
  for (let attempt = 0; slot < count && attempt < 20; attempt += 1) {
    const position = rng.pick(ranked);
    const departmentId = rng.pick(departmentIds);
    const key = `${position.id}-${departmentId}`;
    if (used.has(key)) continue;
    used.add(key);
    slot += 1;
    const expired = rng.chance(0.1);
    const start = expired ? 2015 : rng.int(2021, 2025);
    insert([employeeId, slot, position.id, departmentId, start, start + 5, `${rng.int(1, 999)}/QĐ-QH-${start}`]);
  }
  return slot;
}

/**
 * Dữ liệu mẫu cho Quy hoạch (idempotent, 1 transaction): tiêu chuẩn chức vụ có cấp, nguồn tiêu chí còn thiếu, và với mỗi
 * nhân sự mẫu chưa có mục quy hoạch: dòng QTCT có chức vụ/chức danh, trình độ/LLCT/chứng chỉ, mục quy hoạch. Cần seed cơ bản
 * và nhân sự mẫu (`seedSampleEmployees`) trước.
 */
export async function seedPlanningSample(options: PlanningSampleOptions): Promise<PlanningSampleResult> {
  const targets = await loadTargets();
  const managed = await loadManagedFunctionIds();
  const positions = await loadPositions();
  const ranked = positions.filter((p) => p.rank !== null).sort((a, b) => (a.rank as number) - (b.rank as number));
  if (ranked.length === 0) throw new Error('Chưa có chức vụ nào có cấp bậc; hãy chạy seed cơ bản trước.');
  const unranked = positions.filter((p) => p.rank === null);
  const lookupRows = await getDb().selectFrom('lookup_items').select(['id', 'type', 'name']).where('deleted_at', 'is', null)
    .where((eb) => eb.or([eb('type', 'in', ['POSITION', 'PROFESSIONAL_TITLE']), eb('type', 'not in', LOOKUP_TYPES.map((t) => t.type))])).execute();
  const lookups = new Map<number, LookupItemInfo>(lookupRows.map((r) => [r.id, { type: r.type, name: r.name, usable: true }]));
  const titleIds = lookupRows.filter((r) => r.type === 'PROFESSIONAL_TITLE').map((r) => r.id);
  const departmentIds = (await getDb().selectFrom('departments').select('id').where('deleted_at', 'is', null).execute()).map((d) => d.id);

  const sqlite = getSqlite();
  const employees = sqlite.prepare('SELECT id FROM employees WHERE staff_code LIKE ? AND deleted_at IS NULL ORDER BY id').all(`${options.prefix}%`) as { id: number }[];
  const planned = new Set((sqlite.prepare('SELECT DISTINCT employee_id FROM planning_entries').all() as { employee_id: number }[]).map((r) => r.employee_id));
  const insertEntry = sqlite.prepare(
    'INSERT INTO planning_entries (employee_id, slot, position_id, department_id, term_start_year, term_end_year, decision_no) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  const writer = createWriter(lookups);
  const result: PlanningSampleResult = { entriesAdded: 0, recordsAdded: 0, standardsAdded: 0 };

  sqlite.transaction(() => {
    result.standardsAdded = ensureStandards(positions, targets);
    ensureDemoGroup(positions, targets, departmentIds);
    ensureCriteriaSources(targets);
    for (const { id } of employees) {
      if (planned.has(id)) continue;
      const rng = createRng(options.seed * 1_000_003 + id);
      result.recordsAdded += writeWorkHistory(writer, rng, targets.get(WORK_HISTORY_CODE) as Target, id, options.workHistoryPerEmployee, { ranked, unranked, titleIds });
      result.recordsAdded += writeQualifications(writer, rng, targets, managed, id);
      result.entriesAdded += writeEntries(rng, id, options.entriesPerEmployee, ranked, departmentIds, (row) => void insertEntry.run(...row));
    }
  })();
  return result;
}
