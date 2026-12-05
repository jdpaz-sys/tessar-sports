"use client";

import Script from "next/script";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { googleClientId, isGoogleAuthEnabled } from "@/webapp/api/socialAuth";

interface GoogleIdentity {
  initialize(options: { client_id: string; callback: (response: { credential: string }) => void }): void;
  renderButton(element: HTMLElement, options: {
    theme: "outline";
    size: "large";
    text: "continue_with";
    locale: string;
    width: number;
  }): void;
}

type GoogleWindow = Window & { google?: { accounts: { id: GoogleIdentity } } };

let initialized = false;
let receiveCredential: ((credential: string) => void) | undefined;

interface SocialAuthSectionProps {
  disabled: boolean;
  onCredential: (credential: string) => void;
}

function GoogleButton({ disabled, onCredential }: SocialAuthSectionProps) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const authenticate = useEffectEvent((credential: string) => {
    if (!disabled) onCredential(credential);
  });

  useEffect(() => {
    if (!ready || !container.current) return;
    const identity = (window as GoogleWindow).google?.accounts.id;
    if (!identity) return;

    const element = container.current;
    const deliver = (credential: string) => authenticate(credential);
    receiveCredential = deliver;
    if (!initialized) {
      identity.initialize({
        client_id: googleClientId,
        callback: ({ credential }) => receiveCredential?.(credential),
      });
      initialized = true;
    }

    identity.renderButton(element, {
      theme: "outline",
      size: "large",
      text: "continue_with",
      locale: "es-419",
      width: Math.min(element.clientWidth, 400),
    });
    return () => {
      if (receiveCredential === deliver) receiveCredential = undefined;
      element.replaceChildren();
    };
  }, [ready]);

  return (
    <>
      <Script src="https://accounts.google.com/gsi/client" onReady={() => {
        setReady(Boolean((window as GoogleWindow).google?.accounts.id));
      }} />
      {ready && (
        <div className="mt-4 space-y-2" inert={disabled}>
          <p className="flex items-center gap-3 text-xs text-slate-600 before:h-px before:flex-1 before:bg-slate-200 after:h-px after:flex-1 after:bg-slate-200">
            o continúa con
          </p>
          <div ref={container} className="flex min-h-[44px] items-center justify-center" />
        </div>
      )}
    </>
  );
}

export function SocialAuthSection(props: SocialAuthSectionProps) {
  if (!isGoogleAuthEnabled()) return null;
  return <GoogleButton {...props} />;
}
