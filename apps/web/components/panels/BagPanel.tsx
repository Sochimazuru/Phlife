"use client";

import { Backpack, Package, Shirt, Sofa, Wifi, Wheat } from "lucide-react";
import { DECOR, FURNITURE, OUTFITS, STOCK } from "@phlife/shared";
import { Panel } from "@/components/Panel";
import { useGame } from "@/lib/store";

type Item = { key: string; label: string; qty: number; note?: string };

/** What you're carrying and keeping: grouped, with a line on where each thing gets used. */
export function BagPanel({ onClose, onWardrobe, onFurnish }: { onClose: () => void; onWardrobe?: () => void; onFurnish?: () => void }) {
  const { character: c } = useGame();
  const wearing = OUTFITS.find((o) => o.id === c.outfit);
  const outfits: Item[] = OUTFITS.filter((o) => o.id !== c.outfit && (o.price === 0 || c.inventory[`outfit:${o.id}`])).map((o) => ({ key: o.id, label: o.name, qty: 1 }));
  const stock: Item[] = STOCK.filter((s) => c.inventory[`stock:${s.id}`]).map((s) => ({ key: s.id, label: s.name, qty: c.inventory[`stock:${s.id}`]! }));
  const decor: Item[] = DECOR.filter((d) => c.inventory[`decor:${d.id}`]).map((d) => ({ key: d.id, label: d.name, qty: c.inventory[`decor:${d.id}`]! }));
  const stored: Item[] = FURNITURE.filter((f) => c.inventory[`fur:${f.id}`]).map((f) => ({ key: f.id, label: f.name, qty: c.inventory[`fur:${f.id}`]! }));
  const empty = !stock.length && !decor.length && !stored.length && c.dataCredits === 0;

  return (
    <Panel title="Bag" subtitle="What you carry and what's waiting at home" icon={<Backpack size={20} />} onClose={onClose}>
      <section className="bag-wearing" aria-label="Wearing">
        <span className="goal-ic" aria-hidden="true">
          <Shirt size={16} />
        </span>
        <div className="goal-main">
          <small>Wearing</small>
          <b>{wearing?.name ?? "Your outfit"}</b>
        </div>
        {onWardrobe && (
          <button className="btn small secondary" onClick={onWardrobe}>
            Wardrobe
          </button>
        )}
      </section>

      {c.dataCredits > 0 && (
        <Group icon={<Wifi size={15} />} title="Data" note="Used up by freelance gigs at the Co-Work Hub." items={[{ key: "data", label: "Data credits", qty: c.dataCredits }]} />
      )}
      {stock.length > 0 && <Group icon={<Wheat size={15} />} title="Stand stock" note="Sold when you run your stand." items={stock} />}
      {stored.length > 0 && (
        <Group
          icon={<Sofa size={15} />}
          title="Home items in storage"
          note="Bought but not placed yet. Place them from Furnish when you're home."
          items={stored}
          action={onFurnish ? { label: "Furnish", onClick: onFurnish } : undefined}
        />
      )}
      {decor.length > 0 && <Group icon={<Package size={15} />} title="Decorations" note="Not on display yet." items={decor} />}
      {outfits.length > 0 && <Group icon={<Shirt size={15} />} title="Other outfits" note="Change at your wardrobe at home." items={outfits} />}

      {empty && <p className="empty">Nothing else in your bag yet. Stock from Creek Market, home items from the Buy menu and outfits from your wardrobe all show up here.</p>}
    </Panel>
  );
}

function Group({ icon, title, note, items, action }: { icon: React.ReactNode; title: string; note: string; items: Item[]; action?: { label: string; onClick: () => void } }) {
  return (
    <section className="bag-group" aria-label={title}>
      <div className="bag-group-head">
        <h3 className="section-title">
          <span aria-hidden="true">{icon}</span> {title}
        </h3>
        {action && (
          <button className="link-btn small" onClick={action.onClick}>
            {action.label}
          </button>
        )}
      </div>
      <p className="hint" style={{ margin: "-4px 0 8px" }}>
        {note}
      </p>
      <ul className="stmt-list">
        {items.map((i) => (
          <li key={i.key} className="stmt-row">
            <span className="stmt-main">
              <b>{i.label}</b>
            </span>
            {i.qty > 1 && <span className="pill num">×{i.qty}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
