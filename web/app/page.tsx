"use client";

import { useCallback, useEffect, useState } from "react";
import { Chat } from "@/components/Chat";
import { Documents } from "@/components/Documents";
import { getConfig, type Config } from "@/lib/api";

export default function Home() {
  const [readyCount, setReadyCount] = useState<number | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [drawer, setDrawer] = useState(false);
  const closeDrawer = useCallback(() => setDrawer(false), []);

  useEffect(() => {
    getConfig()
      .then(setConfig)
      .catch(() => setConfig({ demo: false, uploads: "open" }));
  }, []);

  // Escape closes the mobile drawer.
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);

  return (
    <div className="flex h-full">
      {/* Mobile: the library slides in over the chat. Desktop: it is a fixed column. */}
      <div
        onClick={closeDrawer}
        aria-hidden="true"
        className={`fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-[2px] transition-opacity md:hidden ${
          drawer ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[19rem] max-w-[85vw] transition-[transform,visibility] duration-200 md:visible md:static md:z-auto md:translate-x-0 ${
          drawer ? "visible translate-x-0 shadow-2xl" : "invisible -translate-x-full"
        }`}
      >
        <Documents config={config} onReadyCount={setReadyCount} onClose={closeDrawer} />
      </aside>
      <main className="flex min-w-0 flex-1 flex-col">
        <Chat readyCount={readyCount} onOpenLibrary={() => setDrawer(true)} />
      </main>
    </div>
  );
}
