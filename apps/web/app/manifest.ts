import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PHLife",
    short_name: "PHLife",
    description: "A multiplayer life simulation inspired by Port Harcourt.",
    start_url: "/play",
    display: "standalone",
    orientation: "any",
    background_color: "#0b2a33",
    theme_color: "#0f766e",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
