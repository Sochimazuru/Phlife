// DEPRECATED (kept temporarily): the original 2D Phaser renderer, used only with ?renderer=2d or when
// WebGL is unavailable. Scheduled for removal once the 3D renderer has a no-WebGL fallback story.
import * as Phaser from "phaser";
import {
  GRID,
  MAP_H,
  MAP_W,
  MOVE_SPEED,
  SPAWN,
  T,
  TILE,
  VENUES,
  WORLD_H,
  WORLD_W,
  daylight,
  doorPx,
  isWalkableTile,
  tileAt,
  venueNear,
  type PlayerView,
  type ServerMessage,
  type Venue,
  type VenueKind,
} from "@phlife/shared";
import { AVATAR_H, avatarTexture } from "./avatarTexture";
import { advance, findPath, pathToPoints, type Point } from "../movement";
import type { RealtimeClient } from "../net";

export interface SceneBridge {
  net: RealtimeClient;
  meId: string;
  onNear(v: Venue | null): void;
  onPlayerTap(id: string): void;
  onPlayers(players: { id: string; name: string }[]): void;
  serverOffsetMs(): number;
  onReady(): void;
}

interface Actor {
  id: string;
  name: string;
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  bubble?: Phaser.GameObjects.Container;
  bubbleTimer?: Phaser.Time.TimerEvent;
  tx: number;
  ty: number;
}

const LOCAL_SPEED = MOVE_SPEED * 0.92; // stay safely under the server's limit

export class WorldScene extends Phaser.Scene {
  private bridge!: SceneBridge;
  private me: Actor | null = null;
  private others = new Map<string, Actor>();
  private keys!: Record<"up" | "down" | "left" | "right" | "w" | "a" | "s" | "d", Phaser.Input.Keyboard.Key>;
  private path: Point[] = [];
  private near: Venue | null = null;
  private controlsEnabled = true;
  private night!: Phaser.GameObjects.Rectangle;
  private waves!: Phaser.GameObjects.TileSprite;
  private unsub: (() => void) | null = null;
  private pathMarker!: Phaser.GameObjects.Arc;
  /** Why the last walk ended — shown in the ?debug=1 overlay. */
  lastStop = "none";
  /** Real wall-clock time of the previous frame. Phaser's own delta is clamped (≤ 1000/minFps) and
   *  smoothed, which would make walking slow on low-FPS devices. */
  private lastFrameAt = 0;
  /** Set when a tap landed on another player, so the same tap doesn't also start a walk. */
  private tapConsumedAt = -1;
  corrections = 0;

  debugInfo(): string {
    const me = this.me?.container;
    return `fps ${Math.round(this.game.loop.actualFps)} pos ${me ? `${Math.round(me.x)},${Math.round(me.y)}` : "-"} path ${this.path.length} controls ${this.controlsEnabled} stop ${this.lastStop} corr ${this.corrections}`;
  }

  private stopPath(reason: string) {
    if (this.path.length) this.lastStop = reason;
    this.path = [];
  }

  constructor() {
    super("world");
  }

  init(data: { bridge: SceneBridge }) {
    this.bridge = data.bridge;
  }

