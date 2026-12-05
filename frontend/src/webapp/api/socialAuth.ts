import type { AuthTokensResponse } from "@/webapp/types/auth";

export type SocialAuthProviderId = "google";
export type SocialAuthResult = AuthTokensResponse;

export interface SocialAuthAdapter {
  authenticate(credential: string): Promise<SocialAuthResult>;
}

// Cuando Go exponga POST /api/v1/auth/google, registra aquí el adaptador que
// envíe { credential }, reciba los tokens con credentials: "include" y habilita GIS en la CSP.
// Configura NEXT_PUBLIC_GOOGLE_CLIENT_ID con el ID web y sus orígenes autorizados.
const adapters: Partial<Record<SocialAuthProviderId, SocialAuthAdapter>> = {};

export function getSocialAuthAdapter(provider: SocialAuthProviderId) {
  return adapters[provider];
}

export const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ?? "";

export function isGoogleAuthEnabled() {
  return Boolean(googleClientId && getSocialAuthAdapter("google"));
}
