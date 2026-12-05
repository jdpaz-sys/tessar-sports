"use client";

import {
  CornerDownLeft,
  Keyboard,
  Search,
  X,
  Zap,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  buildRoleCommands,
  type CommandActionItem,
  normalizeCommandSearch,
} from "@/webapp/components/commandItems";
import type { UserRole } from "@/webapp/types/auth";
import type { SedeDueno } from "@/webapp/types/duenoPlan";

const CHORD_TIMEOUT_MS = 800;

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (target.isContentEditable) {
    return true;
  }
  return Boolean(
    target.closest(
      'input, textarea, select, [contenteditable="true"], [role="textbox"]'
    )
  );
}

function hasExternalModalOpen(): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  const modals = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
  for (const modal of modals) {
    if (!modal.hasAttribute("data-command-system")) {
      return true;
    }
  }
  return false;
}

export interface CommandPaletteController {
  openPalette: () => void;
  openShortcuts: () => void;
}

export function useCommandSystem({
  enabled,
  rol,
  pendientesValidar = 0,
  sedes,
  sedeActivaId,
  onSelectSede,
}: {
  enabled: boolean;
  rol: UserRole | null | undefined;
  pendientesValidar?: number;
  sedes?: readonly SedeDueno[];
  sedeActivaId?: string;
  onSelectSede?: (sedeId: string) => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [chordPending, setChordPending] = useState(false);
  const chordTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const commands = useMemo(
    () =>
      enabled
        ? buildRoleCommands({
            rol,
            pathname,
            pendientesValidar,
            sedes,
            sedeActivaId,
            onSelectSede,
          }).map((item) => item.id === "admin-pagos-solicitudes" ? {
            ...item,
            label: "Pagos SaaS · Validar y emitir SUNAT",
          } : item)
        : [],
    [enabled, rol, pathname, pendientesValidar, sedes, sedeActivaId, onSelectSede]
  );

  const clearChord = useCallback(() => {
    if (chordTimerRef.current) {
      clearTimeout(chordTimerRef.current);
      chordTimerRef.current = null;
    }
    setChordPending(false);
  }, []);

  useEffect(() => () => clearChord(), [clearChord]);

  const executeItem = useCallback(
    (item: CommandActionItem) => {
      clearChord();
      setPaletteOpen(false);
      setShortcutsOpen(false);
      if (item.onSelect) {
        item.onSelect();
        return;
      }
      if (item.href) {
        router.push(item.href);
      }
    },
    [clearChord, router]
  );

  useEffect(() => {
    if (!enabled || commands.length === 0) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        if (hasExternalModalOpen()) {
          return;
        }
        event.preventDefault();
        clearChord();
        setShortcutsOpen(false);
        setPaletteOpen((prev) => !prev);
        return;
      }

      if (paletteOpen || shortcutsOpen) {
        if (event.key === "Escape") {
          event.preventDefault();
          setPaletteOpen(false);
          setShortcutsOpen(false);
        }
        return;
      }

      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isEditableElement(event.target) ||
        hasExternalModalOpen()
      ) {
        return;
      }

      if (event.key === "?") {
        event.preventDefault();
        clearChord();
        setShortcutsOpen(true);
        return;
      }

      const upper = event.key.toUpperCase();
      if (chordPending) {
        clearChord();
        const match = commands.find((cmd) => cmd.chordKey === upper);
        if (match) {
          event.preventDefault();
          executeItem(match);
        }
        return;
      }

      if (upper === "G" && !event.shiftKey) {
        setChordPending(true);
        if (chordTimerRef.current) {
          clearTimeout(chordTimerRef.current);
        }
        chordTimerRef.current = setTimeout(() => {
          setChordPending(false);
          chordTimerRef.current = null;
        }, CHORD_TIMEOUT_MS);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    enabled,
    commands,
    paletteOpen,
    shortcutsOpen,
    chordPending,
    clearChord,
    executeItem,
  ]);

  const openPalette = useCallback(() => {
    clearChord();
    setShortcutsOpen(false);
    setPaletteOpen(true);
  }, [clearChord]);

  const openShortcuts = useCallback(() => {
    clearChord();
    setPaletteOpen(false);
    setShortcutsOpen(true);
  }, [clearChord]);

  return {
    commands,
    paletteOpen,
    setPaletteOpen,
    shortcutsOpen,
    setShortcutsOpen,
    chordPending,
    openPalette,
    openShortcuts,
    executeItem,
  };
}

export function MobileCommandTrigger({
  onClick,
}: {
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Abrir acciones rápidas y buscador"
      title="Acciones rápidas"
      className="inline-flex min-h-11 min-w-11 shrink-0 touch-manipulation items-center justify-center rounded-xl border border-slate-200/90 bg-white text-[#0B2239] shadow-[0_1px_2px_rgba(11,34,57,0.04)] transition-[background-color,border-color,transform] duration-150 ease-out select-none hover:border-[#124696]/40 hover:bg-slate-50 active:scale-[0.97] focus-visible:border-[#124696] focus-visible:ring-2 focus-visible:ring-[#124696]/30 focus-visible:outline-none motion-reduce:transform-none motion-reduce:transition-none"
    >
      <Zap className="h-4 w-4 text-[#124696]" strokeWidth={2.2} aria-hidden="true" />
    </button>
  );
}

