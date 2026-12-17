"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

interface MobileSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  headerExtra?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  /** Bloquea el cierre por Escape o clic fuera mientras hay una mutación en curso (CIA Availability). */
  busy?: boolean;
  trapFocus?: boolean;
  /**
   * - `"responsive-drawer"`: Bottom Sheet nativo en `< md`, Drawer lateral derecho en `md:` (por defecto).
   * - `"bottom-only"`: Bottom Sheet nativo en móvil y modal compacto centrado en `md:`.
   */
  variant?: "responsive-drawer" | "bottom-only";
  desktopMaxWidthClass?: string;
  zIndexClass?: string;
}

/**
 * Contenedor unificado estilo iOS / Emil Kowalski:
 * - En celular (`< md`): Bottom Sheet nativo con `rounded-t-[24px]`, tirador `w-10 h-1 rounded-full bg-slate-300`,
 *   `max-h-[90dvh]`, `overscroll-contain`, cabecera fija y `sticky footer` con `safe-area-inset-bottom`.
 * - En escritorio (`md:`): conserva el Drawer lateral limpio a altura completa (o diálogo centrado si `bottom-only`).
 */
export function MobileSheet({
  open,
  onClose,
  title,
  subtitle,
  headerExtra,
  footer,
  children,
  busy = false,
  trapFocus = false,
  variant = "responsive-drawer",
  desktopMaxWidthClass = "md:max-w-lg",
  zIndexClass = "z-50",
}: MobileSheetProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const trigger = document.activeElement;
    panelRef.current?.focus({ preventScroll: true });

    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        event.preventDefault();
        onClose();
      }
      const panel = panelRef.current;
      if (!trapFocus || event.key !== "Tab" || !panel) return;
      const controles = [...panel.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex="0"]',
      )].filter((element) => element.getClientRects().length > 0);
      const primero = controles[0];
      const ultimo = controles.at(-1);
      const activo = document.activeElement;
      if (!primero || !ultimo) {
        event.preventDefault();
        panel.focus();
      } else if (!panel.contains(activo) || activo === panel || activo === (event.shiftKey ? primero : ultimo)) {
        event.preventDefault();
        (event.shiftKey ? ultimo : primero).focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onClose, trapFocus]);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!open || typeof document === "undefined") {
    return null;
  }

  const isDrawerDesktop = variant === "responsive-drawer";

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className={`fixed inset-0 ${zIndexClass} flex items-end justify-center ${
        isDrawerDesktop
          ? "md:items-stretch md:justify-end"
          : "md:items-center md:p-4"
      }`}
    >
      <div
        aria-hidden="true"
        onClick={() => {
          if (!busy) onClose();
        }}
        className="fixed inset-0 bg-[#0B2239]/50 backdrop-blur-[2px] transition-opacity duration-150 motion-reduce:transition-none"
      />

      <div
        ref={panelRef}
        tabIndex={-1}
        className={`relative z-10 flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-[24px] border-t border-slate-200/80 bg-white text-[#0B2239] shadow-[0_-12px_40px_rgba(11,34,57,0.2)] outline-none ${
          isDrawerDesktop
            ? `md:h-dvh md:max-h-dvh ${desktopMaxWidthClass} md:rounded-none md:rounded-l-2xl md:border-t-0 md:border-l md:shadow-2xl`
            : `md:max-h-[85dvh] ${desktopMaxWidthClass} md:rounded-2xl md:border md:shadow-2xl`
        }`}
      >
        {/* Tirador superior sutil nativo en móvil (< md) */}
        <div
          aria-hidden="true"
          className="mx-auto mt-2.5 mb-0.5 h-1 w-10 shrink-0 rounded-full bg-slate-300 md:hidden"
        />

        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-4 py-3 sm:px-5">
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <h2
                id={titleId}
                className="truncate text-base font-bold tracking-tight text-[#0B2239] sm:text-lg"
              >
                {title}
              </h2>
              {headerExtra}
            </div>
            {subtitle && (
              <p className="mt-0.5 truncate text-xs font-medium text-slate-500">
                {subtitle}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Cerrar panel"
            className="inline-flex min-h-11 min-w-11 shrink-0 touch-manipulation items-center justify-center rounded-full text-slate-500 transition-[background-color,color,transform] duration-150 ease-out select-none hover:bg-slate-100 hover:text-[#0B2239] active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-[#124696]/30 focus-visible:outline-none disabled:opacity-50 motion-reduce:transform-none"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${
            footer
              ? ""
              : "pb-[max(0.75rem,env(safe-area-inset-bottom))] md:pb-5"
          }`}
        >
          {children}
        </div>

        {footer && (
          <div className="shrink-0 border-t border-slate-200/80 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 md:pb-4">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
