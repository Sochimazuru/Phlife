// Short, original NPC lines in natural Nigerian English with everyday Pidgin where it fits the setting.
// Kept respectful and situational (no caricature); faith places are welcoming and optional.
import type { VenueKind } from "@phlife/shared";

export const GREETING: Partial<Record<VenueKind, { who: string; line: string }>> = {
  gym: { who: "Coach Ebiere", line: "Wida! Oya, warm up first. We go small-small, no wahala." },
  salon: { who: "Auntie Boma", line: "Welcome! Every bani wey sit for this chair go comot fine. Cut, braids or twists?" },
  viewing: { who: "Gatekeeper", line: "You too dey cap cap! Ticket na ₦500. Deck down quick, match don start." },
  church: { who: "Usher", line: "You're welcome. Sit anywhere you like — everyone is welcome here." },
  mosque: { who: "Caretaker", line: "You're welcome. Please leave your shoes on the rack. Joining in is up to you." },
  hospital: { who: "Nurse Ibim", line: "Please have a seat. We'll check you shortly." },
  police: { who: "Desk Officer", line: "Good day. How can we help? (Fictional station — in-game reports only.)" },
  fic: { who: "Officer Data", line: "Welcome to the Financial Integrity Commission (fictional). If any manchi promise you quick kabulas, na bobo juice: learn to spot scams before they spot you." },
  hotel: { who: "Front desk", line: "Welcome to Riverside Grand. A room for the night, or a drink in the lobby?" },
  club: { who: "DJ Kalio", line: "Welcome to Pulse! Tonight we jollof. Enter the floor!" },
  arena: { who: "Usher", line: "Shows start on the hour. Buy your ticket, hold your phone tight!" },
  radio: { who: "Producer Tonye", line: "On air in five… four… Caprison? Speak up, make we cap with Port Harcourt!" },
  university: { who: "Course rep", line: "Lecture don start. No capping careless for class: find seat and take notes, abeg." },
  mechanic: { who: "Oga Felix", line: "My person! Hold this spanner, no jonz: today you go learn brake pads." },
  park: { who: "Park keeper", line: "Breeze dey blow well today. The abobi dem dey play ball. Chillax, enjoy yourself, keep the place clean." },
  mall: { who: "Greeter", line: "Welcome to Garden City Mall! Furniture and creator gear inside, clothes too." },
  airport: { who: "Agent", line: "Welcome to PHC. Check-in for Abuja and Lagos is open — safe trip!" },
  heliport: { who: "Ground crew", line: "VIP lift is ready when you are. Headsets on, belts on." },
  estate: { who: "Estate agent", line: "Hear the odour first: Garden Crest is quiet, gated and green. Shall we view a villa?" },
  keke: { who: "Keke driver", line: "Wida! Which unit you dey go? Enter, make we jazz out!" },
};
