import type { Metadata } from "next";

export const PUBLIC_INDEXABLE_PATHS = ["/", "/explorar", "/privacidad", "/terminos"] as const;

function getIndexableSiteOrigin(): URL | undefined {
  if (process.env.NODE_ENV !== "production" || process.env.SITE_INDEXABLE !== "true") return;

  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw || !/^https:\/\/[^/?#@\\\s]+\/?$/i.test(raw)) return;

  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/\.$/, "");
    const domain = /^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z][a-z\d-]*$/i;
    const reserved = /(?:^|\.)(?:localhost|local|internal|test|invalid|example|onion|example\.(?:com|net|org))$/i;
    if (url.port || url.username || url.password || !domain.test(host) || reserved.test(host)) return;
    return new URL(`https://${host}`);
  } catch {
    return undefined;
  }
}

export const indexableSiteOrigin = getIndexableSiteOrigin();

export function publicPageMetadata(path: (typeof PUBLIC_INDEXABLE_PATHS)[number]): Metadata {
  if (!indexableSiteOrigin) return {};
  return {
    robots: { index: true, follow: true },
    alternates: { canonical: new URL(path, indexableSiteOrigin) },
  };
}