  create() {
    this.makeTextures();
    this.buildMap();
    this.cameras.main.setBounds(0, 0, WORLD_W, WORLD_H);
    this.cameras.main.setBackgroundColor("#1f6f8b");
    this.applyZoom();
    this.scale.on("resize", () => this.applyZoom());

    const kb = this.input.keyboard!;
    kb.disableGlobalCapture();
    this.keys = kb.addKeys({
      up: Phaser.Input.Keyboard.KeyCodes.UP,
      down: Phaser.Input.Keyboard.KeyCodes.DOWN,
      left: Phaser.Input.Keyboard.KeyCodes.LEFT,
      right: Phaser.Input.Keyboard.KeyCodes.RIGHT,
      w: Phaser.Input.Keyboard.KeyCodes.W,
      a: Phaser.Input.Keyboard.KeyCodes.A,
      s: Phaser.Input.Keyboard.KeyCodes.S,
      d: Phaser.Input.Keyboard.KeyCodes.D,
    }, false) as typeof this.keys;

    this.input.on("pointerup", (p: Phaser.Input.Pointer) => {
      if (!this.controlsEnabled || !this.me) return;
      if (p.getDistance() > 12) return; // a drag, not a tap
      if (this.tapConsumedAt === this.game.loop.frame) return;
      this.walkToPoint(p.worldX, p.worldY);
    });

    this.pathMarker = this.add.circle(0, 0, 6, 0xffffff, 0.5).setStrokeStyle(2, 0x0f766e).setVisible(false).setDepth(5);
    // World-space overlay covering the whole map: unaffected by camera zoom, and the camera never leaves the map.
    this.night = this.add.rectangle(0, 0, WORLD_W, WORLD_H, 0x0b1d3a, 0).setOrigin(0).setDepth(10_000);
    this.updateNight();
    this.time.addEvent({ delay: 10_000, loop: true, callback: () => this.updateNight() });

    this.unsub = this.bridge.net.on((m) => this.onNet(m));
    this.events.once("shutdown", () => this.unsub?.());
    this.bridge.onReady();
  }

  // ---------- Public API used by React ----------

  setControlsEnabled(on: boolean) {
    this.controlsEnabled = on;
    if (!on) this.stopPath("panel-opened");
  }

  walkToVenue(id: VenueKind) {
    const v = VENUES.find((x) => x.id === id);
    if (!v) return;
    const d = doorPx(v);
    this.walkToPoint(d.x, d.y);
  }

  // ---------- Setup ----------

  private applyZoom() {
    const { width, height } = this.scale.gameSize;
    const zoom = Phaser.Math.Clamp(Math.min(width / 720, height / 520), 0.75, 1.6);
    this.cameras.main.setZoom(zoom);
  }

  private makeTextures() {
    if (this.textures.exists("tiles")) return;
    const canvas = this.textures.createCanvas("tiles", TILE * 10, TILE)!;
    const ctx = canvas.getContext();
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const specks = (x0: number, color: string, n: number, size = 2) => {
      ctx.fillStyle = color;
      for (let i = 0; i < n; i++) ctx.fillRect(x0 + Math.floor(rnd() * (TILE - size)), Math.floor(rnd() * (TILE - size)), size, size);
    };
    const tile = (i: number, base: string) => {
      ctx.fillStyle = base;
      ctx.fillRect(i * TILE, 0, TILE, TILE);
      return i * TILE;
    };
    let x = tile(T.Grass, "#4f9a3c");
    specks(x, "#5fae49", 10);
    specks(x, "#43852f", 6);
    x = tile(T.Road, "#5b6169");
    specks(x, "#666d76", 12, 1);
    x = tile(T.Water, "#1f6f8b");
    x = tile(T.Building, "#3f3f46");
    x = tile(T.Plank, "#8b5a2b");
    ctx.fillStyle = "#6b4320";
    for (let y = 7; y < TILE; y += 8) ctx.fillRect(x, y, TILE, 2);
    x = tile(T.Sand, "#d9c08c");
    specks(x, "#c9ad74", 10, 1);
    x = tile(T.Tree, "#4f9a3c");
    specks(x, "#43852f", 6);
    x = tile(T.Sidewalk, "#b9b3a7");
    specks(x, "#a49d90", 8, 1);
    x = tile(T.Paved, "#cfc8bb");
    specks(x, "#bdb5a6", 8, 1);
    x = tile(T.Blocked, "#7c7468");
    canvas.refresh();

    const waves = this.textures.createCanvas("waves", 64, 32)!;
    const wctx = waves.getContext();
    wctx.strokeStyle = "rgba(255,255,255,0.18)";
    wctx.lineWidth = 2;
    wctx.beginPath();
    wctx.moveTo(4, 10);
    wctx.quadraticCurveTo(12, 5, 20, 10);
    wctx.moveTo(36, 24);
    wctx.quadraticCurveTo(44, 19, 52, 24);
    wctx.stroke();
    waves.refresh();

    const palm = this.make.graphics({ x: 0, y: 0 }, false);
    palm.fillStyle(0x7c4a1e);
    palm.fillRect(14, 16, 5, 32);
    palm.fillStyle(0x2f7d32);
    palm.fillEllipse(8, 14, 18, 7);
    palm.fillEllipse(25, 14, 18, 7);
    palm.fillEllipse(16, 8, 9, 16);
    palm.fillStyle(0x3d9b40);
    palm.fillEllipse(10, 19, 14, 5);
    palm.fillEllipse(23, 19, 14, 5);
    palm.generateTexture("palm", 34, 48);
    palm.destroy();
  }

