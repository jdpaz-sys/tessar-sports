"use client";

import {
  AlertCircle,
  ArrowRight,
  Bell,
  CalendarDays,
  CheckCheck,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { esRutaRelativaSegura, esUuidValido } from "@/webapp/api/jugador";
import {
  buildNotificacionesCacheKey,
  listarNotificaciones,
  marcarNotificacionLeida,
  marcarTodasNotificacionesLeidas,
  NOTIFICACIONES_DEFAULT_LIMIT,
  resolverDestinoNotificacion,
  soportaBandejaNotificacionesApi,
} from "@/webapp/api/notificaciones";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import { MobileSheet } from "@/webapp/components/MobileSheet";
import { useAuth } from "@/webapp/features/auth/AuthContext";
import { VALIDAR_ROUTE } from "@/webapp/features/auth/loginRedirect";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import {
  formatDateTimeLima,
  formatTimeLima,
  getTodayIsoDateLima,
} from "@/webapp/lib/peruFormat";
import { isAbortError } from "@/webapp/types/api";
import type { UserRole } from "@/webapp/types/auth";
import type { NotificacionItem } from "@/webapp/types/notificaciones";

export interface NotificacionesBellProps {
  variant?: "light" | "dark";
  onlyRoles?: readonly UserRole[];
  activeComplejoId?: string;
  onSelectComplejo?: (complejoId: string) => void;
}

type FiltroBandeja = "todas" | "no_leidas";

function formatTimestampNotificacionLima(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return "";
  }
  const hoyLima = getTodayIsoDateLima();
  const diaItemLima = getTodayIsoDateLima(parsed);
  if (diaItemLima === hoyLima) {
    const hora = formatTimeLima(iso);
    return hora ? `Hoy · ${hora}` : formatDateTimeLima(iso);
  }
  return formatDateTimeLima(iso);
}

function resolveNotificacionVisual(tipoRaw: string): {
  Icon: typeof Bell;
  boxClass: string;
} {
  const tipo = tipoRaw.trim().toUpperCase();

  if (tipo === "RESERVA_CONFIRMADA") {
    return {
      Icon: CheckCircle2,
      boxClass: "bg-[#DCFCE7] text-[#16A34A]",
    };
  }

  if (
    tipo === "COMPROBANTE_POR_VALIDAR" ||
    tipo === "RESERVA_POR_VALIDAR" ||
    tipo === "RESERVA_SLA_VALIDACION" ||
    tipo === "SUSCRIPCION_POR_VENCER"
  ) {
    return {
      Icon: Clock,
      boxClass: "bg-amber-50 text-[#F59E0B] ring-1 ring-amber-200/80",
    };
  }

  if (
    tipo === "COMPROBANTE_RECHAZADO" ||
    tipo === "SUSCRIPCION_VENCIDA" ||
    tipo === "RESERVA_NO_SHOW" ||
    tipo === "FALTAS_UMBRAL"
  ) {
    return {
      Icon: AlertCircle,
      boxClass: "bg-red-50 text-red-600 ring-1 ring-red-200/70",
    };
  }

  if (tipo.includes("SAAS") || tipo.includes("PLAN")) {
    return {
      Icon: CreditCard,
      boxClass: "bg-[#EFF6FF] text-[#124696]",
    };
  }

  return {
    Icon: CalendarDays,
    boxClass: "bg-[#EFF6FF] text-[#124696]",
  };
}

function emptyCopyByRole(
  rol: UserRole,
  soloNoLeidas: boolean
): { title: string; description: string } {
  if (soloNoLeidas) {
    return {
      title: "Estás al día",
      description:
        "No tienes notificaciones pendientes por leer en este momento.",
    };
  }

  switch (rol) {
    case "JUGADOR":
      return {
        title: "Tu bandeja está tranquila",
        description:
          "Aquí aparecerán las confirmaciones de tus reservas, pases QR y recordatorios antes de cada partido.",
      };
    case "DUENO":
      return {
        title: "Sin alertas nuevas por ahora",
        description:
          "Aquí recibirás avisos de comprobantes por validar, reprogramaciones y estado de tu suscripción.",
      };
    case "SUPER_ADMIN":
      return {
        title: "Sin notificaciones pendientes",
        description:
          "Los avisos administrativos de complejos y suscripciones aparecerán en esta bandeja.",
      };
    case "RECEPCIONISTA":
      return {
        title: "Operación en vivo desde recepción",
        description:
          "Las nuevas solicitudes de pago y pases QR del complejo se gestionan directamente desde Validar pagos y Agenda diaria.",
      };
  }
}

