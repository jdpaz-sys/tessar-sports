import type { MetadataRoute } from "next";
import { indexableSiteOrigin } from "@/shared/site-seo";

export default function robots(): MetadataRoute.Robots {
  return {
    // Permite que el rastreador lea noindex, incluso en un entorno no público.
    rules: { userAgent: "*", allow: "/" },
    sitemap: indexableSiteOrigin ? new URL("/sitemap.xml", indexableSiteOrigin).href : undefined,
  };
}
