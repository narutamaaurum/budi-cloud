import type { ReactNode } from "react";
import { clsx } from "clsx";

export type ResponsiveColumn<T> = {
  key: string;
  header: ReactNode;
  align?: "left" | "right";
  headerClassName?: string;
  cellClassName?: string;
  cellTitle?: (row: T) => string | undefined;
  render: (row: T) => ReactNode;
};

export type ResponsiveTableProps<T> = {
  columns: ResponsiveColumn<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string | number;
  mobileCard: (row: T, index: number) => ReactNode;
  mobileItemClassName?: string;
  rowClassName?: string;
  className?: string;
  cellPadding?: string;
};

const DEFAULT_WRAPPER = "min-w-0 sm:overflow-x-auto";

export function ResponsiveTable<T>({
  columns,
  rows,
  rowKey,
  mobileCard,
  mobileItemClassName = "py-3",
  rowClassName,
  className = DEFAULT_WRAPPER,
  cellPadding = "py-2",
}: ResponsiveTableProps<T>) {
  return (
    <div className={className}>
      <table className="hidden w-full text-sm sm:table">
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted">
            {columns.map((col) => (
              <th
                key={col.key}
                className={clsx(
                  "pb-2 font-semibold",
                  col.align === "right" && "text-right",
                  col.headerClassName
                )}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr
              key={rowKey(row, i)}
              className={clsx("border-b border-border-dim", rowClassName)}
            >
              {columns.map((col) => {
                const title = col.cellTitle?.(row);
                return (
                  <td
                    key={col.key}
                    className={clsx(
                      cellPadding,
                      col.align === "right" && "text-right",
                      col.cellClassName
                    )}
                    title={title}
                  >
                    {col.render(row)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="divide-y divide-border-dim text-sm sm:hidden">
        {rows.map((row, i) => (
          <li key={rowKey(row, i)} className={mobileItemClassName}>
            {mobileCard(row, i)}
          </li>
        ))}
      </ul>
    </div>
  );
}
