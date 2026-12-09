import { registerLookupCatalogEntity, registerLookupFieldEntity } from '../catalogs/entity';
import { registerFunctionEntities } from '../functions/entity';
import { registerEmployeeEntity } from '../employees/entity';
import { registerDepartmentEntity } from '../departments/entity';
import { registerLibraryEntity } from '../library/entity';
import { registerLookupEntity } from '../lookups/entity';
import { registerPlanningEntryEntity } from '../planning/entity';
import { registerRecordEntity } from '../records/entity';
import { registerTrainingCourseEntity } from '../training/entity';
import { registerUnitEntity } from '../units/entity';

/**
 * Đối tượng đã đăng ký vào khung xóa an toàn (PLAN 5.6). Mỗi module nghiệp vụ khai báo
 * định nghĩa của mình (`<module>/entity.ts`); thêm đối tượng mới thì gọi ở đây.
 */
export function registerBuiltInEntities(): void {
  registerUnitEntity();
  registerDepartmentEntity();
  registerLibraryEntity();
  registerLookupEntity();
  registerLookupCatalogEntity();
  registerLookupFieldEntity();
  registerEmployeeEntity();
  registerFunctionEntities();
  registerRecordEntity();
  registerTrainingCourseEntity();
  registerPlanningEntryEntity();
}
