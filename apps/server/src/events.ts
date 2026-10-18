import { EventEmitter } from "node:events";
import type { Appearance } from "@phlife/shared";

/** In-process bus from the HTTP layer to realtime rooms. */
export interface BusEvents {
  look: [{ userId: string; name: string; appearance: Appearance; outfit: string }];
  block: [{ userId: string; blockedId: string; on: boolean }];
  chatted: [{ userId: string }];
  dm: [{ to: string; from: string; fromName: string; text: string; at: string; id: string }];
  visitors: [{ ownerId: string }];
  /** New notifications may exist for this user (sent after the request that created them finished). */
  notices: [{ userId: string }];
}

export class Bus extends EventEmitter<BusEvents> {}
