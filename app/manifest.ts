import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Recipe Book",
    short_name: "Recipe Book",
    description: "Our household recipes, meal plans, and grocery lists.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#FDF6E7",
    theme_color: "#FDF6E7",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
