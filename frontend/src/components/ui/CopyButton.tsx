import { Copy } from 'lucide-react';
import { Button } from './Button';
import { useToast } from './Toast';

/** Sao chép `text` vào clipboard; báo toast kết quả. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const toast = useToast();
  return (
    <Button
      size="sm"
      aria-label={label}
      icon={<Copy className="h-4 w-4" aria-hidden="true" />}
      onClick={() => {
        navigator.clipboard?.writeText(text).then(
          () => toast.info('Đã sao chép.'),
          () => toast.error('Không sao chép được, hãy chọn và sao chép thủ công.'),
        );
      }}
    >
      Sao chép
    </Button>
  );
}
