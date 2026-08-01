import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Recipe book",
    short_name: "Recipes",
    description: "Our household recipes, meal plans, and grocery lists.",
    start_url: "/",
    display: "standalone",
    background_color: "#FDF6E7",
    theme_color: "#FDF6E7",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