export function CommandSystemOverlays({
  commands,
  paletteOpen,
  setPaletteOpen,
  shortcutsOpen,
  setShortcutsOpen,
  chordPending,
  executeItem,
}: {
  commands: readonly CommandActionItem[];
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;
  chordPending: boolean;
  executeItem: (item: CommandActionItem) => void;
}) {
  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <>
      {chordPending && !paletteOpen && !shortcutsOpen && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed right-5 bottom-5 z-[65] hidden items-center gap-2 rounded-xl border border-white/15 bg-[#0B2239] px-3.5 py-2 text-xs font-semibold text-white shadow-lg lg:inline-flex"
        >
          <kbd className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[11px] font-bold">
            G
          </kbd>
          <span className="text-slate-200">Pulsa la tecla de destino…</span>
        </div>
      )}

      {paletteOpen && (
        <CommandPaletteModal
          commands={commands}
          onClose={() => setPaletteOpen(false)}
          onOpenShortcuts={() => {
            setPaletteOpen(false);
            setShortcutsOpen(true);
          }}
          onExecute={executeItem}
        />
      )}

      {shortcutsOpen && (
        <ShortcutsHelpModal
          commands={commands}
          onClose={() => setShortcutsOpen(false)}
          onOpenPalette={() => {
            setShortcutsOpen(false);
            setPaletteOpen(true);
          }}
        />
      )}
    </>,
    document.body
  );
}

