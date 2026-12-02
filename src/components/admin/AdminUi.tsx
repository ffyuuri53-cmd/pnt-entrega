import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, ChevronDown, Info, Moon, Sun, X } from "lucide-react";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

export function CustomSelect<T extends string>({
  value,
  options,
  onChange,
  className = "",
}: {
  value: T;
  options: Array<SelectOption<T>>;
  onChange: (val: T) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const current = options.find((o) => o.value === value) ?? options[0];

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-border/80 bg-background px-3.5 py-2.5 text-xs font-semibold text-foreground shadow-[0_2px_8px_-2px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,0.4)] transition hover:border-primary/60 dark:shadow-[0_4px_12px_-4px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.06)]"
      >
        <span className="truncate">{current?.label ?? value}</span>
        <ChevronDown
          className={`size-4 shrink-0 text-primary transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-40 mt-1.5 overflow-hidden rounded-2xl border border-border/80 bg-popover p-1.5 text-popover-foreground shadow-[0_18px_38px_-10px_rgba(0,0,0,0.22)] backdrop-blur-md dark:shadow-[0_18px_38px_-10px_rgba(0,0,0,0.75)]">
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition ${
                  active
                    ? "bg-brand text-brand-foreground shadow-xs"
                    : "hover:bg-muted/70 text-popover-foreground"
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {active && <Check className="size-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = "Confirmar",
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl border border-border/80 bg-card p-6 text-card-foreground shadow-[0_24px_60px_-15px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.2)]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className={`grid size-10 shrink-0 place-items-center rounded-2xl ${
                danger ? "bg-rose-500/15 text-rose-500" : "bg-brand/20 text-brand-foreground"
              }`}
            >
              <AlertTriangle className="size-5" />
            </span>
            <div>
              <h3 className="text-base font-extrabold">{title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="mt-6 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-border bg-background px-4 py-2 text-xs font-bold hover:bg-muted"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2 text-xs font-extrabold shadow-md transition active:scale-[0.98] ${
              danger
                ? "bg-rose-600 text-white hover:bg-rose-500"
                : "bg-primary text-primary-foreground hover:opacity-95"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export interface ToastItem {
  id: string;
  message: string;
  tone?: "success" | "error" | "info";
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-50 flex w-[calc(100vw-2.5rem)] max-w-sm flex-col gap-2.5">
      {toasts.map((t) => {
        const tone = t.tone ?? "success";
        return (
          <div
            key={t.id}
            className="pointer-events-auto flex w-full items-start justify-between gap-3 rounded-2xl border border-border/80 bg-card/95 p-3.5 text-xs font-semibold text-card-foreground shadow-[0_18px_42px_-12px_rgba(0,0,0,0.4)] backdrop-blur-md"
          >
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <span
                className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-lg ${
                  tone === "error"
                    ? "bg-rose-500/15 text-rose-500"
                    : tone === "info"
                      ? "bg-primary/15 text-primary"
                      : "bg-emerald-500/15 text-emerald-500"
                }`}
              >
                {tone === "error" ? (
                  <AlertTriangle className="size-3.5" />
                ) : tone === "info" ? (
                  <Info className="size-3.5" />
                ) : (
                  <CheckCircle2 className="size-3.5" />
                )}
              </span>
              <span className="min-w-0 flex-1 leading-relaxed [overflow-wrap:anywhere]">
                {t.message}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="shrink-0 rounded-lg p-1 text-muted-foreground transition hover:bg-muted"
            >
              <X className="size-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function ThemeToggle({ isDark, onToggle }: { isDark: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      title={isDark ? "Mudar para tema claro (White)" : "Mudar para tema escuro (Dark)"}
      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-ink-foreground transition hover:bg-white/20"
    >
      {isDark ? <Sun className="size-3.5 text-brand" /> : <Moon className="size-3.5" />}
      <span>{isDark ? "White" : "Dark"}</span>
    </button>
  );
}

export function ModernCheckCard({
  checked,
  title,
  description,
  onChange,
}: {
  checked: boolean;
  title: string;
  description: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`flex w-full items-start justify-between gap-3 rounded-2xl border p-3.5 text-left transition ${
        checked
          ? "border-primary bg-primary/8 shadow-[0_6px_18px_-6px_rgba(52,131,250,0.35)]"
          : "border-border/80 bg-card hover:border-border hover:bg-muted/30"
      }`}
    >
      <div className="min-w-0">
        <div className="text-xs font-extrabold text-foreground">{title}</div>
        <div className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
          {description}
        </div>
      </div>
      <span
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
          checked ? "bg-primary" : "bg-muted-foreground/30"
        }`}
      >
        <span
          className={`grid size-5 place-items-center rounded-full bg-white text-primary shadow-sm transition-transform ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        >
          {checked && <Check className="size-3 stroke-[3]" />}
        </span>
      </span>
    </button>
  );
}
