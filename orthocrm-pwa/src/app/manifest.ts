import type { MetadataRoute } from "next";

// White-label per deployment via NEXT_PUBLIC_APP_* env vars (cloneable config).
export default function manifest(): MetadataRoute.Manifest {
  const name = process.env.NEXT_PUBLIC_APP_NAME || "OrthoCRM";
  const theme = process.env.NEXT_PUBLIC_THEME_COLOR || "#0f766e";
  return {
    id: "/",
    name,
    short_name: process.env.NEXT_PUBLIC_APP_SHORT_NAME || name,
    description: "Clinical photo capture, follow-ups and growth analytics for orthopaedic & regenerative medicine clinics.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["window-controls-overlay", "standalone"],
    orientation: "any",
    background_color: "#ffffff",
    theme_color: theme,
    categories: ["medical", "productivity", "business"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Capture photo", short_name: "Capture", url: "/capture", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Follow-up queue", short_name: "Follow-ups", url: "/followups", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
