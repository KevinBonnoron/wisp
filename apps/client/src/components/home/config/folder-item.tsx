import { Folder } from 'lucide-react';
import type { ReactNode } from 'react';

interface Props {
  name: string;
  badge?: string;
  path?: string;
  action?: ReactNode;
  children?: ReactNode;
}

export function FolderItem({ name, badge, path, action, children }: Props) {
  return (
    <li className="flex flex-col gap-4 px-4 py-3">
      <div className="flex items-center gap-3">
        <Folder className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            {name}
            {badge ? <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{badge}</span> : null}
          </p>
          {path ? <p className="mt-0.5 break-all font-mono text-xs text-muted-foreground">{path}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </li>
  );
}
