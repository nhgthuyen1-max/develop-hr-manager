import { useCallback, useState } from 'react';

export type Density = 'comfortable' | 'compact';

const DENSITY_KEY = 'hr.density';

function readDensity(): Density {
  try {
    return window.localStorage.getItem(DENSITY_KEY) === 'compact' ? 'compact' : 'comfortable';
  } catch {
    return 'comfortable'; // localStorage bị chặn: dùng mặc định
  }
}

/** Mật độ bảng (Thoáng/Gọn), nhớ theo trình duyệt trong `hr.density`; mặc định Thoáng. */
export function useDensity(): [Density, (next: Density) => void] {
  const [density, setDensityState] = useState<Density>(readDensity);
  const setDensity = useCallback((next: Density) => {
    setDensityState(next);
    try {
      window.localStorage.setItem(DENSITY_KEY, next);
    } catch {
      // Không lưu được thì chỉ áp dụng cho phiên hiện tại.
    }
  }, []);
  return [density, setDensity];
}

const OPTIONS: Array<{ value: Density; label: string }> = [
  { value: 'comfortable', label: 'Thoáng' },
  { value: 'compact', label: 'Gọn' },
];

export function DensityToggle({ value, onChange }: { value: Density; onChange: (next: Density) => void }) {
  return (
    <div role="group" aria-label="Mật độ bảng" className="flex items-center gap-2 text-sm text-ink-600">
      Mật độ:
      <div className="inline-flex overflow-hidden rounded border border-line-strong">
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={
              value === option.value
                ? 'h-8 bg-primary-50 px-3 font-medium text-primary-700'
                : 'h-8 bg-surface px-3 text-ink-700 hover:bg-surface-muted'
            }
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
