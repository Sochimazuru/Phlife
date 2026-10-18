// Phone app registry. Every listed app is either implemented (opens a real panel) or explicitly
// marked "soon" with the reason shown to the player — no dead buttons.

export interface PhoneApp {
  id: string;
  name: string;
  /** Icon key (components/icons.tsx). */
  icon: string;
  color: string;
  status: "live" | "soon";
  /** Shown for "soon" apps. */
  note?: string;
}

export const PHONE_APPS: readonly PhoneApp[] = [
  { id: "bank", name: "PHLife Bank", icon: "bank", color: "#0f766e", status: "live" },
  { id: "wallet", name: "Wallet", icon: "wallet", color: "#115e59", status: "live" },
  { id: "topup", name: "Top Up", icon: "card", color: "#f59e0b", status: "live" },
  { id: "map", name: "Map", icon: "map", color: "#2563eb", status: "live" },
  { id: "transport", name: "Rides", icon: "car", color: "#ca8a04", status: "live" },
  { id: "flights", name: "Flights", icon: "plane", color: "#0891b2", status: "live" },
  { id: "jobs", name: "Jobs", icon: "briefcase", color: "#7c3aed", status: "live" },
  { id: "cv", name: "CV", icon: "file", color: "#0369a1", status: "live" },
  { id: "cityboy", name: "Cityboy", icon: "game", color: "#ea580c", status: "live" },
  { id: "creator", name: "Creator", icon: "video", color: "#db2777", status: "live" },
  { id: "events", name: "Events", icon: "music", color: "#9333ea", status: "live" },
  { id: "housing", name: "Housing", icon: "home", color: "#ea580c", status: "live" },
  { id: "market", name: "Market", icon: "basket", color: "#16a34a", status: "live" },
  { id: "education", name: "Campus", icon: "book", color: "#4f46e5", status: "live" },
  { id: "wardrobe", name: "Wardrobe", icon: "shirt", color: "#be185d", status: "live" },
  { id: "mirror", name: "Mirror", icon: "face", color: "#475569", status: "live" },
  { id: "chat", name: "Messages", icon: "chat", color: "#059669", status: "live" },
  { id: "notifications", name: "Notifications", icon: "bell", color: "#b91c1c", status: "live" },
  { id: "missions", name: "Goals", icon: "star", color: "#d97706", status: "live" },
  { id: "profile", name: "Profile", icon: "user", color: "#475569", status: "live" },
  { id: "people", name: "People", icon: "people", color: "#e11d48", status: "live" },
  { id: "ads", name: "My Ads", icon: "megaphone", color: "#c026d3", status: "live" },
  { id: "gist", name: "PH Gist", icon: "news", color: "#b45309", status: "live" },
  { id: "help", name: "Help", icon: "help", color: "#0284c7", status: "live" },
  { id: "settings", name: "Settings", icon: "settings", color: "#334155", status: "live" },
  { id: "loans", name: "Savings", icon: "piggy", color: "#64748b", status: "soon", note: "Savings and loans are planned; not built yet. PHLife Bank transfers work today." },
  { id: "invest", name: "Invest", icon: "invest", color: "#64748b", status: "soon", note: "Investing isn't built yet. Nothing here uses real money." },
  { id: "cars", name: "Cars", icon: "car", color: "#64748b", status: "soon", note: "Owning a car isn't built yet. Use Rides to get anywhere today." },
  { id: "family", name: "Family", icon: "family", color: "#64748b", status: "soon", note: "Family and relationships are planned; not built yet." },
];
