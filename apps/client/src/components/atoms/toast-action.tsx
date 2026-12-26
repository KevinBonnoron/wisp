import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useFocusable } from '@/lib/spatial-nav';

interface Props {
  toastId: string;
  label: string;
  onSelect: () => void;
}

// Sonner's own action button is out of a gamepad's reach.
export function ToastAction({ toastId, label, onSelect }: Props) {
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey: `toast-${toastId}` });
  return (
    <Button
      ref={ref}
      size="sm"
      data-focused={focused || undefined}
      className="shrink-0 ring-sky-400 data-[focused=true]:ring-2"
      onClick={() => {
        toast.dismiss(toastId);
        onSelect();
      }}
    >
      {label}
    </Button>
  );
}
