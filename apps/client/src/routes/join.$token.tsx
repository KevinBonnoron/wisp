import { useForm } from '@tanstack/react-form';
import { useMutation, useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { lookupInvite } from '@/clients/invites.client';
import { claimParticipant } from '@/clients/participants.client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export const Route = createFileRoute('/join/$token')({
  component: JoinPage,
});

function JoinPage() {
  const { t } = useTranslation();
  const { token } = Route.useParams();

  const lookup = useQuery({
    queryKey: ['invite-lookup', token],
    queryFn: () => lookupInvite(token),
    retry: false,
  });

  const claim = useMutation({
    mutationFn: (displayName: string) => claimParticipant(token, displayName),
    onSuccess: ({ sessionId, participantToken }) => {
      try {
        localStorage.setItem(`wisp:participant:${sessionId}`, participantToken);
      } catch {}
      window.location.replace(`/s/${sessionId}/`);
    },
  });

  const form = useForm({
    defaultValues: { name: '' },
    onSubmit: ({ value }) => claim.mutate(value.name.trim()),
  });

  if (lookup.isLoading) {
    return (
      <Screen>
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </Screen>
    );
  }

  if (lookup.isError || !lookup.data) {
    return (
      <Screen>
        <div className="text-base font-medium text-destructive">{t('join.error')}</div>
      </Screen>
    );
  }

  return (
    <Screen>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          form.handleSubmit();
        }}
        className="w-full max-w-sm flex-col gap-4 flex"
      >
        <div className="text-center">
          <div className="text-lg font-semibold">{t('join.title')}</div>
          <p className="text-sm text-muted-foreground">{t('join.subtitle')}</p>
        </div>
        <div className="flex flex-col gap-1.5 text-sm">
          <label htmlFor="join-name" className="font-medium">
            {t('join.nameLabel')}
          </label>
          <form.Field name="name">{(field) => <Input id="join-name" value={field.state.value} onChange={(e) => field.handleChange(e.target.value)} onBlur={field.handleBlur} placeholder={t('join.namePlaceholder')} maxLength={64} autoFocus />}</form.Field>
        </div>
        {claim.isError ? <p className="text-sm text-destructive">{t('join.error')}</p> : null}
        <form.Subscribe selector={(s) => !s.values.name.trim()}>
          {(empty) => (
            <Button type="submit" disabled={empty || claim.isPending}>
              {claim.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {claim.isPending ? t('join.joining') : t('join.submit')}
            </Button>
          )}
        </form.Subscribe>
      </form>
    </Screen>
  );
}

function Screen({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="flex flex-col items-center gap-3 text-center">{children}</div>
    </div>
  );
}
