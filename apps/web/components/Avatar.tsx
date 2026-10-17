import { OUTFITS, type Appearance } from "@phlife/shared";

/** SVG portrait matching the in-game sprite style, for menus. */
export function Avatar({ appearance, outfit, size = 96, title }: { appearance: Appearance; outfit: string; size?: number; title?: string }) {
  const o = OUTFITS.find((x) => x.id === outfit) ?? OUTFITS[0]!;
  const wide = appearance.body === "a";
  const tw = wide ? 18 : 16;
  const cx = 14;
  const long = o.pattern === "etibo";
  const wrapper = o.pattern === "etibo" || o.pattern === "lace";
  return (
    <svg width={size} height={(size * 44) / 28} viewBox="0 0 28 44" role="img" aria-label={title ?? "Character preview"} shapeRendering="crispEdges">
      {wrapper ? <rect x={cx - 8} y={28} width={16} height={13} fill={o.bottom} /> : (
        <>
          <rect x={cx - 7} y={28} width={6} height={13} fill={o.bottom} />
          <rect x={cx + 1} y={28} width={6} height={13} fill={o.bottom} />
        </>
      )}
      <rect x={cx - 8} y={40} width={7} height={3} fill="#1f2937" />
      <rect x={cx + 1} y={40} width={7} height={3} fill="#1f2937" />
      <rect x={cx - (wide ? 12 : 11)} y={17} width={4} height={11} fill={appearance.skin} />
      <rect x={cx + (wide ? 8 : 7)} y={17} width={4} height={11} fill={appearance.skin} />
      <rect x={cx - tw / 2} y={15} width={tw} height={(long ? 34 : 30) - 15} fill={o.top} />
      <rect x={cx - tw / 2 - 3} y={15} width={4} height={6} fill={o.top} />
      <rect x={cx + tw / 2 - 1} y={15} width={4} height={6} fill={o.top} />
      {o.pattern === "hivis" && (
        <>
          <rect x={cx - tw / 2} y={22} width={tw} height={2} fill="#fef08a" />
          <rect x={cx - 1} y={15} width={2} height={15} fill="#fef08a" />
        </>
      )}
      {o.pattern === "ankara" && [17, 21, 25].flatMap((y) => [-6, -2, 2, 6].map((dx) => <circle key={`${y}${dx}`} cx={cx + dx} cy={y} r={1.2} fill={dx === 2 ? "#dc2626" : "#16a34a"} />))}
      {o.pattern === "etibo" && <rect x={cx - 1} y={15} width={2} height={6} fill="#cbd5e1" />}
      {o.pattern === "hoodie" && <rect x={cx - 5} y={24} width={10} height={4} fill="#374151" />}
      {o.pattern === "lace" && <rect x={cx - tw / 2 + 1} y={16} width={tw - 2} height={13} fill="url(#lace)" />}
      <defs>
        <pattern id="lace" width="3" height="3" patternUnits="userSpaceOnUse">
          <rect width="1" height="1" fill="#fbcfe8" opacity="0.7" />
        </pattern>
      </defs>
      <rect x={cx - 2} y={12} width={4} height={4} fill={appearance.skin} />
      <circle cx={cx} cy={8} r={7} fill={appearance.skin} />
      <Hair appearance={appearance} />
      <rect x={cx - 3} y={8} width={2} height={2} fill="#111" />
      <rect x={cx + 1} y={8} width={2} height={2} fill="#111" />
    </svg>
  );
}

function Hair({ appearance: a }: { appearance: Appearance }) {
  const cx = 14;
  const c = a.hairColor;
  switch (a.hair) {
    case "lowcut":
      return <rect x={cx - 6} y={1} width={12} height={3} fill={c} />;
    case "afro":
      return <path d={`M${cx - 8} 6 A8 8 0 0 1 ${cx + 8} 6 L${cx + 5} 6 L${cx - 5} 6 Z`} fill={c} transform="translate(0 -1)" />;
    case "braids":
      return (
        <g fill={c}>
          <rect x={cx - 7} y={1} width={14} height={4} />
          {[-7, -4, 2, 5].map((i) => (
            <rect key={i} x={cx + i} y={4} width={2} height={12} />
          ))}
        </g>
      );
    case "bun":
      return (
        <g fill={c}>
          <rect x={cx - 6} y={1} width={12} height={3} />
          <circle cx={cx} cy={1} r={3} />
        </g>
      );
    case "twists":
      return (
        <g fill={c}>
          {[-6, -3, 0, 3, 6].map((i) => (
            <rect key={i} x={cx + i - 1} y={0} width={2} height={5} />
          ))}
        </g>
      );
    case "locs":
      return (
        <g fill={c}>
          <rect x={cx - 7} y={1} width={14} height={4} />
          {[-8, -5, 3, 6].map((i) => (
            <rect key={i} x={cx + i} y={4} width={2.5} height={14} rx={1} />
          ))}
        </g>
      );
    case "curls":
      return (
        <g fill={c}>
          {[-6, -3, 0, 3, 6].map((i) => (
            <circle key={i} cx={cx + i} cy={2.5} r={2.4} />
          ))}
          {[-4.5, -1.5, 1.5, 4.5].map((i) => (
            <circle key={`b${i}`} cx={cx + i} cy={0.5} r={2.2} />
          ))}
        </g>
      );
    default:
      return null;
  }
}
