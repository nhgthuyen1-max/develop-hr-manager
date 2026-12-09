import type { ReactNode } from 'react';
import { Card, CardHeader } from '../../components/ui/Card';

export interface FormSectionProps {
  /** Mã định danh dùng cho mục lục (`SectionNav`) và `aria-labelledby`. */
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}

export const sectionDomId = (id: string): string => `form-section-${id}`;

/** Một nhóm trường của form: thẻ có tiêu đề (UI-SPEC 19.6.3). Lưới trường do nơi dùng quyết định. */
export function FormSection({ id, title, description, children }: FormSectionProps) {
  const headingId = `${sectionDomId(id)}-title`;
  return (
    <Card id={sectionDomId(id)} role="region" aria-labelledby={headingId} className="scroll-mt-20">
      <CardHeader id={headingId} title={title} description={description} divider />
      <div className="px-5 py-4">{children}</div>
    </Card>
  );
}

export interface SectionNavItem {
  id: string;
  title: string;
  hasError?: boolean;
}

/** Mục lục các nhóm của tab đang xem (chỉ hiện ≥ 1280px); bấm để cuộn tới nhóm. */
export function SectionNav({ items }: { items: SectionNavItem[] }) {
  if (items.length < 2) return null;
  return (
    <nav aria-label="Mục lục form" className="sticky top-20 hidden w-48 shrink-0 self-start xl:block">
      <ul className="flex flex-col gap-1 border-l border-line">
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={`#${sectionDomId(item.id)}`}
              className="-ml-px flex items-center gap-2 border-l-2 border-transparent px-3 py-1.5 text-sm text-ink-600 hover:border-primary-600 hover:text-primary-700"
              onClick={(event) => {
                event.preventDefault();
                document.getElementById(sectionDomId(item.id))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
            >
              {item.title}
              {item.hasError && (
                <>
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-danger-700" />
                  <span className="sr-only">(có lỗi)</span>
                </>
              )}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
