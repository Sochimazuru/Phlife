"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { CharacterDTO } from "@phlife/shared";
import { GameShell } from "@/components/GameShell";
import { ApiError, api } from "@/lib/api";
import { GameProvider } from "@/lib/store";

export default function PlayPage() {
  const router = useRouter();
  const [character, setCharacter] = useState<CharacterDTO | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .character()
      .then((r) => setCharacter(r.character))
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) router.replace("/");
        else if (err instanceof ApiError && err.code === "no_character") router.replace("/create");
        else setError(err instanceof ApiError ? err.message : "Couldn't load your character.");
      });
  }, [router]);

  if (error) {
    return (
      <main className="loading-screen" role="alert">
        <div>
          <p style={{ fontSize: 18, fontWeight: 700 }}>{error}</p>
          <button className="btn" onClick={() => location.reload()}>Try again</button>
        </div>
      </main>
    );
  }
  if (!character) {
    return (
      <main className="loading-screen" role="status" aria-live="polite">
        <div>
          <div className="spinner" />
          Loading New Creek Layout…
        </div>
      </main>
    );
  }
  return (
    <GameProvider initial={character}>
      <GameShell />
    </GameProvider>
  );
}
