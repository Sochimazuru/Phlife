# Polish pass screenshots (16 Oct 2026)

Real GPU (Windows Chrome, Intel HD Graphics 615, D3D11). `before/` is the state before the polish pass and `after/` is the result. Files named `h-*`, `air*`, `av-*`, `c-*`, `mapfit*` and `head2-*` come from the dev harness (`apps/web/game/three/harness.dev.ts`, fake network). Everything else is the live production build (`npm start`) at the viewport given in the file name. `-rm` means `prefers-reduced-motion: reduce`.

- Phone: `phone-home-*` (no balance), `phone-messages-*` (message sent)
- Cityboy: `cityboy-{title,play,paused,over}-*`
- Avatar: `av-idle`, and `av-run-<direction>-cam<0|90>` (before and after a 90° camera rotation)
- Airport, with the schedule pinned through `view.debugAirportS`: `air2-{parked,taxi,lineup,takeoff-roll,landing-touch,taxi-in,away-idle}`, `air3-{rotate,touchdown}`, `air4-climb`
- Flyover: `h-flyover-{w,e,mid2}`
- Map: `map-live-1440x900` (live map fits the whole city beside the panel), `mapfit-{desk,phone}`
- Coast: `c-map`, `c-coast-{n,e}`, `c-runway-end`
- Admin: `admin-desk-*`, `admin-tablet-overview`, `admin-denied` (an ordinary player)

The rest of the set (around 90 MB) is in the local scratch folder used during the pass and is not copied here.
