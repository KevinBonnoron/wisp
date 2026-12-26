import { type ColumnDef, createColumnHelper, createSortedRowModel, type RowData, rowSortingFeature, tableFeatures, useTable } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useFocusable } from '@/lib/spatial-nav';
import { cn, TV_FOCUS } from '@/lib/utils';

const features = tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel() });

export const columnHelper = <T extends RowData>() => createColumnHelper<typeof features, T>();

interface Props<T extends RowData> {
  // Keep it outside of the component: a new array makes the table start over.
  // biome-ignore lint/suspicious/noExplicitAny: every column has its own type of value
  columns: ColumnDef<typeof features, T, any>[];
  labels: Record<string, string>;
  classNames?: Record<string, string>;
  rows: T[];
  rowId: (row: T) => string;
  initialSort: { id: string; desc: boolean };
  actions: (row: T) => ReactNode;
}

export function DataTable<T extends RowData>({ columns, labels, classNames = {}, rows, rowId, initialSort, actions }: Props<T>) {
  const { t } = useTranslation();
  const table = useTable({
    features,
    columns,
    data: rows,
    getRowId: rowId,
    initialState: { sorting: [initialSort] },
    defaultColumn: { sortFn: (a, b, columnId) => a.getValue<string>(columnId).localeCompare(b.getValue<string>(columnId)), sortDescFirst: false },
    enableSortingRemoval: false,
  });

  return (
    <Table>
      <TableHeader>
        {table.getHeaderGroups().map((group) => (
          <TableRow key={group.id}>
            {group.headers.map(({ id, column }) => {
              const sorted = column.getIsSorted();
              return (
                <TableHead key={id} aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : 'none'} className={classNames[id]}>
                  <SortButton id={id} label={labels[id] ?? id} sorted={sorted} onClick={() => column.toggleSorting()} />
                </TableHead>
              );
            })}
            <TableHead>
              <span className="sr-only">{t('common.actions')}</span>
            </TableHead>
          </TableRow>
        ))}
      </TableHeader>
      <TableBody>
        {table.getRowModel().rows.map((row) => (
          <TableRow key={row.id} className="hover:bg-muted/30">
            {row.getAllCells().map((cell) => (
              <TableCell key={cell.id} className={classNames[cell.column.id]}>
                <table.FlexRender cell={cell} />
              </TableCell>
            ))}
            <TableCell className="w-px">
              <div className="flex justify-end gap-1">{actions(row.original)}</div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function DataTableSkeleton() {
  return (
    <div className="animate-pulse divide-y rounded-lg border">
      <div className="h-10 bg-muted/30" />
      {['w-32', 'w-24', 'w-40'].map((width) => (
        <div key={width} className="flex h-14 items-center gap-3 px-4">
          <div className="h-8 w-8 rounded-full bg-muted" />
          <div className={cn('h-3 rounded-full bg-muted', width)} />
        </div>
      ))}
    </div>
  );
}

interface SortButtonProps {
  id: string;
  label: string;
  sorted: false | 'asc' | 'desc';
  onClick: () => void;
}

function SortButton({ id, label, sorted, onClick }: SortButtonProps) {
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey: `sort-${id}` });
  const Icon = sorted === 'asc' ? ArrowUp : sorted === 'desc' ? ArrowDown : ArrowUpDown;
  return (
    <button ref={ref} type="button" onClick={onClick} data-focused={focused || undefined} className={cn('-mx-2 flex items-center gap-1.5 rounded-md border border-transparent px-2 py-1 outline-none transition hover:text-foreground', sorted && 'text-foreground', TV_FOCUS)}>
      {label}
      <Icon className={cn('h-3.5 w-3.5', !sorted && 'opacity-40')} aria-hidden="true" />
    </button>
  );
}
