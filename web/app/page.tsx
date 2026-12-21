"use client";

import { useState } from "react";
import { Chat } from "@/components/Chat";
import { Documents } from "@/components/Documents";

export default function Home() {
  const [readyCount, setReadyCount] = useState(0);
  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">DocDesk</h1>
        <p className="text-sm text-stone-500">Upload documents, ask questions, get answers with citations.</p>
      </header>
      <div className="grid gap-6 md:grid-cols-[18rem_1fr]">
        <Documents onReadyCount={setReadyCount} />
        <Chat readyCount={readyCount} />
      </div>
    </main>
  );
}
