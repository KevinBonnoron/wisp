import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/shell/empty-state';
import { Button } from '@/components/ui/button';

export function LoadFailed({ title, onRetry }: { title: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <EmptyState icon={AlertTriangle} title={title}>
      <Button onClick={onRetry}>{t('common.retry')}</Button>
    </EmptyState>
  );
}
