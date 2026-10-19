// Terms, privacy notice, cookie notice and game disclaimer: the current versions (19 Oct 2026), written from what
// the code actually does; docs/LEGAL_NOTES.md records the sources and the open points. They describe what PHLife
// actually does today in plain language and make no regulatory-compliance or legal-certification claims.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SUPPORT_EMAIL } from "@phlife/shared";

type Doc = { title: string; updated: string; sections: { h: string; p: string[] }[] };

const COMPANY = "CLASSY-TEK LTD";
const RC = "1002758";
const UPDATED = "19 October 2026";

const DOCS: Record<string, Doc> = {
  terms: {
    title: "Terms of service",
    updated: UPDATED,
    sections: [
      { h: "Who we are", p: [`PHLife is operated by ${COMPANY}, a company registered in Nigeria with the Corporate Affairs Commission (RC ${RC}). Its registered office address is on the Commission's public register, and we'll give it to you on request. Contact: ${SUPPORT_EMAIL}.`, "By creating an account or playing you accept these terms. If you don't accept them, please don't use PHLife."] },
      { h: "What PHLife is", p: ["PHLife is a free online life-simulation game set in a fictionalised Port Harcourt. Some places are named after real landmarks; businesses, people, prices and events in the game are fictional unless a place card says otherwise. Nothing in the game is advice of any kind."] },
      { h: "Who can play", p: ["PHLife is for adults. You must be 18 or older to create an account or play, and you confirm this when you sign up. If we learn that an account belongs to someone under 18, we'll close it."] },
      { h: "Your account", p: ["Give accurate sign-up details and keep your password and wallet PIN private. You're responsible for what happens on your account. Usernames and display names must not impersonate anyone or be offensive.", "You can sign out of every other device in Settings. If you think someone else has used your account, change your password and tell us at " + SUPPORT_EMAIL + "."] },
      { h: "Game money and items", p: ["Naira amounts in PHLife are game money. They have no cash value and can't be withdrawn, sold, or exchanged for real money or anything outside the game. PHLife Bank is an in-game wallet, not a bank account. Items, homes and other game content are a licence to use them in the game, not property.", "We may correct balances or items that came from a bug, an exploit or a breach of these terms. Real-money purchases aren't available. If we introduce them, the prices, what you get and your rights will be shown before you pay, and these terms will be updated first."] },
      { h: "Behaviour", p: ["Don't harass, threaten, scam or impersonate other players; share anyone's personal contact details; post hateful, sexual or illegal content; use bots, cheats or exploits; or try to access accounts, systems or data that aren't yours.", "Chat and direct messages are filtered, and you can report players and content in the game or at /report. We may remove content, restrict features, or suspend or close accounts that break these rules, depending on how serious it is. If you think we got it wrong, write to " + SUPPORT_EMAIL + "."] },
      { h: "What you post", p: ["You keep the rights to what you write (for example messages, CVs, task posts and billboard text). You let us store, show and deliver it inside PHLife for as long as it's needed to run the game, and to keep it where the privacy notice says (for example for a report). Don't post anything you don't have the right to share."] },
      { h: "Our content", p: [`The game, its software, city, artwork, characters and text belong to ${COMPANY} or its licensors. You may play and share screenshots and recordings of your own play; please don't copy, resell or reverse-engineer the game or its assets.`] },
      { h: "Availability and changes", p: ["PHLife is in active development. Features may change or be labelled Coming soon, and the game may sometimes be unavailable for maintenance or for reasons outside our control. We'll give reasonable notice of important changes to these terms in the game, and the date above shows the latest version. Continuing to play after a change means you accept it."] },
      { h: "Ending your account", p: [`You can stop playing at any time and ask us to delete your account (see the privacy notice). We may close an account that seriously or repeatedly breaks these terms, or that has been inactive for a long time after notice to its email address.`] },
      { h: "Responsibility", p: ["PHLife is provided free of charge, as it is. We take reasonable care to keep it running and secure, but we can't promise it will always be available or free of errors. To the extent the law allows, we aren't responsible for indirect loss, or for loss of game money or items, which have no cash value. Nothing in these terms limits liability that can't be limited by law, or your rights under the Federal Competition and Consumer Protection Act 2018 or other consumer law that applies to you."] },
      { h: "Law and disputes", p: [`These terms are governed by the laws of the Federal Republic of Nigeria. Please write to ${SUPPORT_EMAIL} first so we can try to resolve any problem. Otherwise, disputes go to the courts of Nigeria, without taking away any right you have to bring a claim where you live under the consumer law of that place.`] },
    ],
  },
  privacy: {
    title: "Privacy notice",
    updated: UPDATED,
    sections: [
      { h: "Who is responsible for your data", p: [`${COMPANY} (RC ${RC}), a company registered in Nigeria, runs PHLife and decides how your personal data is used: it is the data controller. Its registered office address is on the Corporate Affairs Commission's public register and we'll give it to you on request. For anything about your data, including the rights below, write to ${SUPPORT_EMAIL}.`, "This notice follows the Nigeria Data Protection Act 2023. Where the EU General Data Protection Regulation also applies to how we handle your data, you have the rights it gives as well."] },
      { h: "What we collect and why", p: [
        "Account: username, display name and appearance (public); your email address (private, used to sign in and recover your account); a hashed password and, if you set one, a hashed wallet PIN; and the time you confirmed you're 18 or older. Why: to create and secure your account (our contract with you).",
        "Game: your character, game money and its statement, items, homes, jobs, tasks, rides and flights, friends, and settings. Why: to run the game you signed up for (contract).",
        "Messages: direct messages are stored so they can be delivered and read later; nearby chat is delivered live and isn't stored. Messages are filtered, and anything reported is kept for review. Why: contract, and keeping players safe (legitimate interest).",
        "Reports: what you enter, a salted hash of your IP address to prevent abuse and, only if you tick the box, your browser and screen size. Why: handling problems and abuse (legitimate interest).",
        "Usage and health events: which features are used, connection and error events, and coarse device graphics details (GPU family, screen density, whether it's touch-first) without any identifier for your device. Why: to keep the game working and decide what to improve (legitimate interest). We don't use them for advertising or profiling.",
        "Security records: active sessions, password-reset links (stored only as a hash) and the administrators' audit log. Why: account security (legitimate interest and legal obligation).",
      ] },
      { h: "What other players see", p: ["Your public name, appearance, public titles and, only if you choose to list it, your home's type and district. Never your email address or account details. In Settings → Privacy you choose who can message you and who can visit your home. A place or position you share as a link is visible to anyone with the link until you revoke it; positions are in the game's fictional city, never your real location."] },
      { h: "Cookies and device storage", p: ["We use one essential cookie to keep you signed in and some storage on your device for your settings. Nothing is used for advertising or cross-site tracking. Details are in the cookie notice (/legal/cookies)."] },
      { h: "Who processes it for us", p: [
        "Render (Render Services, Inc.) hosts the game and web servers in Frankfurt, Germany. Supabase stores the database in the European Union. Resend sends account emails (password resets) from its EU sending region. Zoho Mail handles email to and from support@phlife.app in its EU data centre. They act on our instructions only to run PHLife.",
        "Because these services are in the European Union (and, for the companies behind some of them, the United States), your data is transferred outside Nigeria. We do this to run the service you asked for and rely on the data-protection law of the European Union and the providers' contractual commitments for its protection.",
        "We don't sell your data, share it with advertisers, or use third-party analytics or advertising networks. We disclose data to authorities only where the law requires it.",
      ] },
      { h: "How long we keep it", p: [
        "Account and game data: while your account exists. When you ask us to delete your account, we anonymise it within 30 days: your username is replaced, your email address and password are removed, and you're signed out everywhere. What remains (for example the game-money statement, which has no cash value) can no longer be linked to you.",
        "Direct messages: while both accounts exist. Usage and health events: 180 days. Notifications: 90 days after you read them, or a year if never read. Sessions: until they expire (30 days at most) or you sign out. Password-reset links: 30 minutes, removed a day after use or expiry. Reports: until they are handled, then a year after they are closed. Administrators' audit log: two years.",
      ] },
      { h: "Your rights", p: [
        `You can ask us to give you a copy of your data, correct it, delete it, restrict or object to how we use it, or give it to you in a portable format, and you can withdraw any consent you've given. Write to ${SUPPORT_EMAIL} from your account's email address so we can confirm it's you; we'll reply within 30 days. Many settings can also be changed directly in the game.`,
        "If you're unhappy with how we've handled your data, please tell us first. You can also complain to the Nigeria Data Protection Commission (ndpc.gov.ng) and, where the GDPR applies, to the data-protection authority where you live or work (in France, the CNIL).",
      ] },
      { h: "Keeping it safe", p: ["Connections are encrypted (HTTPS and TLS to the database). Passwords and PINs are stored only as one-way hashes. The session cookie can't be read by page scripts. Administrator access is limited, checked on the server and logged. If a breach puts your data at risk, we'll tell the Nigeria Data Protection Commission and, where required, you, within the time the law sets."] },
      { h: "Age", p: ["PHLife isn't for anyone under 18 and we don't knowingly collect their data. If you believe someone under 18 has an account, tell us and we'll close it."] },
      { h: "Changes", p: ["We'll update this notice when what we do changes, and show the date above. Significant changes will be announced in the game."] },
    ],
  },
  cookies: {
    title: "Cookie notice",
    updated: UPDATED,
    sections: [
      { h: "The one cookie", p: ["phlife_session keeps you signed in. It lasts up to 30 days, is deleted when you sign out, can't be read by the page's scripts, and is only ever sent to PHLife. It's strictly necessary: the game can't work without it, so it's set without asking. PHLife sets no advertising, analytics or third-party cookies."] },
      { h: "Storage on your device", p: [
        "Your browser's local storage keeps, on your device only: your settings (theme, wallpaper, camera and graphics choices: phlife.ui), sound and on-screen control preferences (phlife.audio, phlife.hud), the last camera view (phlife.view), a coarse note of your device's graphics and whether the last load finished (phlife.deviceDiag, phlife.worldLoad), so a crashed load can retry with lighter graphics.",
        "For the current tab only (session storage), a place link someone shared with you (phlife.share). None of this identifies you or is shared with anyone.",
      ] },
      { h: "Your choices", p: ["You can clear cookies and site data in your browser settings at any time. Clearing them signs you out and resets your settings on that device."] },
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
        <a href="/legal/cookies">Cookies</a>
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
