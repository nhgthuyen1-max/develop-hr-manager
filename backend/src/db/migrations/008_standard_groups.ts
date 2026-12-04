import { Kysely, Migration, sql } from 'kysely';

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ','now')`;

/** Tên nhóm mặc định (hằng số; không đổi tên, không xóa). */
export const DEFAULT_GROUP_NAME = 'Các khoa/phòng còn lại';

/**
 * Tiêu chuẩn chức vụ theo nhóm khoa/phòng (PLAN-QUY-HOACH mục 11.5):
 * - mỗi dòng `position_standards` cũ → 1 nhóm mặc định (giữ tiêu chí, version, updated_*); `min_pro_item_id` → phương án 1;
 * - chứng chỉ chuyển theo nhóm; bảng cũ bị xóa.
 * Dựng lại bảng theo cách của 006 (chép sang bảng tạm → xóa → tạo lại); `defer_foreign_keys` hoãn kiểm tra FK đến COMMIT.
 */
const STATEMENTS: string[] = [
  `CREATE TABLE position_standard_certs_old AS SELECT position_id, cert_group, catalog_item_id FROM position_standard_certs`,
  `DROP TABLE position_standard_certs`,

  `CREATE TABLE position_standard_groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    position_id INTEGER NOT NULL REFERENCES lookup_items(id),
    is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0,1)),
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    min_political_item_id INTEGER REFERENCES function_catalog_items(id),
    require_lower_experience INTEGER NOT NULL DEFAULT 0 CHECK (require_lower_experience IN (0,1)),
    min_lower_years REAL NOT NULL DEFAULT 0 CHECK (min_lower_years >= 0),
    note TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT (${NOW}),
    updated_by INTEGER REFERENCES users(id),
    UNIQUE (position_id, name)
  )`,
  `CREATE UNIQUE INDEX ux_standard_groups_default ON position_standard_groups(position_id) WHERE is_default = 1`,

  `CREATE TABLE position_standard_group_departments (
    group_id INTEGER NOT NULL REFERENCES position_standard_groups(id),
    position_id INTEGER NOT NULL REFERENCES lookup_items(id),
    department_id INTEGER NOT NULL REFERENCES departments(id),
    PRIMARY KEY (group_id, department_id),
    UNIQUE (position_id, department_id)
  )`,

  `CREATE TABLE position_standard_pro_options (
    group_id INTEGER NOT NULL REFERENCES position_standard_groups(id),
    slot INTEGER NOT NULL CHECK (slot IN (1,2)),
    min_item_id INTEGER NOT NULL REFERENCES function_catalog_items(id),
    PRIMARY KEY (group_id, slot)
  )`,

  `CREATE TABLE position_standard_pro_majors (
    group_id INTEGER NOT NULL,
    slot INTEGER NOT NULL,
    catalog_item_id INTEGER NOT NULL REFERENCES function_catalog_items(id),
    PRIMARY KEY (group_id, slot, catalog_item_id),
    FOREIGN KEY (group_id, slot) REFERENCES position_standard_pro_options(group_id, slot)
  )`,

  `CREATE TABLE position_standard_certs (
    group_id INTEGER NOT NULL REFERENCES position_standard_groups(id),
    cert_group TEXT NOT NULL CHECK (cert_group IN ('ANY','ALL')),
    catalog_item_id INTEGER NOT NULL REFERENCES function_catalog_items(id),
    PRIMARY KEY (group_id, cert_group, catalog_item_id)
  )`,

  `INSERT INTO position_standard_groups
      (position_id, is_default, name, sort_order, min_political_item_id, require_lower_experience, min_lower_years, note, version, updated_at, updated_by)
    SELECT position_id, 1, '${DEFAULT_GROUP_NAME}', 0, min_political_item_id, require_lower_experience, min_lower_years, note, version, updated_at, updated_by
    FROM position_standards ORDER BY position_id`,
  `INSERT INTO position_standard_pro_options (group_id, slot, min_item_id)
    SELECT g.id, 1, s.min_pro_item_id FROM position_standards s
    JOIN position_standard_groups g ON g.position_id = s.position_id AND g.is_default = 1
    WHERE s.min_pro_item_id IS NOT NULL`,
  `INSERT INTO position_standard_certs (group_id, cert_group, catalog_item_id)
    SELECT g.id, c.cert_group, c.catalog_item_id FROM position_standard_certs_old c
    JOIN position_standard_groups g ON g.position_id = c.position_id AND g.is_default = 1`,

  `DROP TABLE position_standard_certs_old`,
  `DROP TABLE position_standards`,
];

export const migration008StandardGroups: Migration = {
  async up(db: Kysely<unknown>) {
    await db.transaction().execute(async (tx) => {
      await sql.raw('PRAGMA defer_foreign_keys = ON').execute(tx);
      for (const statement of STATEMENTS) await sql.raw(statement).execute(tx);
    });
  },
};
