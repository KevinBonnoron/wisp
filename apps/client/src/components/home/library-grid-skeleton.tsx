import { useLibraryColumns } from '@/hooks/use-library-columns';

export function LibraryGridSkeleton() {
  const { ref, count, gap, rowGap, rowHeight } = useLibraryColumns();
  const tiles = count * Math.ceil(window.innerHeight / rowHeight);
  return (
    <div ref={ref} className="grid animate-pulse" style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`, gap: `${rowGap}px ${gap}px` }}>
      {Array.from({ length: tiles }, (_, index) => index).map((index) => (
        <div key={index}>
          <div data-slot="card" className="aspect-[2/3] rounded-lg bg-card" />
          <div className="mt-2 flex h-9 flex-col gap-2 pt-1">
            <div className="h-3 w-3/4 rounded bg-card" />
            <div className="h-2.5 w-1/2 rounded bg-card" />
          </div>
        </div>
      ))}
    </div>
  );
}
