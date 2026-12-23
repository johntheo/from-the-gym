import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "From the Gym",
    short_name: "From the Gym",
    description: "Your gym keeps a diary about you.",
    start_url: "/",
    display: "standalone",
    background_color: "#F6F0E1",
    theme_color: "#243C30", // --locker-deep, the AppBar; same as the viewport themeColor (layout.tsx)
    icons: [
      { src: "/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
