"use client";

import { Car, Gauge, Helicopter, MountainSnow, Plane, SkipForward } from "lucide-react";
import { AIRLINE, AIRPORTS } from "@phlife/shared";
import type { JourneyState } from "@/game/three/WorldView";

const PHASE: Record<string, string> = {
  boarding: "Boarding",
  taxi: "Taxiing to the runway",
  takeoff: "Take-off roll",
  climb: "Climbing",
  cruise: "Cruising",
  descent: "Descending",
  approach: "On approach",
  touchdown: "Touchdown",
  rollout: "Slowing down",
  taxiIn: "Taxiing to the gate",
  landing: "Landing",
  riding: "On the way",
};
const MODE: Record<string, string> = { keke: "Keke", okada: "Okada", bus: "Bus", taxi: "Taxi", premium: "Premium car", transfer: "Airport transfer", chopper: "VIP helicopter" };
const city = (code: string) => AIRPORTS.find((a) => a.code === code)?.city ?? code;

/**
 * Trip progress with a Skip button. Flights show a restrained PH Live Air strip: flight number, route,
 * phase and illustrative instruments (game values, not real aviation data).
 */
export function JourneyOverlay({ state, onSkip }: { state: JourneyState; onSkip: () => void }) {
  const j = state.journey;
  const flight = j.kind === "flight" || j.kind === "jet";
  const Icon = j.kind === "chopper" ? Helicopter : Car;
  const left = Math.max(0, Math.round(((1 - state.fraction) * j.durationMs) / 1000));
  const mm = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  if (flight) {
    const ins = state.instruments;
    return (
      <div className="flight-strip" role="status" aria-live="polite" data-where={state.where ?? "city"}>
        <span className="fs-brand">
          <Plane size={16} aria-hidden="true" />
          <b>{j.kind === "jet" ? "Private jet" : AIRLINE.name}</b>
          {j.flightNo && <span className="fs-no num">{j.flightNo}</span>}
        </span>
        <span className="fs-route">
          <b>{j.from}</b>
          <span className="fs-track" aria-hidden="true">
            <span style={{ transform: `scaleX(${state.fraction})` }} />
          </span>
          <b>{j.to}</b>
          <span className="sr-only">
            {city(j.from)} to {city(j.to)}
          </span>
        </span>
        <span className="fs-phase">{PHASE[state.phase] ?? state.phase}</span>
        {ins && (
          <span className="fs-ins num" aria-label={`Altitude ${ins.altitudeFt} feet, speed ${ins.speedKt} knots (illustrative)`}>
            <span>
              <MountainSnow size={13} aria-hidden="true" /> {ins.altitudeFt.toLocaleString("en-NG")} ft
            </span>
            <span>
              <Gauge size={13} aria-hidden="true" /> {ins.speedKt} kt
            </span>
          </span>
        )}
        <span className="fs-left num">{mm}</span>
        <button className="btn small secondary" onClick={onSkip} aria-label="Skip to arrival">
          <SkipForward size={15} /> Skip
        </button>
      </div>
    );
  }
  return (
    <div className="journey-card glass" role="status" aria-live="polite">
      <span className="tile">
        <Icon size={20} aria-hidden="true" />
      </span>
      <div className="txt">
        <b>{`${MODE[j.mode] ?? j.mode} to ${j.to}`}</b>
        <small>
          {PHASE[state.phase] ?? state.phase} · {mm}
        </small>
        <div className="progress" aria-label="Trip progress" aria-valuenow={Math.round(state.fraction * 100)} role="progressbar">
          <div style={{ width: `${state.fraction * 100}%` }} />
        </div>
      </div>
      <button className="btn small secondary" onClick={onSkip} aria-label="Skip to arrival">
        <SkipForward size={15} /> Skip
      </button>
    </div>
  );
}