  private buildMap() {
    const data: number[][] = [];
    for (let y = 0; y < MAP_H; y++) data.push(Array.from(GRID.subarray(y * MAP_W, (y + 1) * MAP_W)));
    const map = this.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
    const tileset = map.addTilesetImage("tiles", "tiles", TILE, TILE, 0, 0)!;
    map.createLayer(0, tileset, 0, 0)!.setDepth(0);

    this.waves = this.add.tileSprite(0, 150 * TILE, WORLD_W, WORLD_H - 150 * TILE, "waves").setOrigin(0).setDepth(1);

    for (let ty = 0; ty < MAP_H; ty++)
      for (let tx = 0; tx < MAP_W; tx++)
        if (tileAt(tx, ty) === T.Tree) this.add.image((tx + 0.5) * TILE, (ty + 1) * TILE, "palm").setOrigin(0.5, 1).setDepth((ty + 1) * TILE);

    for (const v of VENUES) this.drawVenue(v);

    this.add.text(112 * TILE, 160 * TILE, "Jetty", { fontSize: "12px", color: "#ffffff", backgroundColor: "#0f766ecc", padding: { x: 5, y: 2 } }).setOrigin(0.5).setDepth(2);
  }

  private drawVenue(v: Venue) {
    const x = v.rect.x * TILE;
    const y = v.rect.z * TILE;
    const w = v.rect.w * TILE;
    const h = v.rect.d * TILE;
    const color = Phaser.Display.Color.HexStringToColor(v.color).color;
    const g = this.add.graphics().setDepth(y + h);
    g.fillStyle(0x000000, 0.25);
    g.fillRect(x + 6, y + 8, w, h);
    g.fillStyle(color);
    g.fillRect(x, y, w, h);
    g.fillStyle(0x000000, 0.18);
    g.fillRect(x, y, w, 14);
    g.fillStyle(0xffffff, 0.18);
    for (let wx = x + 14; wx < x + w - 20; wx += 28) g.fillRect(wx, y + 26, 14, 12);
    // door
    const doorSide = v.door.y < v.rect.z ? "top" : "bottom";
    const dx = (v.door.x + 0.5) * TILE;
    g.fillStyle(0x1f2937);
    if (doorSide === "bottom") g.fillRect(dx - 10, y + h - 20, 20, 20);
    else g.fillRect(dx - 10, y, 20, 14);
    const labelY = doorSide === "bottom" ? y - 8 : y + h + 12;
    this.add
      .text(x + w / 2, labelY, `${v.emoji} ${v.short}`, {
        fontFamily: "system-ui, sans-serif",
        fontSize: "13px",
        fontStyle: "bold",
        color: "#ffffff",
        backgroundColor: "#111827cc",
        padding: { x: 6, y: 3 },
      })
      .setOrigin(0.5)
      .setDepth(9_000);
    // tapping a building walks you to its door
    const zone = this.add.zone(x + w / 2, y + h / 2, w, h).setInteractive({ useHandCursor: true });
    zone.on("pointerup", (p: Phaser.Input.Pointer) => {
      if (p.getDistance() <= 12 && this.controlsEnabled) this.walkToVenue(v.id);
    });
  }

