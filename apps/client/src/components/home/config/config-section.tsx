import type { ReactNode } from 'react';

interface Props {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}

export function ConfigSection({ title, description, action, children }: Props) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex min-h-8 items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{title}</h2>
          {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </div>
      <div className="rounded-xl border bg-card">{children}</div>
    </section>
  );
}
