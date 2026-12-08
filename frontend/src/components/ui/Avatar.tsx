import { cn } from '../../utils/cn';

export type AvatarSize = 24 | 32 | 40 | 64 | 96;

export interface AvatarProps {
  name: string;
  src?: string | null;
  size?: AvatarSize;
  /** Khóa chọn màu (id nhân sự): cùng khóa luôn cùng màu. Mặc định băm từ `name`. */
  seed?: number | string;
  /** Có `alt` thì avatar là hình có nghĩa (vd "Ảnh đại diện của …"); không có thì trang trí. */
  alt?: string;
  className?: string;
}

/** 6 cặp nền/chữ (UI-SPEC 19.4.1), tương phản ≥ 7:1. */
const PALETTE = [
  'bg-[#E0E7FF] text-[#3730A3]',
  'bg-[#DCFCE7] text-[#166534]',
  'bg-[#FEF3C7] text-[#92400E]',
  'bg-[#FCE7F3] text-[#9D174D]',
  'bg-[#E0F2FE] text-[#075985]',
  'bg-[#F3E8FF] text-[#6B21A8]',
];

const SIZE_CLASS: Record<AvatarSize, string> = {
  24: 'h-6 w-6 text-xs',
  32: 'h-8 w-8 text-sm',
  40: 'h-10 w-10 text-base',
  64: 'h-16 w-16 text-2xl',
  96: 'h-24 w-24 text-3xl',
};

export const colorIndex = (seed: number | string): number => {
  if (typeof seed === 'number') return Math.abs(Math.trunc(seed)) % PALETTE.length;
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % PALETTE.length;
};

/** Chữ cái đầu của họ tên; rỗng thì "?". */
export const initialOf = (name: string): string => (name.trim().charAt(0) || '?').toUpperCase();

export function Avatar({ name, src, size = 32, seed, alt, className }: AvatarProps) {
  const box = cn('shrink-0 rounded-full', SIZE_CLASS[size], className);
  if (src) return <img src={src} alt={alt ?? ''} className={cn(box, 'object-cover')} />;
  return (
    <span
      {...(alt ? { role: 'img', 'aria-label': alt } : { 'aria-hidden': true })}
      className={cn('flex items-center justify-center font-semibold', box, PALETTE[colorIndex(seed ?? name)])}
    >
      {initialOf(name)}
    </span>
  );
}
