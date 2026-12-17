"use client";

import { CircleHelp, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface ContextualHelpItem {
  title?: string;
  body: string;
}

interface ContextualHelpProps {
  label: string;
  heading: string;
  subtitle?: string;
  items: readonly ContextualHelpItem[];
  tone?: "light" | "dark";
}

export const PLANES_HELP_ITEMS: readonly ContextualHelpItem[] = [
  {
    title: "Sincronización en vivo",
    body: "Todo precio, descripción o límite que guardes aquí se actualiza al instante en la pantalla Mi Plan que ven los dueños.",
  },
  {
    title: "Plantillas sugeridas",
    body: "Al crear un plan, los botones Prueba, Cobre, Plata, Oro y Diamante solo rellenan valores sugeridos; puedes editar cualquier número antes de guardar.",
  },
  {
    title: "Acabado automático",
    body: "La periodicidad, el código y el nombre determinan el nivel visual que se muestra en Admin y en Mi Plan. Puedes ver el acabado al crear o editar.",
  },
  {
    title: "Límites e Ilimitado",
    body: "Marcar Ilimitado elimina el tope de ese recurso en el plan; poner 0 en cupones o recepcionistas deshabilita ese módulo para ese plan.",
  },
  {
    title: "Prueba Gratuita",
    body: "Los planes de tipo Prueba siempre son S/ 0.00 y no otorgan días de regalo adicionales.",
  },
];

export function ContextualHelp({
  label,
  heading,
  subtitle,
  items,
  tone = "light",
}: ContextualHelpProps) {
  const dialogId = useId();
  const titleId = `${dialogId}-title`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({
    top: 72,
    left: 16,
  });

  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) {
      requestAnimationFrame(() => {
        triggerRef.current?.focus();
      });
    }
  }, []);

  const updateAnchorPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === "undefined") return;
    const rect = trigger.getBoundingClientRect();
    const panelWidth = Math.min(368, window.innerWidth - 32);
    const left = Math.max(
      16,
      Math.min(rect.left, window.innerWidth - panelWidth - 16)
    );
    const estimatedHeight = 320;
    const fitsBelow = window.innerHeight - rect.bottom >= estimatedHeight;
    const top = fitsBelow
      ? rect.bottom + 8
      : Math.max(16, rect.top - Math.min(estimatedHeight, rect.top - 16));
    setCoords({ top, left });
  }, []);

  function handleToggle() {
    if (open) {
      close(false);
      return;
    }
    updateAnchorPosition();
    setOpen(true);
    requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });
  }

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close(true);
      }
      if (event.key === "Tab") {
        const buttons = [...(dialogRef.current?.querySelectorAll("button") ?? [])]
          .filter((button) => !button.disabled && button.getClientRects().length > 0);
        const first = buttons[0];
        const last = buttons.at(-1);
        const focused = document.activeElement;
        if (buttons.some((button) => button === focused) && focused !== (event.shiftKey ? first : last)) return;
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    const onViewportChange = () => updateAnchorPosition();
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
    };
  }, [open, close, updateAnchorPosition]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? dialogId : undefined}
        title={label}
        className={`inline-flex min-h-11 min-w-11 shrink-0 touch-manipulation items-center justify-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
          tone === "dark"
            ? open
              ? "border-white/50 bg-white/20 text-white focus-visible:outline-white"
              : "border-white/20 bg-white/10 text-slate-200 hover:border-white/40 hover:bg-white/15 hover:text-white focus-visible:outline-white"
            : open
              ? "border-[#124696] bg-[#124696]/10 text-[#124696] focus-visible:outline-[#124696]"
              : "border-slate-200 bg-white text-slate-600 hover:border-[#124696]/40 hover:bg-slate-50 hover:text-[#124696] focus-visible:outline-[#124696]"
        }`}
      >
        <CircleHelp className="size-4.5" aria-hidden="true" />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[70]">
            {/* Backdrop: dimmed on mobile bottom-sheet, transparent click-outside catcher on desktop */}
            <div
              aria-hidden="true"
              onClick={() => close(true)}
              className="fixed inset-0 bg-slate-950/35 backdrop-blur-[1px] sm:bg-transparent sm:backdrop-blur-none"
            />
            <div
              ref={dialogRef}
              id={dialogId}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              style={
                {
                  "--help-top": `${coords.top}px`,
                  "--help-left": `${coords.left}px`,
                } as React.CSSProperties
              }
              className="fixed inset-x-3 bottom-3 z-[71] max-h-[82dvh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 text-[#0B2239] shadow-2xl sm:inset-auto sm:top-[var(--help-top)] sm:left-[var(--help-left)] sm:max-h-[calc(100dvh_-_var(--help-top)_-_1rem)] sm:w-[23rem] sm:p-5 sm:shadow-[0_16px_40px_-12px_rgba(11,34,57,0.28)]"
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold tracking-wider text-[#124696] uppercase">
                    Guía rápida
                  </p>
                  <h3 id={titleId} className="mt-0.5 text-base font-bold text-[#0B2239]">
                    {heading}
                  </h3>
                  {subtitle && (
                    <p className="mt-0.5 text-xs text-slate-600">{subtitle}</p>
                  )}
                </div>
                <button
                  ref={closeBtnRef}
                  type="button"
                  onClick={() => close(true)}
                  aria-label="Cerrar ayuda"
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#0B2239] focus-visible:outline-2 focus-visible:outline-[#124696]"
                >
                  <X className="size-4.5" aria-hidden="true" />
                </button>
              </div>

              <ol className="mt-3.5 space-y-2.5 text-xs leading-relaxed text-slate-700 sm:text-[13px]">
                {items.map((item, idx) => (
                  <li
                    key={item.title ?? item.body}
                    className="flex items-start gap-2.5 rounded-xl bg-slate-50/90 px-3 py-2.5"
                  >
                    <span
                      aria-hidden="true"
                      className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[#0B2239] text-[11px] font-bold tabular-nums text-white"
                    >
                      {idx + 1}
                    </span>
                    <p className="min-w-0 flex-1">
                      {item.title && (
                        <strong className="font-bold text-[#0B2239]">
                          {item.title}:{" "}
                        </strong>
                      )}
                      <span>{item.body}</span>
                    </p>
                  </li>
                ))}
              </ol>

              <div className="mt-3.5 sm:hidden">
                <button
                  type="button"
                  onClick={() => close(true)}
                  className="min-h-11 w-full rounded-xl bg-[#0B2239] px-4 text-sm font-semibold text-white hover:bg-[#124696]"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

export function PlanesContextualHelp({
  label = "Cómo funcionan los planes, plantillas y límites",
}: {
  label?: string;
}) {
  return (
    <ContextualHelp
      label={label}
      heading="Catálogo de planes y cuotas"
      subtitle="Referencia rápida antes de crear o ajustar un plan."
      items={PLANES_HELP_ITEMS}
    />
  );
}
