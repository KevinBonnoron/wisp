import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { LaunchError } from '@/hooks/use-launch-session';

interface Props {
  error: LaunchError | null;
  onClose: () => void;
}

export function LaunchDetailsDialog({ error, onClose }: Props) {
  const { t } = useTranslation();
  return (
    <Dialog open={error !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[80vh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{error?.title ?? t('home.failedToStart')}</DialogTitle>
        </DialogHeader>
        <pre className="min-h-0 overflow-auto whitespace-pre-wrap break-words rounded bg-muted/40 p-3 text-xs">{error?.details}</pre>
      </DialogContent>
    </Dialog>
  );
}