  // ---------- Actors ----------

  private makeActor(p: PlayerView, isMe: boolean): Actor {
    const key = avatarTexture(this, p.appearance, p.outfit);
    const shadow = this.add.ellipse(0, 0, 22, 8, 0x000000, 0.25);
    const sprite = this.add.image(0, 0, key).setOrigin(0.5, 1);
    const label = this.add
      .text(0, -AVATAR_H - 4, p.name, {
        fontFamily: "system-ui, sans-serif",
        fontSize: "11px",
        color: isMe ? "#fde68a" : "#ffffff",
        backgroundColor: "#00000080",
        padding: { x: 3, y: 1 },
      })
      .setOrigin(0.5, 1);
    const container = this.add.container(p.x, p.y, [shadow, sprite, label]).setDepth(p.y);
    if (!isMe) {
      sprite.setInteractive({ useHandCursor: true });
      sprite.on("pointerup", (ptr: Phaser.Input.Pointer) => {
        if (ptr.getDistance() > 12 || !this.controlsEnabled) return;
        this.tapConsumedAt = this.game.loop.frame;
        this.bridge.onPlayerTap(p.id);
      });
    }
    return { id: p.id, name: p.name, container, sprite, label, tx: p.x, ty: p.y };
  }

  private removeActor(a: Actor) {
    a.bubbleTimer?.remove();
    a.container.destroy();
  }

  private emitPlayers() {
    const list = [...this.others.values()].map((a) => ({ id: a.id, name: a.name }));
    this.bridge.onPlayers(list);
  }

  private showBubble(a: Actor, text: string) {
    a.bubble?.destroy();
    a.bubbleTimer?.remove();
    const t = this.add.text(0, 0, text, {
      fontFamily: "system-ui, sans-serif",
      fontSize: "12px",
      color: "#111827",
      wordWrap: { width: 160 },
      align: "center",
    }).setOrigin(0.5, 1);
    const bg = this.add.rectangle(0, 2, t.width + 12, t.height + 8, 0xffffff, 0.95).setOrigin(0.5, 1).setStrokeStyle(1, 0x111827, 0.3);
    t.setY(-2);
    a.bubble = this.add.container(0, -AVATAR_H - 22, [bg, t]);
    a.container.add(a.bubble);
    a.bubbleTimer = this.time.delayedCall(5000, () => {
      a.bubble?.destroy();
      a.bubble = undefined;
    });
  }

  private onNet(m: ServerMessage) {
    switch (m.t) {
      case "welcome": {
        for (const a of this.others.values()) this.removeActor(a);
        this.others.clear();
        if (this.me) this.removeActor(this.me);
        this.me = null;
        for (const p of m.players) {
          if (p.id === m.you) {
            this.me = this.makeActor(p, true);
            this.cameras.main.startFollow(this.me.container, true, 0.12, 0.12);
          } else this.others.set(p.id, this.makeActor(p, false));
        }
        this.emitPlayers();
        break;
      }
      case "join":
        if (m.player.id !== this.bridge.net.you && !this.others.has(m.player.id)) {
          this.others.set(m.player.id, this.makeActor(m.player, false));
          this.emitPlayers();
        }
        break;
      case "leave": {
        const a = this.others.get(m.id);
        if (a) {
          this.removeActor(a);
          this.others.delete(m.id);
          this.emitPlayers();
        }
        break;
      }
      case "snap":
        for (const [id, x, y] of m.p) {
          const a = this.others.get(id);
          if (a) {
            a.tx = x;
            a.ty = y;
          }
        }
        break;
      case "correct":
        if (this.me) {
          this.me.container.setPosition(m.x, m.y);
          this.corrections += 1;
          this.stopPath("server-correct");
        }
        break;
      case "look": {
        const a = m.id === this.bridge.net.you ? this.me : this.others.get(m.id);
        if (a) {
          a.sprite.setTexture(avatarTexture(this, m.appearance, m.outfit));
          a.label.setText(m.name);
          a.name = m.name;
        }
        break;
      }
      case "chat": {
        const a = m.id === this.bridge.net.you ? this.me : this.others.get(m.id);
        if (a) this.showBubble(a, m.text);
        break;
      }
      default:
        break;
    }
  }

