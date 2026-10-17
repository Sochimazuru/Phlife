# Audio

PHLife has soft background music, short interface and gameplay sounds, and a few ambience loops. It's all native Web Audio (no audio library), handled by one manager: `apps/web/lib/audio.ts`.

## Files

```
apps/web/public/audio/
  music/phlife-background.mp3          the soundtrack (supplied by the owner; 115 s, 3.6 MB, streamed)
  sfx/ui/            select, open, close, phone-open, phone-close, app-open, map-open, step, door
  sfx/gameplay/      purchase, coins, error, success, reward, achievement, place, arrive, step-1, step-2
  sfx/notifications/ message, notify
  ambient/           engine-keke, engine-car, cabin, terminal, club, gym   (seamless loops)
```

Every effect and loop is **original and synthesised** by `scripts/audio/generate-sfx.mjs`: sine and triangle partials, envelopes and filtered noise, with no samples and nothing third-party. Run `node scripts/audio/generate-sfx.mjs` to regenerate them. The output is deterministic, so files only change when the script changes. Effects total about 0.7 MB and ambience about 1.8 MB, all loaded on demand.

## Behaviour

- **Silent until you act.** No audio context exists until the first tap, click or key press on the game page. A first visit never makes a sound, and the landing and sign-up pages have no music.
- **Music.**
  - Default level is 15% of the track's own level, fading in over 2 s and out over 0.6 s.
  - It streams through a single player routed into a gain node, so volume and fades work on iOS too.
  - Panels, the phone, the map, interiors and journeys never restart or duplicate it. The manager is a module-level singleton, and GameShell only calls `enterGame()` and `leaveGame()`.
- **Seamless loop.** The track's music runs from 0.32 s to about 113.4 s and then rings out. Two decks of the same file crossfade at that point (0.12 s in, 0.5 s out) instead of using the native `loop`, which left a gap of about one second.
- **Hidden tab.** Music fades and pauses, ambience fades out and the audio context is suspended. Everything resumes, faded in, when the tab returns.
- **Effects.**
  - Decoded on first use and cached.
  - Each cue has a minimum gap (for example footsteps at 220 ms and chat messages at 2.5 s), and at most 6 sounds play at once.
  - "Specific" cues (purchase, reward, error, place…) suppress the generic toast chime that follows them, so nothing doubles up.
- **Footsteps** come from distance walked: one per 1.6 m, never per frame. That's about 3 per second at a jog, and none while travelling or in map view.
- **Ambience.**
  - At most one loop plays at a time: keke or okada → putter, taxi or bus → car hum, flight, jet or helicopter → cabin, airport terminal → room tone, club, lounge or arena → muffled beat (music ducks to 35%), gym → room with distant plates.
  - It follows the effects switch and volume.
- **Failures** (missing file, decode error, blocked autoplay) are swallowed. The game never depends on audio.

## Where sounds come from (integration points)

| Event | Cue | Where |
|---|---|---|
| Phone opens / closes | phoneOpen / phoneClose | GameShell panel effect |
| Map opens / closes | mapOpen / close | GameShell panel effect |
| Any other panel opens / closes (Goals, Chat, Bag, Wallet, profile…) | open / close | GameShell panel effect |
| Phone app opens / back to home | appOpen / select | `openApp`, `onHome` |
| Destination chosen on the map | select | MapApp `select` |
| Life-path answer / onboarding completed | select / step | Onboarding |
| Enter or leave a place | door | realtime `space` message |
| Money spent / earned (server-confirmed balance change) | purchase / coins | store `setCharacter` |
| Goal or daily reward claimed | reward (replaces coins) | MissionsPanel via `audio.expect` |
| A goal becomes claimable | step | GameShell `claimable` effect |
| New ambition milestone | achievement | MissionsPanel |
| Furniture placed | place | GameShell `placeFurniture` |
| Journey ends | arrive | realtime `journey_end` |
| Chat message from someone else | message | realtime `chat` |
| Success / info / error toast | success / notify / error | store `toast` (generic, auto-suppressed) |
| Walking | footstep | WorldView `onFootstep` |

## Controls

- **Speaker button, top left** (under the status HUD): music on or off only. Sound effects are untouched. It has accessible labels ("Mute background music" / "Enable background music"), `aria-pressed`, a focus ring, press feedback and an icon swap.
- **Phone → Settings → Sound:** switches for background music and sound effects, volume sliders for each, and "Restore default sound".
- Preferences are saved per device in `localStorage` as `phlife.audio`. If storage is blocked they last for that visit only.

## Verified (Windows Chrome, Intel HD 615, `--autoplay-policy=user-gesture-required`)

Checked at 1440×900 and 390×844 (emulated touch) on the production build:
- Silent before the first gesture, with no audio context.
- After the first gesture the music plays at gain 0.15, with output measured by an analyser.
- Phone, map, chat, goals and bag: still one soundtrack, track time keeps advancing, 0 restarts.
- Footsteps: 8–10 in 3 s of walking.
- Mute: output drops to 0 and the music pauses, while effects stay on. Unmute resumes from the same position.
- Hidden tab: music pauses and the context is suspended. Visible again: both resume.
- Music volume 15% → 40% raises the measured output level (0.030 → 0.080–0.087).
- Effects switch and restore-defaults work. Music switched off stays off after a reload.
- The loop crosses 113.4 s → 0.44 s without a silent gap.
- With the music file blocked, the game carries on with no errors (`musicUnavailable: true`).

## Limitations

- The effects are synthesised. They're tasteful and quiet, but not foley-quality. Footsteps are the same on every surface, and there's no restaurant chatter, market crowd, rain or aircraft flyover in the open world. The cue names and ambience slots are ready for licensed recordings: drop a file in and update the table in `audio.ts`.
- Real phones haven't been tested (only touch emulation). iOS needs the first tap before any sound, which is expected.
- **Soundtrack licence.** The file was supplied by the project owner. Its name (`maksymmalko-game-game-music-581017.mp3`) matches Pixabay's naming for track 581017 by "maksymmalko". The owner should keep a record of the source page and its licence (Pixabay's Content License allows use in games). This repository doesn't hold that proof.
