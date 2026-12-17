"use client";

import type { ReactNode } from "react";
import { useAuth } from "@/webapp/features/auth/AuthContext";
import { RoleGuard } from "@/webapp/features/auth/RoleGuard";
import { useSedeActiva } from "../sedes/SedeActivaContext";

const ROLES_DUENO = ["DUENO"] as const;
const ROLES_OPERATIVOS = ["DUENO", "RECEPCIONISTA"] as const;

function SedeContent({ children, fallback }: { children: ReactNode; fallback?: ReactNode }) {
  const { sedeActiva, cargando, error } = useSedeActiva();

  if (sedeActiva) return <div key={sedeActiva.id}>{children}</div>;
  if (cargando) {
    return fallback ?? <p role="status" className="text-sm text-slate-600">Cargando sedes…</p>;
  }
  if (error) return null;
  return <p className="text-sm text-slate-600">Tu cuenta aún no tiene una sede asignada.</p>;
}

export function DuenoSiteContent({ children, fallback }: { children: ReactNode; fallback?: ReactNode }) {
  const { user } = useAuth();

  if (user?.rol === "DUENO") return <SedeContent fallback={fallback}>{children}</SedeContent>;
  return user?.rol === "RECEPCIONISTA" ? children : null;
}

// Cada página protege el módulo que consulta datos. El layout puede montar su estado inicial.
export function DuenoPageAccess({
  children,
  fallback,
  operativo = false,
}: {
  children: ReactNode;
  fallback: ReactNode;
  operativo?: boolean;
}) {
  return (
    <RoleGuard allowedRoles={operativo ? ROLES_OPERATIVOS : ROLES_DUENO} fallback={fallback}>
      <DuenoSiteContent fallback={fallback}>{children}</DuenoSiteContent>
    </RoleGuard>
  );
}

export function DuenoPageLoading({
  title,
  description,
  icon,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
}) {
  return (
    <section className="space-y-4">
      <header className={icon ? "rounded-2xl border border-slate-200/85 bg-white p-4 sm:p-5" : undefined}>
        <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-[#0B2239] sm:text-3xl">
          {icon && (
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#EFF6FF] text-[#124696]">
              {icon}
            </span>
          )}
          {title}
        </h1>
        {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
      </header>
      <p role="status" className="text-sm text-slate-600">Preparando el panel…</p>
    </section>
  );
}
