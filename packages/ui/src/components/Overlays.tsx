// Componentes de superficie, navegacion y superposicion: Dialog, Tabs, Table, Toast, CommandPalette, EmptyState
import React, { useEffect, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown, ArrowUp, Search, X } from "lucide-react";
import { cn } from "../utils.js";
import { Checkbox } from "./Primitives.js";

// ---------------------------------------------------------------------------
// Dialog accesible sobre Radix UI
// ---------------------------------------------------------------------------
export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export const Dialog: React.FC<DialogProps> = ({
  open,
  onOpenChange,
  title,
  description,
  children,
  maxWidthClass = "max-w-lg",
}) => (
  <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/65 backdrop-blur-sm klaveo-reveal" />
      <DialogPrimitive.Content
        className={cn(
          "fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-hidden",
          "rounded-panel border border-border bg-surface p-6 text-text shadow-elevated klaveo-reveal",
          "before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-accent/55 before:to-transparent",
          maxWidthClass,
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <DialogPrimitive.Title className="text-[18px] font-semibold tracking-tight text-text">
              {title}
            </DialogPrimitive.Title>
            {description && (
              <DialogPrimitive.Description className="mt-1 text-[13px] text-muted">
                {description}
              </DialogPrimitive.Description>
            )}
          </div>
          <DialogPrimitive.Close
            aria-label="Cerrar dialogo"
            className="flex h-8 w-8 items-center justify-center rounded-control text-muted transition-colors hover:bg-raised hover:text-text cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </DialogPrimitive.Close>
        </div>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>
);

// ---------------------------------------------------------------------------
// Tabs sobre Radix UI
// ---------------------------------------------------------------------------
export const Tabs = TabsPrimitive.Root;

export const TabsList: React.FC<React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>> = ({
  className,
  ...props
}) => (
  <TabsPrimitive.List
    className={cn("inline-flex items-center gap-1 border-b border-border pb-px", className)}
    {...props}
  />
);

export const TabsTrigger: React.FC<
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
> = ({ className, ...props }) => (
  <TabsPrimitive.Trigger
    className={cn(
      "inline-flex h-9 items-center gap-2 border-b-2 border-transparent px-3 text-[13px] font-medium text-muted",
      "hover:text-text data-[state=active]:border-accent data-[state=active]:text-text cursor-pointer",
      className,
    )}
    {...props}
  />
);

export const TabsContent = TabsPrimitive.Content;

// ---------------------------------------------------------------------------
// Tabla densa de 40 px con ordenacion y seleccion multiple
// ---------------------------------------------------------------------------
export interface TableColumn<T> {
  key: string;
  header: string;
  sortable?: boolean;
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
  className?: string;
}

export interface DataTableProps<T extends { id: string }> {
  rows: T[];
  columns: TableColumn<T>[];
  selectable?: boolean;
  selectedIds?: Set<string>;
  onSelectionChange?: (next: Set<string>) => void;
  emptyMessage?: string;
  onRowClick?: (row: T) => void;
}

export function DataTable<T extends { id: string }>({
  rows,
  columns,
  selectable = false,
  selectedIds,
  onSelectionChange,
  emptyMessage = "No hay resultados con los filtros seleccionados.",
  onRowClick,
}: DataTableProps<T>): React.ReactElement {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const sortedRows = React.useMemo(() => {
    if (!sortKey) return rows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return rows;
    return [...rows].sort((a, b) => {
      const av = col.sortValue!(a);
      const bv = col.sortValue!(b);
      const cmp = av < bv ? -1 : av > bv ? 1 : 0;
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [rows, columns, sortKey, sortDir]);

  const allSelected =
    selectable && rows.length > 0 && rows.every((r) => selectedIds?.has(r.id));

  const toggleAll = (checked: boolean) => {
    if (!onSelectionChange) return;
    onSelectionChange(checked ? new Set(rows.map((r) => r.id)) : new Set());
  };

  const toggleOne = (id: string, checked: boolean) => {
    if (!onSelectionChange) return;
    const next = new Set(selectedIds);
    if (checked) next.add(id);
    else next.delete(id);
    onSelectionChange(next);
  };

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  return (
    <div className="overflow-x-auto rounded-panel border border-border bg-surface shadow-panel">
      <table className="w-full border-collapse text-left text-[13px]">
        <thead>
          <tr className="h-10 border-b border-border bg-raised/60 text-muted">
            {selectable && (
              <th className="w-10 px-3">
                <Checkbox checked={Boolean(allSelected)} onCheckedChange={toggleAll} />
              </th>
            )}
            {columns.map((col) => (
              <th key={col.key} className={cn("px-3 font-medium", col.className)}>
                {col.sortable ? (
                  <button
                    type="button"
                    onClick={() => handleSort(col.key)}
                    className="inline-flex items-center gap-1 hover:text-text cursor-pointer"
                  >
                    <span>{col.header}</span>
                    {sortKey === col.key &&
                      (sortDir === "asc" ? (
                        <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.5} />
                      ) : (
                        <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                      ))}
                  </button>
                ) : (
                  col.header
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sortedRows.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length + (selectable ? 1 : 0)}
                className="px-4 py-8 text-center text-muted"
              >
                {emptyMessage}
              </td>
            </tr>
          ) : (
            sortedRows.map((row) => (
              <tr
                key={row.id}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  "h-10 border-b border-border last:border-b-0 transition-colors hover:bg-raised/70",
                  onRowClick && "cursor-pointer",
                )}
              >
                {selectable && (
                  <td
                    className="w-10 px-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Checkbox
                      checked={Boolean(selectedIds?.has(row.id))}
                      onCheckedChange={(c) => toggleOne(row.id, c)}
                    />
                  </td>
                )}
                {columns.map((col) => (
                  <td key={col.key} className={cn("px-3 text-text", col.className)}>
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Toast con accion opcional de deshacer
// ---------------------------------------------------------------------------
export interface ToastItem {
  id: string;
  message: string;
  variant?: "info" | "warning" | "danger";
  undoLabel?: string;
  onUndo?: () => void;
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastItem, "id">) => void;
}

const ToastContext = React.createContext<ToastContextValue>({
  pushToast: () => undefined,
});

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = React.useCallback((toast: Omit<ToastItem, "id">) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm"
      >
        <AnimatePresence initial={false}>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.18, ease: [0.25, 0.1, 0.25, 1] }}
              className="flex items-center justify-between gap-3 rounded-panel border border-border klaveo-glass px-4 py-3 text-[13px] text-text shadow-elevated"
            >
              <span>{t.message}</span>
              {t.onUndo && (
                <button
                  type="button"
                  onClick={() => {
                    t.onUndo?.();
                    setToasts((prev) => prev.filter((x) => x.id !== t.id));
                  }}
                  className="shrink-0 font-medium text-accent hover:underline cursor-pointer"
                >
                  {t.undoLabel ?? "Deshacer"}
                </button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  return React.useContext(ToastContext);
}

// ---------------------------------------------------------------------------
// Paleta de comandos (Ctrl+K)
// ---------------------------------------------------------------------------
export interface CommandAction {
  id: string;
  label: string;
  subtitle?: string;
  shortcut?: string;
  icon?: React.ReactNode;
  onSelect: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actions: CommandAction[];
  placeholder?: string;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onOpenChange,
  actions,
  placeholder = "Buscar elementos o acciones...",
}) => {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions.slice(0, 12);
    return actions
      .filter(
        (a) =>
          a.label.toLowerCase().includes(q) ||
          (a.subtitle?.toLowerCase().includes(q) ?? false),
      )
      .slice(0, 12);
  }, [actions, query]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && filtered[activeIndex]) {
      e.preventDefault();
      filtered[activeIndex]!.onSelect();
      onOpenChange(false);
    }
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/65" />
        <DialogPrimitive.Content
          aria-label="Paleta de comandos"
          onKeyDown={handleKeyDown}
          className="fixed left-1/2 top-[16%] z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-panel border border-border bg-surface shadow-2xl"
        >
          <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
            <Search className="h-4 w-4 text-muted" strokeWidth={1.5} />
            <input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              placeholder={placeholder}
              className="w-full bg-transparent text-[14px] text-text placeholder:text-muted focus:outline-none focus:shadow-none"
            />
            <kbd className="rounded border border-border bg-bg px-1.5 py-0.5 text-[11px] text-muted">
              Esc
            </kbd>
          </div>
          <div className="max-h-80 overflow-y-auto p-2">
            {filtered.length === 0 ? (
              <div className="py-6 text-center text-[13px] text-muted">
                No se encontraron acciones ni elementos.
              </div>
            ) : (
              filtered.map((action, idx) => (
                <button
                  key={action.id}
                  type="button"
                  onClick={() => {
                    action.onSelect();
                    onOpenChange(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-control px-3 py-2 text-left text-[13px] cursor-pointer",
                    idx === activeIndex ? "bg-raised text-text" : "text-text/90 hover:bg-raised/60",
                  )}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {action.icon && <span className="text-muted shrink-0">{action.icon}</span>}
                    <span className="truncate">
                      <span className="font-medium">{action.label}</span>
                      {action.subtitle && (
                        <span className="ml-2 text-muted">{action.subtitle}</span>
                      )}
                    </span>
                  </span>
                  {action.shortcut && (
                    <kbd className="shrink-0 rounded border border-border bg-bg px-1.5 py-0.5 text-[11px] text-muted text-secret">
                      {action.shortcut}
                    </kbd>
                  )}
                </button>
              ))
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
};

// ---------------------------------------------------------------------------
// Estado vacio y esqueletos de carga
// ---------------------------------------------------------------------------
export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center rounded-panel border border-border bg-surface px-6 py-12 text-center">
    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-panel border border-border bg-raised text-muted">
      {icon}
    </div>
    <h3 className="text-[15px] font-semibold text-text">{title}</h3>
    <p className="mt-1 max-w-sm text-[13px] text-muted">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const Skeleton: React.FC<{ className?: string }> = ({ className }) => (
  <div className={cn("animate-pulse rounded-control bg-raised", className)} />
);
