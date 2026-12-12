"use client";

import Link from "next/link";
import { type ComponentProps, useSyncExternalStore } from "react";
import {
  getPublicIntroClientSnapshot,
  getPublicIntroServerSnapshot,
  PUBLIC_INTRO_LEGAL_QUERY,
  subscribePublicIntroSession,
} from "./publicIntroSession";

type PublicLegalLinkProps = Omit<ComponentProps<typeof Link>, "href"> & {
  href: "/terminos" | "/privacidad";
};

export function PublicLegalLink({ href, ...props }: PublicLegalLinkProps) {
  const intro = useSyncExternalStore(
    subscribePublicIntroSession,
    getPublicIntroClientSnapshot,
    getPublicIntroServerSnapshot,
  );
  const destination = intro === "already-consumed" ? `${href}?${PUBLIC_INTRO_LEGAL_QUERY}` : href;

  return <Link {...props} href={destination} referrerPolicy="origin" />;
}
