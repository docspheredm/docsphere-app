"use client";
import { useEffect, useState } from "react";

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** Registers the service worker and offers an Install button (Edge/Chrome desktop + Android). */
export function SwRegister() {
  const [installEvt, setInstallEvt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", () => setInstallEvt(null));
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!installEvt) return null;
  return (
    <button
      onClick={async () => {
        await installEvt.prompt();
        setInstallEvt(null);
      }}
      className="fixed bottom-20 right-4 z-50 rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-medium text-white shadow-lg md:bottom-4"
    >
      Install app
    </button>
  );
}
