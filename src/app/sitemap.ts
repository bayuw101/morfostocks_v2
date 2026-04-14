import type { MetadataRoute } from "next";
import { env } from "@/config/env";
import { indexableRoutes } from "@/config/routes";

export default function sitemap(): MetadataRoute.Sitemap {
  return indexableRoutes.map((route) => ({
    url: `${env.NEXT_PUBLIC_APP_URL}${route}`,
    changeFrequency: "weekly",
    priority: route === "/" ? 1 : 0.8,
  }));
}