  // ---------- Movement ----------

  private walkToPoint(wx: number, wy: number) {
    if (!this.me) return;
    let tx = Math.floor(wx / TILE);
    let ty = Math.floor(wy / TILE);
    // Tapping a building: go to its door.
    const v = VENUES.find((x) => tx >= x.rect.x && tx < x.rect.x + x.rect.w && ty >= x.rect.z && ty < x.rect.z + x.rect.d);
    if (v) [tx, ty] = [v.door.x, v.door.y];
    if (!isWalkableTile(tileAt(tx, ty))) return;
    const path = findPath(Math.floor(this.me.container.x / TILE), Math.floor(this.me.container.y / TILE), tx, ty);
    if (!path) return;
    this.path = pathToPoints(path);
    const last = this.path[this.path.length - 1];
    if (last) this.pathMarker.setPosition(last.x, last.y).setVisible(true);
  }

  private typing(): boolean {
    const el = document.activeElement;
    return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el as HTMLElement).isContentEditable);
  }

  override update(_time: number, delta: number) {
    this.waves.tilePositionX += delta * 0.008;

    for (const a of this.others.values()) {
      const k = 1 - Math.exp(-delta / 90);
      a.container.x += (a.tx - a.container.x) * k;
      a.container.y += (a.ty - a.container.y) * k;
      a.container.setDepth(a.container.y);
    }

    const me = this.me;
    if (!me) return;
    let dir: { x: number; y: number } | null = null;
    if (this.controlsEnabled && !this.typing()) {
      const k = this.keys;
      const x = (k.right.isDown || k.d.isDown ? 1 : 0) - (k.left.isDown || k.a.isDown ? 1 : 0);
      const y = (k.down.isDown || k.s.isDown ? 1 : 0) - (k.up.isDown || k.w.isDown ? 1 : 0);
      if (x || y) {
        dir = { x, y };
        if (this.path.length) this.lastStop = "keys";
        this.pathMarker.setVisible(false);
      }
    }
    const nowMs = performance.now();
    const realDelta = this.lastFrameAt ? nowMs - this.lastFrameAt : delta;
    this.lastFrameAt = nowMs;
    const walker = { x: me.container.x, y: me.container.y, path: this.path };
    const r = advance(walker, dir, realDelta, LOCAL_SPEED);
    this.path = walker.path;
    if (r.arrived) this.lastStop = "arrived";
    if (r.blocked) this.lastStop = "blocked";
    if (r.arrived || r.blocked) this.pathMarker.setVisible(false);
    if (r.moved) {
      me.container.setPosition(walker.x, walker.y);
      me.container.setDepth(walker.y);
      me.sprite.setY(Math.sin(this.time.now / 70) * 1.2);
      this.bridge.net.move(walker.x, walker.y);
    } else {
      me.sprite.setY(0);
    }

    const near = venueNear(me.container.x, me.container.y);
    if (near?.id !== this.near?.id) {
      this.near = near;
      this.bridge.onNear(near);
    }
  }

  private updateNight() {
    const d = daylight(Date.now() + this.bridge.serverOffsetMs());
    this.night.setFillStyle(0x0b1d3a, Phaser.Math.Clamp((1 - d) * 0.75, 0, 0.5));
  }
}

export { SPAWN };
