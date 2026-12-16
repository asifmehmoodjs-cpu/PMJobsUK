import type { ReactNode } from 'react';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  emptyState?: ReactNode;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  emptyState,
}: DataTableProps<T>) {
  if (loading) {
    return (
      <div className="space-y-2 p-6">
        <div className="h-10 rounded bg-blue-50 animate-pulse" />
        <div className="h-10 rounded bg-blue-50 animate-pulse" />
        <div className="h-10 rounded bg-blue-50 animate-pulse" />
      </div>
    );
  }

  if (rows.length === 0) {
    return <>{emptyState || null}</>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-blue-950 bg-blue-900 text-xs font-semibold text-white">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                className={`px-5 py-3 ${col.align === 'right' ? 'text-right' : 'text-left'}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-blue-100 bg-white">
          {rows.map((row) => (
            <tr key={rowKey(row)} className="hover:bg-blue-50/40">
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`px-5 py-3.5 text-xs ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
