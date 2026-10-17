# Visual Reference Audit — Lagos Life (public, logged-out view)

Studied on 15 October 2026 at https://lagoslife.app/ by ordinary public browsing only: the logged-out homepage
at 1440×900, 1366×768 and 390×844, plus mouse-wheel zoom and drag on the public map. No login, no private
API calls, no asset downloads. Screenshots were used for observation only and are **not** stored in this
repository (they show another product's artwork and paid adverts). Where something is inferred rather than
seen, it says so.

Technical evidence, from the earlier public bundle study (see `REFERENCE_PRODUCT_STUDY.md`): the site is a
Next.js app whose homepage scripts include Three.js and render into one full-screen WebGL2 canvas (confirmed:
a single `canvas` with a `webgl2` context at the viewport size). Nothing else about its engine is claimed here.

## 1. Camera, projection and scale

| Aspect | Observation |
|---|---|
| Projection | Perspective (parallel lines converge slightly toward the top of the screen). |
| Angle | High oblique view, roughly 45–55° down, looking "north" with no yaw: map axes run parallel to the screen. |
| Default distance | Far: most of the island/mainland map fits on a desktop screen. Individual people are not readable at this distance. |
| Zoom | Mouse wheel zooms out a long way (the whole map with surrounding plots); zooming in is limited — the default is already close to the nearest zoom. |
| Pan | Drag pans the map. |
| Scale | Buildings are small, low-poly blocks a few storeys high on large concrete pads; roads are thin grey strips; billboards are very large relative to buildings. |

## 2. Buildings and land use

* Venues are **isolated clusters** (one to four buildings) on light concrete plots, separated by large areas of
  flat pale-green ground. Density is low.
* Building silhouettes come from a stylised low-poly kit: flat roofs with rooftop details, simple window
  bands, a few pitched roofs, glass towers for offices. Several categories are recognisable (hospital with a
  red cross, a school (graduation-cap badge), a church, a sports pitch, market stalls, a gold-domed building).
* Facades are mostly white/grey with coloured accents; little texture or ground-level detail.
* Homes are a separate grid of hundreds of identical small houses ("homes" plots).

## 3. Roads, water and ground

* Roads: flat grey strips with no visible kerbs, markings, junction treatment or sidewalks.
* Water: a flat blue lagoon dividing "mainland" and "island" plates; land plates have a slight thickness edge.
  Bridges are thin flat strips.
* Ground: uniform light green with no variation; district names are painted on the ground in large spaced
  capitals ("MAINLAND", "ISLAND", "LAGOS LAGOON", "LEKKI ESTATE").

## 4. Light, colour and depth

* Bright, even lighting with soft or very faint shadows; pastel, slightly desaturated palette.
* Depth comes mainly from perspective and building height rather than from shadows, fog or occlusion.

## 5. Landmarks, places and advertising

* Every place has a **floating round white badge with an emoji icon** above it — the main way to identify venues.
* Many **large billboards** with real adverts (paid "YOUR AD HERE ₦250k / 7 days" slots). Ads dominate several
  views; a large paid-plot grid on the right edge is covered in user adverts.
* A few banner labels ("Refinery · Coming soon") mark future areas.

## 6. Interface (logged-out)

| Element | Observation |
|---|---|
| Top bar | Floating white pill, centred: crown logo + name, green "online" count, visit counter, Sign up (green) and Log in buttons. |
| Status chips | Row of white pills below: governor, sea plots, homes count; a green banner pill with the current governor's message. |
| Bottom card | Large white rounded card: avatar row + "playing right now", big green "Sign up free" and "Log in" buttons, social links. |
| Cookie notice | White rounded card bottom-left with two buttons. |
| Style | One green accent, white surfaces, rounded pills/cards, soft shadows, a geometric sans-serif. |
| Mobile | Same elements stacked; the bottom card and cookie notice cover about half of the 390×844 screen. |

What happens after selecting a destination or interacting while logged in could not be observed publicly
(see `RESEARCH_GAPS.md`).

## 7. What PHLife takes from this — and what it does differently

| Learn from | PHLife's own approach |
|---|---|
| Elevated oblique perspective camera that shows depth and lots of city | Perspective camera at 44–62° pitch with a **rotated (−28°) yaw** so two facades of every building show; closer default zoom so people and shopfronts read; zoom from street level to district overview. |
| Clear place markers | One consistent icon set (lucide), coloured per venue, compact icon-only pins when zoomed out and labelled pills when close. No emoji badges. |
| Floating rounded UI with one accent | Warm-neutral surfaces with ink text and a restrained emerald accent; HUD split into identity/finances (left), status (right), dock (bottom), camera controls (right edge). |
| Ground-painted district names | Kept as a light touch (small, translucent). |
| — (low density, flat ground, plain roads) | Dense, walkable streets: kerbs with painted black-and-white faces, sidewalks, open drains with slabs, lane markings, zebra crossings, a planted median, walled compounds with gates, overhead water tanks, power lines, kiosks, stalls, kekes, pedestrians, varied laterite/grass ground with worn verges, water shallows and a quay. |
| — (bright, shadow-light look) | Directional late-afternoon sun with shadows, hemisphere sky light, baked contact shading, scale-aware fog, a day/night cycle with lit windows and lamp pools. |
| Paid billboards | Billboards show **original, fictional, in-world** adverts only; no paid placement in v1. |
