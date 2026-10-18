// Terms, privacy notice and game disclaimer: the current, owner-approved versions. They describe what PHLife
// actually does today in plain language and make no regulatory-compliance or legal-certification claims.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SUPPORT_EMAIL } from "@phlife/shared";

type Doc = { title: string; updated: string; sections: { h: string; p: string[] }[] };

const DOCS: Record<string, Doc> = {
  terms: {
    title: "Terms of use",
    updated: "17 October 2026",
    sections: [
      { h: "What PHLife is", p: ["PHLife is a free online life-simulation game set in a fictionalised Port Harcourt. Some places are named after real landmarks; businesses, people, prices and events in the game are fictional unless a place card says otherwise."] },
      { h: "Your account", p: ["Keep your password and wallet PIN private. You're responsible for activity on your account. Usernames and display names must not impersonate others or be offensive.", "You can sign out of all other devices at any time in Settings → Security."] },
      { h: "Game money", p: ["Naira amounts in PHLife are game money. They have no cash value, can't be withdrawn or exchanged for real money, and PHLife Bank is an in-game wallet, not a bank account. Real-money purchases are not available at present."] },
      { h: "Behaviour", p: ["Don't harass, threaten or scam other players, share personal contact details in chat, use bots or exploits, or try to access accounts or data that aren't yours. We may restrict accounts that break these rules.", "Player-made content (names, chat, messages, task posts and billboard ads) must be lawful and respectful. Billboard ads are reviewed before they appear."] },
      { h: "Age", p: ["PHLife is for adults. You must be 18 or older to create an account or play, and you confirm this when you sign up.", "PHLife has no gambling, betting or real-money features. Chat and direct messages are filtered and moderated, but they are written by other players."] },
      { h: "Changes and availability", p: ["PHLife is in development. Features may change, and the game may be unavailable at times. Some features are labelled Coming soon or Under construction."] },
      { h: "Contact", p: [`Questions about these terms: ${SUPPORT_EMAIL}.`] },
    ],
  },
  privacy: {
    title: "Privacy notice",
    updated: "19 October 2026",
    sections: [
      { h: "What we collect", p: ["Your username and display name (public), your email address (private, used for account recovery), a hashed password and, if you set one, a hashed wallet PIN. Your game progress: character, money, items, homes and activity. When you sign up, we record the time you confirmed you're 18 or older.", "Messages you send in chat and direct messages, so they can be delivered and moderated. Basic usage events (for example which features are used) to improve the game and keep it secure."] },
      { h: "What other players see", p: ["Your public name, appearance, public titles and, only if you choose to list it, your home's type and district. Never your email address or account details. You choose who can message you and who can visit your home in Settings → Privacy."] },
      { h: "Reports", p: ["If you send a problem or security report, we store what you enter, a salted hash of your IP address (to prevent abuse) and, only if you tick the box, your browser and screen size. Reports are never published; security reports are visible only to authorised staff."] },
      {
        h: "Cookies and storage on your device",
        p: [
          "PHLife sets one cookie, phlife_session. It keeps you signed in for up to 30 days, is removed when you sign out, can't be read by the page's scripts and is only ever sent to PHLife. It's essential: the game can't work without it. There are no advertising, analytics or third-party cookies.",
          "Your browser's storage also keeps a few things on your own device, which never identify you: your settings (theme, wallpaper, camera and graphics choices), sound and on-screen control preferences, the last camera view, a coarse note of your device's graphics (so a crashed load can retry with lighter graphics) and, for the current tab only, a place link someone shared with you. Clearing your browser's site data removes them.",
        ],
      },
      {
        h: "Who processes your data",
        p: [
          "PHLife runs on Render (game and web servers in Frankfurt, Germany) and stores accounts and game data in a Supabase PostgreSQL database in the European Union. Email to and from support@phlife.app, and password-reset emails once they're switched on, go through Zoho Mail's EU service. They process data only to run PHLife.",
        ],
      },
      { h: "What we don't do", p: ["We don't sell your data and don't show third-party advertising networks. In-game billboards are game content, not tracking."] },
      { h: "Your choices", p: [`You can change your privacy settings at any time. To ask about your data or request deletion of your account, email ${SUPPORT_EMAIL} from your account's email address.`] },
    ],
  },
  disclaimer: {
    title: "Game disclaimer",
    updated: "17 October 2026",
    sections: [
      { h: "A fictional city", p: ["PHLife's Port Harcourt is a compressed, fictionalised map. Places are labelled real (named after a verified landmark), inspired (an original take on a real place or role) or fictional. Layouts, opening hours, menus, prices and events in the game are invented for play and are not information about real businesses or institutions.", "Appearing in PHLife doesn't mean any real organisation, university, company or government body is involved with or endorses the game."] },
      { h: "Travel and flights", p: ["PH Live Air is a fictional in-game airline. Fares, schedules, flight numbers and in-flight information are game values, not real aviation data, and booking a flight in PHLife never books a real ticket. Lagos and Abuja are arrival scenes, not full cities."] },
      { h: "Money", p: ["All money in PHLife is game money with no real value. Nothing in the game is financial advice."] },
    ],
  },
};

export function generateStaticParams() {
  return Object.keys(DOCS).map((page) => ({ page }));
}

export async function generateMetadata({ params }: { params: Promise<{ page: string }> }): Promise<Metadata> {
  const { page } = await params;
  return { title: DOCS[page] ? `${DOCS[page].title} · PHLife` : "PHLife" };
}

export default async function LegalPage({ params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  const doc = DOCS[page];
  if (!doc) notFound();
  return (
    <main className="legal">
      <nav aria-label="Legal">
        <a href="/legal/terms">Terms</a>
        <a href="/legal/privacy">Privacy</a>
        <a href="/legal/disclaimer">Disclaimer</a>
        <a href="/report">Report a problem</a>
        <a href="/play">Back to PHLife</a>
      </nav>
      <h1>{doc.title}</h1>
      <p className="hint">Last updated {doc.updated}</p>
      {doc.sections.map((s) => (
        <section key={s.h}>
          <h2>{s.h}</h2>
          {s.p.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </section>
      ))}
      <p>
        Contact: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
      </p>
    </main>
  );
}
