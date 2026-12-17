"use client";

import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { getMe, logout } from "@/webapp/api/auth";
import { getSessionScope, updateSessionUser } from "@/webapp/api/storage";
import { AdminEntryLoader } from "@/webapp/features/auth/AdminEntryLoader";
import {
  getHomeRouteForRole,
  useAuth,
} from "@/webapp/features/auth/AuthContext";
import type { AuthUser, UserRole } from "@/webapp/types/auth";

interface RoleGuardProps {
  allowedRoles: readonly UserRole[];
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

function AdminIdentityGate({
  user,
  scope,
  children,
}: {
  user: AuthUser;
  scope: number;
  children: React.ReactNode;
}) {
  const [verified, setVerified] = useState(false);
  const { id } = user;

  useEffect(() => {
    const controller = new AbortController();
    async function verify() {
      try {
        const identity = await getMe(controller.signal);
        if (
          !controller.signal.aborted &&
          scope === getSessionScope() &&
          identity.id === id &&
          identity.rol === "SUPER_ADMIN" &&
          identity.activo
        ) {
          updateSessionUser(identity);
          setVerified(true);
          return;
        }
      } catch {
        // El contenido sigue bloqueado hasta cerrar la sesión.
      }

      if (controller.signal.aborted || scope !== getSessionScope()) {
        return;
      }
      await logout(scope);
    }
    void verify();
    return () => controller.abort();
  }, [id, scope]);

  if (!verified) {
    return <AdminEntryLoader label="Verificando acceso administrativo..." />;
  }
  return children;
}

function RoleGuardInner({ allowedRoles, children, fallback }: RoleGuardProps) {
  const { user, status } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const requiresAdmin = allowedRoles.length === 1 && allowedRoles[0] === "SUPER_ADMIN";

  useEffect(() => {
    if (status === "loading") {
      return;
    }
    if (!user) {
      const { search, hash } = window.location;
      const destination = `${pathname || "/"}${search}${hash}`;
      const next = requiresAdmin
        ? "/admin/acceso"
        : `/login?next=${encodeURIComponent(destination)}`;
      router.replace(next);
      return;
    }
    if (!allowedRoles.includes(user.rol)) {
      router.replace(getHomeRouteForRole(user.rol));
    }
  }, [status, user, pathname, allowedRoles, requiresAdmin, router]);

  if (status === "loading") {
    return fallback ?? <AdminEntryLoader label="Verificando sesión..." />;
  }
  if (!user) {
    return <AdminEntryLoader label="Redirigiendo al acceso..." />;
  }
  if (!allowedRoles.includes(user.rol)) {
    return <AdminEntryLoader label="Redirigiendo a tu espacio..." />;
  }
  if (requiresAdmin) {
    const scope = getSessionScope();
    return (
      <AdminIdentityGate key={`${pathname}:${scope}`} user={user} scope={scope}>
        {children}
      </AdminIdentityGate>
    );
  }
  return children;
}

export function RoleGuard({ allowedRoles, children, fallback }: RoleGuardProps) {
  return (
    <Suspense fallback={fallback ?? <AdminEntryLoader label="Cargando módulo..." />}>
      <RoleGuardInner allowedRoles={allowedRoles} fallback={fallback}>
        {children}
      </RoleGuardInner>
    </Suspense>
  );
}
