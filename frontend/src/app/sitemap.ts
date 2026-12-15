import type { MetadataRoute } from "next";
import { indexableSiteOrigin, PUBLIC_INDEXABLE_PATHS } from "@/shared/site-seo";

export default function sitemap(): MetadataRoute.Sitemap {
  if (!indexableSiteOrigin) return [];
  return PUBLIC_INDEXABLE_PATHS.map((path) => ({ url: new URL(path, indexableSiteOrigin).href }));
}
