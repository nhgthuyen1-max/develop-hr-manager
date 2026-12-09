import { describe, expect, it } from 'vitest';
import type { FunctionField } from '../../../api/functions';
import { isDraftChanged, optionsFor, toDraft, toPutBody } from './mapOptions';

const field = (key: string, type: FunctionField['type'], options: FunctionField['options'] = {}): FunctionField => ({
  id: key.length, functionId: 1, key, label: key.toUpperCase(), type, required: false, sortOrder: 1, filterable: false, showInList: true, options,
});

const fields = [
  field('noi_dao_tao', 'text'), field('chuyen_nganh', 'text'), field('ngay_cap', 'date'),
  field('nam', 'number', { integer: true }), field('so_tien', 'number', {}), field('loai_bang', 'text'),
];

describe('optionsFor', () => {
  const draft = toDraft({});

  it('"Không ánh xạ" đứng đầu; chỉ trường đúng kiểu; số phải là số nguyên; bỏ trường mức', () => {
    expect(optionsFor('SCHOOL', fields, 'loai_bang', draft).map((o) => o.value)).toEqual(['', 'noi_dao_tao', 'chuyen_nganh']);
    expect(optionsFor('END_DATE', fields, 'loai_bang', draft).map((o) => o.value)).toEqual(['', 'ngay_cap']);
    expect(optionsFor('END_YEAR', fields, 'loai_bang', draft).map((o) => o.value)).toEqual(['', 'nam']);
  });

  it('trường đã chọn ở dòng khác bị khóa kèm chú thích; dòng đang chọn nó thì không', () => {
    const current = toDraft({ SCHOOL: 'noi_dao_tao' });
    const other = optionsFor('CLASS_NAME', fields, null, current).find((o) => o.value === 'noi_dao_tao');
    expect(other).toMatchObject({ disabled: true, label: 'NOI_DAO_TAO (đã chọn ở dòng khác)' });
    expect(optionsFor('SCHOOL', fields, null, current).find((o) => o.value === 'noi_dao_tao')?.disabled).toBeFalsy();
  });

  it('giá trị đang lưu mà trường đã xóa/sai kiểu vẫn hiện kèm "(không còn dùng được)"', () => {
    const current = toDraft({ END_YEAR: 'da_xoa' });
    expect(optionsFor('END_YEAR', fields, null, current).at(-1)).toEqual({ value: 'da_xoa', label: 'da_xoa (không còn dùng được)' });
  });
});

describe('draft', () => {
  it('toPutBody gửi đủ 5 khóa, rỗng → null; isDraftChanged so với bản đã lưu', () => {
    const saved = toDraft({ SCHOOL: 'noi_dao_tao' });
    expect(toPutBody(saved)).toEqual({ CLASS_NAME: null, START_DATE: null, END_DATE: null, END_YEAR: null, SCHOOL: 'noi_dao_tao' });
    expect(isDraftChanged(saved, saved)).toBe(false);
    expect(isDraftChanged({ ...saved, SCHOOL: '' }, saved)).toBe(true);
  });
});