export function NotificacionesBell({
  variant = "light",
  onlyRoles,
  activeComplejoId,
  onSelectComplejo,
}: NotificacionesBellProps) {
  const { user, status } = useAuth();
  const router = useRouter();
  const acquireAction = useSubmitLock();

  const [open, setOpen] = useState(false);
  const [filtro, setFiltro] = useState<FiltroBandeja>("todas");
  const [extraPages, setExtraPages] = useState<{
    key: string;
    items: NotificacionItem[];
    total: number;
  }>({ key: "", items: [], total: 0 });
  const [noLeidasView, setNoLeidasView] = useState<{
    loaded: boolean;
    loading: boolean;
    error: string | null;
    items: NotificacionItem[];
    total: number;
    offset: number;
  }>({
    loaded: false,
    loading: false,
    error: null,
    items: [],
    total: 0,
    offset: 0,
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadMoreAbortRef = useRef<AbortController | null>(null);
  const unreadFilterAbortRef = useRef<AbortController | null>(null);
  const lastFocusRefreshRef = useRef<number>(0);

  const isAllowedRole =
    Boolean(user) &&
    (!onlyRoles || (user !== null && onlyRoles.includes(user.rol)));
  const isReadyAuthenticated =
    status === "authenticated" && Boolean(user?.activo) && isAllowedRole;
  const supportsApi =
    isReadyAuthenticated && soportaBandejaNotificacionesApi(user?.rol);

  const cacheKey = user
    ? buildNotificacionesCacheKey(user.id)
    : "notificaciones:bandeja:anon";

  const fetchInitialPage = useCallback(
    (signal: AbortSignal) =>
      listarNotificaciones(
        { limit: NOTIFICACIONES_DEFAULT_LIMIT, offset: 0 },
        signal
      ),
    []
  );

  const bandejaSwr = useSwrResource(cacheKey, fetchInitialPage, {
    enabled: supportsApi,
  });

  const revalidateBandeja = bandejaSwr.revalidate;

  useEffect(() => {
    return () => {
      loadMoreAbortRef.current?.abort();
      unreadFilterAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!supportsApi) return;

    const onVisibilityOrFocus = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < 30_000) return;
      lastFocusRefreshRef.current = now;
      void revalidateBandeja();
    };

    window.addEventListener("focus", onVisibilityOrFocus);
    document.addEventListener("visibilitychange", onVisibilityOrFocus);
    return () => {
      window.removeEventListener("focus", onVisibilityOrFocus);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
    };
  }, [supportsApi, revalidateBandeja]);

  const cargarFiltroNoLeidas = useCallback(async (offset = 0) => {
    unreadFilterAbortRef.current?.abort();
    const controller = new AbortController();
    unreadFilterAbortRef.current = controller;

    setNoLeidasView((prev) => ({
      ...prev,
      loading: true,
      error: null,
    }));

    try {
      const res = await listarNotificaciones(
        {
          solo_no_leidas: true,
          limit: NOTIFICACIONES_DEFAULT_LIMIT,
          offset,
        },
        controller.signal
      );
      if (controller.signal.aborted) return;
      setNoLeidasView((prev) => ({
        loaded: true,
        loading: false,
        error: null,
        items:
          offset === 0
            ? res.items
            : [
                ...prev.items,
                ...res.items.filter(
                  (cand) => !prev.items.some((p) => p.id === cand.id)
                ),
              ],
        total: res.total,
        offset,
      }));
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) return;
      setNoLeidasView((prev) => ({
        ...prev,
        loaded: true,
        loading: false,
        error: "No pudimos actualizar las notificaciones sin leer.",
      }));
    }
  }, []);

  const baseItems = useMemo(
    () => bandejaSwr.data?.items ?? [],
    [bandejaSwr.data?.items]
  );
  const baseTotal = bandejaSwr.data?.total ?? 0;
  const totalNoLeidas = supportsApi
    ? (bandejaSwr.data?.total_no_leidas ?? 0)
    : 0;

  const extraKey = `${cacheKey}:${baseItems[0]?.id ?? "empty"}:${baseTotal}`;
  const validExtras = useMemo(
    () => (extraPages.key === extraKey ? extraPages.items : []),
    [extraKey, extraPages.items, extraPages.key]
  );

  const mergedAllItems = useMemo(() => {
    if (validExtras.length === 0) return baseItems;
    const seen = new Set(baseItems.map((i) => i.id));
    const combined = [...baseItems];
    for (const item of validExtras) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        combined.push(item);
      }
    }
    return combined;
  }, [baseItems, validExtras]);

  const visibleItems =
    filtro === "no_leidas" ? noLeidasView.items : mergedAllItems;
  const visibleTotal = filtro === "no_leidas" ? noLeidasView.total : baseTotal;
  const hasMore = supportsApi && visibleItems.length < visibleTotal;
  const isInitialLoading =
    supportsApi &&
    (filtro === "no_leidas"
      ? noLeidasView.loading && !noLeidasView.loaded
      : bandejaSwr.isLoading);

  if (!isReadyAuthenticated || !user) {
    return null;
  }

  const isDark = variant === "dark";

  const handleOpenDrawer = () => {
    setActionError(null);
    setOpen(true);
    if (supportsApi) {
      void revalidateBandeja();
      if (filtro === "no_leidas") {
        void cargarFiltroNoLeidas(0);
      }
    }
  };

  const handleCloseDrawer = () => {
    if (markingAll) return;
    setOpen(false);
    setActionError(null);
  };

  const handleSwitchFiltro = (next: FiltroBandeja) => {
    setFiltro(next);
    setActionError(null);
    if (next === "no_leidas" && supportsApi) {
      void cargarFiltroNoLeidas(0);
    }
  };

  const handleRefreshManual = () => {
    if (!supportsApi) return;
    setActionError(null);
    void revalidateBandeja();
    if (filtro === "no_leidas") {
      void cargarFiltroNoLeidas(0);
    }
  };

  const handleLoadMore = async () => {
    if (!supportsApi || loadingMore || !hasMore) return;

    if (filtro === "no_leidas") {
      setLoadingMore(true);
      try {
        await cargarFiltroNoLeidas(noLeidasView.items.length);
      } finally {
        setLoadingMore(false);
      }
      return;
    }

    loadMoreAbortRef.current?.abort();
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;

    setLoadingMore(true);
    setActionError(null);

    try {
      const nextRes = await listarNotificaciones(
        {
          limit: NOTIFICACIONES_DEFAULT_LIMIT,
          offset: mergedAllItems.length,
        },
        controller.signal
      );
      if (controller.signal.aborted) return;

      setExtraPages((prev) => {
        const currentExtras = prev.key === extraKey ? prev.items : [];
        return {
          key: extraKey,
          items: [...currentExtras, ...nextRes.items],
          total: nextRes.total,
        };
      });
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) return;
      setActionError("No pudimos cargar notificaciones anteriores.");
    } finally {
      if (!controller.signal.aborted) {
        setLoadingMore(false);
      }
    }
  };

  const handleMarkAllRead = async () => {
    if (!supportsApi || totalNoLeidas <= 0) return;
    const release = acquireAction();
    if (!release) return;

    setMarkingAll(true);
    setActionError(null);

    try {
      await marcarTodasNotificacionesLeidas();
      setExtraPages((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.leida ? item : { ...item, leida: true }
        ),
      }));
      setNoLeidasView((prev) => ({
        ...prev,
        items: [],
        total: 0,
      }));
      void revalidateBandeja();
    } catch (err: unknown) {
      if (!isAbortError(err)) {
        setActionError("No se pudieron marcar todas como leídas. Intenta nuevamente.");
      }
    } finally {
      release();
      setMarkingAll(false);
    }
  };

  const handleClickNotificacion = async (item: NotificacionItem) => {
    if (busyItemId) return;
    setActionError(null);

    if (!item.leida && supportsApi) {
      setBusyItemId(item.id);
      setExtraPages((prev) => ({
        ...prev,
        items: prev.items.map((cand) =>
          cand.id === item.id ? { ...cand, leida: true } : cand
        ),
      }));
      setNoLeidasView((prev) => ({
        ...prev,
        items: prev.items.filter((cand) => cand.id !== item.id),
        total: Math.max(0, prev.total - 1),
      }));

      try {
        await marcarNotificacionLeida(item.id);
      } catch {
        // Si falla la red, no bloqueamos la navegación del usuario a su destino operativo.
      } finally {
        setBusyItemId(null);
      }
    }

    if (
      user.rol === "DUENO" &&
      onSelectComplejo &&
      esUuidValido(item.complejo_id) &&
      item.complejo_id !== activeComplejoId
    ) {
      onSelectComplejo(item.complejo_id);
    }

    const destino = resolverDestinoNotificacion(item, user.rol);
    setOpen(false);
    if (destino && esRutaRelativaSegura(destino)) {
      router.push(destino);
    }
  };

  const emptyCopy = emptyCopyByRole(user.rol, filtro === "no_leidas");
  const ariaLabelBell =
    totalNoLeidas > 0
      ? `Notificaciones, ${totalNoLeidas} sin leer`
      : "Notificaciones";

  return (
    <>
      <button
        type="button"
        onClick={handleOpenDrawer}
        aria-label={ariaLabelBell}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={ariaLabelBell}
        className={`relative inline-flex shrink-0 touch-manipulation items-center justify-center transition-[background-color,border-color,color,transform] duration-150 ease-out select-none active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-[#124696]/40 focus-visible:outline-none motion-reduce:transform-none ${
          isDark
            ? "min-h-10 min-w-10 rounded-xl border border-white/15 bg-white/[0.06] text-slate-200 hover:border-white/30 hover:bg-white/[0.12] hover:text-white"
            : "min-h-11 min-w-11 rounded-full border border-slate-200/90 bg-white text-[#0B2239] hover:border-[#124696]/40 hover:bg-[#F8FAFC]"
        }`}
      >
        <Bell className="h-4.5 w-4.5" aria-hidden="true" />
        {totalNoLeidas > 0 && (
          <span
            aria-hidden="true"
            className={`tabular-nums absolute -top-1 -right-1 inline-flex h-[19px] min-w-[19px] items-center justify-center rounded-full px-1 text-[10px] leading-none font-extrabold ring-2 ${
              isDark
                ? "bg-[#F59E0B] text-[#0B2239] ring-[#0B2239]"
                : "bg-[#124696] text-white ring-white"
            }`}
          >
            {totalNoLeidas > 99 ? "99+" : totalNoLeidas}
          </span>
        )}
      </button>

      <MobileSheet
        open={open}
        onClose={handleCloseDrawer}
        busy={markingAll}
        title="Notificaciones"
        subtitle="Avisos operativos · Hora de Perú"
        desktopMaxWidthClass="md:max-w-md"
        headerExtra={
          totalNoLeidas > 0 ? (
            <span className="tabular-nums inline-flex shrink-0 items-center rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-xs font-extrabold text-[#124696]">
              {totalNoLeidas} {totalNoLeidas === 1 ? "nueva" : "nuevas"}
            </span>
          ) : undefined
        }
      >
        <div className="flex flex-col">
          {supportsApi && (
            <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-[#F8FAFC]/95 px-4 py-2.5 backdrop-blur-xs sm:px-5">
              <div
                role="tablist"
                aria-label="Filtrar notificaciones"
                className="inline-flex rounded-xl border border-slate-200/90 bg-white p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={filtro === "todas"}
                  onClick={() => handleSwitchFiltro("todas")}
                  className={`min-h-8 rounded-lg px-3 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-[#124696] ${
                    filtro === "todas"
                      ? "bg-[#0B2239] text-white"
                      : "text-slate-600 hover:text-[#0B2239]"
                  }`}
                >
                  Todas
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={filtro === "no_leidas"}
                  onClick={() => handleSwitchFiltro("no_leidas")}
                  className={`tabular-nums min-h-8 rounded-lg px-3 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-[#124696] ${
                    filtro === "no_leidas"
                      ? "bg-[#0B2239] text-white"
                      : "text-slate-600 hover:text-[#0B2239]"
                  }`}
                >
                  Sin leer{totalNoLeidas > 0 ? ` (${totalNoLeidas})` : ""}
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {totalNoLeidas > 0 && (
                  <button
                    type="button"
                    disabled={markingAll}
                    onClick={() => {
                      void handleMarkAllRead();
                    }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-2.5 text-xs font-bold text-[#124696] transition-colors hover:border-[#124696]/40 hover:bg-[#EFF6FF]/60 focus-visible:outline-2 focus-visible:outline-[#124696] disabled:opacity-55"
                  >
                    {markingAll ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Marcar todas como leídas</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleRefreshManual}
                  disabled={bandejaSwr.isValidating || noLeidasView.loading}
                  aria-label="Actualizar notificaciones"
                  title="Actualizar notificaciones"
                  className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-[#0B2239] focus-visible:outline-2 focus-visible:outline-[#124696] disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      bandejaSwr.isValidating || noLeidasView.loading
                        ? "animate-spin text-[#124696]"
                        : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>
          )}

          {(actionError ||
            (filtro === "no_leidas" ? noLeidasView.error : bandejaSwr.error?.message)) && (
            <div
              role="alert"
              className="mx-4 mt-3 flex items-start justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-600 sm:mx-5"
            >
              <span>
                {actionError ??
                  (filtro === "no_leidas"
                    ? noLeidasView.error
                    : bandejaSwr.error?.message)}
              </span>
              <button
                type="button"
                onClick={handleRefreshManual}
                className="shrink-0 font-bold underline"
              >
                Reintentar
              </button>
            </div>
          )}

          {isInitialLoading ? (
            <div aria-busy="true" className="space-y-2.5 p-4 sm:p-5">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-20 animate-pulse rounded-2xl border border-slate-200/80 bg-[#F8FAFC]"
                />
              ))}
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-12 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200/80 bg-[#F8FAFC] text-[#124696]">
                <Bell className="h-5 w-5" aria-hidden="true" />
              </span>
              <p className="mt-3.5 text-base font-bold text-[#0B2239]">
                {emptyCopy.title}
              </p>
              <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-600 sm:text-sm">
                {emptyCopy.description}
              </p>
              {user.rol === "RECEPCIONISTA" && (
                <Link
                  href={VALIDAR_ROUTE}
                  onClick={() => setOpen(false)}
                  className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#0B2239] px-4 text-xs font-bold text-white hover:bg-[#124696] focus-visible:outline-2 focus-visible:outline-[#124696]"
                >
                  <span>Ir a Validar pagos</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {visibleItems.map((item) => {
                const { Icon, boxClass } = resolveNotificacionVisual(item.tipo);
                const timestamp = formatTimestampNotificacionLima(item.created_at);
                const isBusy = busyItemId === item.id;

                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        void handleClickNotificacion(item);
                      }}
                      className={`flex w-full touch-manipulation items-start gap-3 px-4 py-3.5 text-left transition-colors focus-visible:bg-[#F8FAFC] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#124696]/40 focus-visible:outline-none sm:px-5 ${
                        item.leida
                          ? "bg-white hover:bg-[#F8FAFC]"
                          : "bg-[#EFF6FF]/45 hover:bg-[#EFF6FF]/75"
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${boxClass}`}
                      >
                        <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                      </span>

                      <span className="min-w-0 flex-1 space-y-1">
                        <span className="flex items-start justify-between gap-2">
                          <span
                            className={`text-sm leading-snug wrap-anywhere ${
                              item.leida
                                ? "font-semibold text-[#0B2239]"
                                : "font-extrabold text-[#0B2239]"
                            }`}
                          >
                            {item.titulo}
                          </span>
                          {!item.leida && (
                            <span
                              aria-label="No leída"
                              className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#124696]"
                            />
                          )}
                        </span>

                        <span className="block text-xs leading-relaxed text-slate-600 wrap-anywhere">
                          {item.mensaje}
                        </span>

                        <span className="flex items-center justify-between gap-2 pt-0.5">
                          {timestamp ? (
                            <span className="tabular-nums text-[11px] font-medium text-slate-500">
                              {timestamp}
                            </span>
                          ) : (
                            <span />
                          )}
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#124696]">
                            <span>Ver detalle</span>
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </span>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {hasMore && (
            <div className="border-t border-slate-100 p-4">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => {
                  void handleLoadMore();
                }}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-200/90 bg-[#F8FAFC] px-4 text-xs font-bold text-[#0B2239] transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-[#124696] disabled:opacity-60"
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-[#124696]" aria-hidden="true" />
                    <span>Cargando anteriores…</span>
                  </>
                ) : (
                  <span className="tabular-nums">
                    Cargar anteriores ({visibleItems.length} de {visibleTotal})
                  </span>
                )}
              </button>
            </div>
          )}
        </div>
      </MobileSheet>
    </>
  );
}
