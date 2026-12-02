import type { Metadata } from "next";
import { Suspense } from "react";
import {
  LoginPageSkeleton,
  LoginView,
} from "@/webapp/features/auth/LoginView";

export const metadata: Metadata = {
  title: "Iniciar Sesión",
  description:
    "Panel de acceso unificado para complejos deportivos afiliados y jugadores.",
};

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginPageSkeleton />}>
      <LoginView />
    </Suspense>
  );
}
