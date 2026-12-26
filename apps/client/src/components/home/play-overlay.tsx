import { Play } from 'lucide-react';

export function PlayOverlay() {
  return (
    <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-[inherit] bg-black/40 opacity-0 transition group-hover/tile:opacity-100 group-focus-visible:opacity-100 group-data-[focused=true]:opacity-100" aria-hidden="true">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-black shadow-lg">
        <Play className="ml-0.5 h-5 w-5 fill-current" />
      </span>
    </span>
  );
}
