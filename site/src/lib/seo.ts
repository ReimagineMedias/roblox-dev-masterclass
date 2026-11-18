import type { Metadata } from "next";
import { SITE_NAME, SITE_ORIGIN } from "./content/paths";

export function absolute(pathname: string): string {
  return new URL(pathname, SITE_ORIGIN).toString();
}

interface PageMeta {
  title: string;
  description: string;
  /** The page's own path, with a trailing slash. */
  path: string;
  /** Canonical path when it differs from `path` (manual pages point at /learn). */
  canonical?: string;
  /** Path of a 1200x630 image under public/. */
  image?: string;
  type?: "website" | "article";
}

export function pageMetadata({ title, description, path, canonical, image = "/og/default.png", type = "website" }: PageMeta): Metadata {
  return {
    title,
    description,
    alternates: { canonical: canonical ?? path },
    openGraph: {
      title,
      description,
      url: path,
      siteName: SITE_NAME,
      type,
      locale: "en_CA",
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
