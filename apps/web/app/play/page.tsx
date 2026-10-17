"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { CharacterDTO } from "@phlife/shared";
import { GameShell } from "@/components/GameShell";
import { WorldLoading } from "@/components/WorldLoading";
import { ApiError, api, onServerWaking } from "@/lib/api";
import { GameProvider } from "@/lib/store";

export default function PlayPage() {
  const router = useRouter();
  const [character, setCharacter] = useState<CharacterDTO | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waking, setWaking] = useState(false);
  useEffect(() => onServerWaking(setWaking), []);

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

  if (error || !character) {
    return (
      <main className="game-root">
        <WorldLoading
          characterReady={false}
          title="Opening Port Harcourt"
          stage={null}
          progress={0.02}
          net="connecting"
          slow={false}
          failed={error}
          lighter={false}
          waking={waking}
          onRetry={() => location.reload()}
          onLighter={() => location.reload()}
          onBack={() => (location.href = "/")}
        />
      </main>
    );
  }
  return (
    <GameProvider initial={character}>
      <GameShell />
    </GameProvider>
  );
}
