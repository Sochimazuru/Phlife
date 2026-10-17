// Destinations the map, transport and phone apps share: every venue plus your home.
import { PROPERTIES, VENUES, type Venue, type VenueDef } from "@phlife/shared";

export interface Place {
  id: string;
  name: string;
  short: string;
  district: string;
  category: VenueDef["category"] | "home";
  /** Door in metres (cell coordinates). */
  door: { x: number; z: number };
  venue?: Venue;
  enterable: boolean;
  description: string;
}

export const CATEGORY_LABEL: Record<string, string> = {
  home: "Home",
  work: "Work",
  food: "Food & market",
  shopping: "Shopping",
  leisure: "Leisure",
  nightlife: "Nightlife",
  faith: "Faith",
  education: "Education",
  health: "Health",
  safety: "Safety & civic",
  civic: "Civic",
  media: "Media",
  transport: "Transport",
  housing: "Housing",
  property: "Property",
};

export function allPlaces(residence: string | null): Place[] {
  const venues: Place[] = VENUES.filter((v) => v.id !== "home").map((v) => ({
    id: v.id,
    name: v.name,
    short: v.short,
    district: v.district,
    category: v.category,
    door: { x: v.door.x, z: v.door.y },
    venue: v,
    enterable: !!v.interior,
    description: v.description,
  }));
  const prop = residence ? PROPERTIES.find((p) => p.id === residence) : undefined;
  const homeVenue = VENUES.find((v) => v.id === "home")!;
  const home: Place = prop
    ? { id: "home", name: `Home — ${prop.name}`, short: "Home", district: prop.district, category: "home", door: prop.door, enterable: true, description: "Rest, furnish, stream and change clothes." }
    : { id: "home", name: `Home — ${homeVenue.name}`, short: "Home", district: homeVenue.district, category: "home", door: { x: homeVenue.door.x, z: homeVenue.door.y }, venue: homeVenue, enterable: true, description: "Your rented room: rest, pay rent, furnish." };
  return [home, ...venues];
}