function CommandPaletteModal({
  commands,
  onClose,
  onOpenShortcuts,
  onExecute,
}: {
  commands: readonly CommandActionItem[];
  onClose: () => void;
  onOpenShortcuts: () => void;
  onExecute: (item: CommandActionItem) => void;
}) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const filtered = useMemo(() => {
    const cleanQuery = normalizeCommandSearch(query);
    if (!cleanQuery) {
      return commands;
    }
    const tokens = cleanQuery.split(/\s+/).filter(Boolean);
    return commands.filter((cmd) => {
      const haystack = normalizeCommandSearch(
        `${cmd.label} ${cmd.subtitle} ${cmd.group} ${cmd.keywords}`
      );
      return tokens.every((token) => haystack.includes(token));
    });
  }, [commands, query]);

  const safeIndex =
    filtered.length === 0 ? -1 : Math.min(activeIndex, filtered.length - 1);

  useEffect(() => {
    if (safeIndex >= 0) {
      itemRefs.current[safeIndex]?.scrollIntoView({ block: "nearest" });
    }
  }, [safeIndex]);

  const grouped = useMemo(() => {
    const map = new Map<
      string,
      { item: CommandActionItem; flatIndex: number }[]
    >();
    filtered.forEach((item, idx) => {
      const bucket = map.get(item.group) ?? [];
      bucket.push({ item, flatIndex: idx });
      map.set(item.group, bucket);
    });
    return Array.from(map.entries());
  }, [filtered]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-command-system="palette"
      aria-label="Paleta de comandos y acciones rápidas"
      className="fixed inset-0 z-[70] flex items-end justify-center sm:items-start sm:pt-[12vh]"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-[#0B2239]/50 backdrop-blur-[2px]"
      />

      <div className="relative z-10 flex max-h-[86dvh] w-full flex-col overflow-hidden rounded-t-[24px] border border-slate-200/90 bg-white pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_24px_60px_rgba(11,34,57,0.24)] sm:mx-4 sm:max-h-[72dvh] sm:max-w-xl sm:rounded-2xl sm:pb-0">
        <div
          aria-hidden="true"
          className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-slate-300 sm:hidden"
        />

        <div className="flex items-center gap-2.5 border-b border-slate-200/85 px-4 py-3">
          <Search
            className="h-4.5 w-4.5 shrink-0 text-[#124696]"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                if (filtered.length > 0) {
                  setActiveIndex((prev) => (prev + 1) % filtered.length);
                }
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                if (filtered.length > 0) {
                  setActiveIndex(
                    (prev) => (prev - 1 + filtered.length) % filtered.length
                  );
                }
              } else if (event.key === "Enter" && safeIndex >= 0) {
                event.preventDefault();
                onExecute(filtered[safeIndex]);
              }
            }}
            placeholder="Ir a sección o buscar acción…"
            aria-label="Buscar comando o sección"
            className="min-h-10 min-w-0 flex-1 bg-transparent text-base font-medium text-[#0B2239] placeholder:text-slate-400 focus:outline-none md:text-sm"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setActiveIndex(0);
                inputRef.current?.focus();
              }}
              aria-label="Limpiar búsqueda"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-[#0B2239]"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar acciones rápidas"
              className="inline-flex min-h-11 items-center justify-center rounded-xl px-2.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-[#0B2239]"
            >
              <span className="sm:hidden">Cerrar</span>
              <kbd className="hidden rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600 sm:inline">
                Esc
              </kbd>
            </button>
          )}
        </div>

        <div
          role="listbox"
          aria-label="Resultados de comandos"
          className="flex-1 overflow-y-auto overscroll-contain p-2 sm:p-2.5"
        >
          {grouped.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-sm font-semibold text-[#0B2239]">
                Sin coincidencias para «{query.trim()}»
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Prueba con palabras como «agenda», «qr», «yape», «tarifas» o «plan».
              </p>
            </div>
          ) : (
            grouped.map(([groupName, entries]) => (
              <div key={groupName} className="mb-2 last:mb-0">
                <p className="px-3 pt-2 pb-1 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  {groupName}
                </p>
                <div className="space-y-0.5">
                  {entries.map(({ item, flatIndex }) => {
                    const Icon = item.icon;
                    const active = flatIndex === safeIndex;
                    return (
                      <button
                        key={item.id}
                        ref={(el) => {
                          itemRefs.current[flatIndex] = el;
                        }}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onMouseEnter={() => setActiveIndex(flatIndex)}
                        onClick={() => onExecute(item)}
                        className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-150 motion-reduce:transition-none ${
                          active
                            ? "bg-[#EFF6FF] text-[#0B2239]"
                            : "text-[#0B2239] hover:bg-slate-50"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                              active
                                ? "border-[#124696]/25 bg-[#124696] text-white"
                                : "border-slate-200/80 bg-slate-50 text-[#0B2239]"
                            }`}
                          >
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-2 text-sm font-bold leading-snug">
                              <span className="truncate">{item.label}</span>
                              {item.isCurrent && (
                                <span className="rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-bold text-[#16A34A]">
                                  Actual
                                </span>
                              )}
                              {typeof item.badge === "number" &&
                                item.badge > 0 && (
                                  <span className="tabular-nums rounded-full bg-[#F59E0B] px-2 py-0.5 text-[10px] font-bold text-[#0B2239]">
                                    {item.badge} pend.
                                  </span>
                                )}
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-slate-600">
                              {item.subtitle}
                            </span>
                          </span>
                        </span>

                        {item.chordKey && (
                          <span
                            aria-hidden="true"
                            className="hidden shrink-0 items-center gap-1 text-[11px] font-semibold text-slate-500 sm:inline-flex"
                          >
                            <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                              G
                            </kbd>
                            <span>luego</span>
                            <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                              {item.chordKey}
                            </kbd>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden items-center justify-between border-t border-slate-200/80 bg-slate-50/85 px-4 py-2 text-[11px] text-slate-600 sm:flex">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono font-bold text-slate-700">
                ↑↓
              </kbd>
              <span>Navegar</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
              <span>Abrir</span>
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenShortcuts}
            className="inline-flex items-center gap-1 font-semibold text-[#124696] hover:underline"
          >
            <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ver todos los atajos (?)</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function ShortcutsHelpModal({
  commands,
  onClose,
  onOpenPalette,
}: {
  commands: readonly CommandActionItem[];
  onClose: () => void;
  onOpenPalette: () => void;
}) {
  const chordCommands = commands.filter((cmd) => Boolean(cmd.chordKey));

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-command-system="shortcuts"
      aria-labelledby="shortcuts-modal-title"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-[#0B2239]/50 backdrop-blur-[2px]"
      />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_60px_rgba(11,34,57,0.22)]">
        <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4.5 w-4.5 text-[#124696]" aria-hidden="true" />
            <h2
              id="shortcuts-modal-title"
              className="text-sm font-bold text-[#0B2239]"
            >
              Atajos de teclado disponibles
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ayuda de atajos"
            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-[#0B2239]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[70dvh] space-y-4 overflow-y-auto p-5 text-xs">
          <div className="space-y-2">
            <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Generales
            </p>
            <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2">
              <span className="font-medium text-[#0B2239]">
                Abrir paleta de comandos
              </span>
              <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-700">
                <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5">
                  ⌘K
                </kbd>
                <span className="text-slate-400">/</span>
                <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5">
                  Ctrl+K
                </kbd>
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2">
              <span className="font-medium text-[#0B2239]">
                Mostrar esta guía rápida
              </span>
              <kbd className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono font-bold text-slate-700">
                ?
              </kbd>
            </div>
          </div>

          {chordCommands.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                Navegación directa (fuera de campos de texto)
              </p>
              {chordCommands.map((cmd) => (
                <div
                  key={cmd.id}
                  className="flex items-center justify-between rounded-xl px-2.5 py-1.5 hover:bg-slate-50"
                >
                  <span className="font-medium text-[#0B2239]">{cmd.label}</span>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-slate-700">
                    <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5">
                      G
                    </kbd>
                    <span className="font-sans text-slate-400">luego</span>
                    <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5">
                      {cmd.chordKey}
                    </kbd>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200/80 bg-slate-50/80 px-5 py-3">
          <span className="text-[11px] text-slate-500">
            Se desactivan automáticamente al escribir
          </span>
          <button
            type="button"
            onClick={onOpenPalette}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#124696] px-3 text-xs font-bold text-white transition-colors hover:bg-[#0E3A7D]"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Buscar comando</span>
          </button>
        </div>
      </div>
    </div>
  );
}
