import { FLOOR4_ZONE_COLORS } from "./floor4";

type RGB = [number, number, number];
const rgbOf = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
/** The hue of a colour (0 to 360); null for a grey. */
function hueOf([r, g, b]: RGB): number | null {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d < 6) return null;
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return h * 60;
}
const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
const hex2 = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0");
function hslHex(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => 255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)));
  return `#${hex2(f(0))}${hex2(f(8))}${hex2(f(4))}`.toUpperCase();
}

/**
 * The colour a zone is shown in, as the 5th floor shows its zones (the zone names, the outline in EDIT FLOOR LAYOUT,
 * the colour a zone takes under the pointer): a strong colour. A light tint read from a picture becomes the zone
 * palette's colour of its hue (or a strong colour of that hue when none is near); a strong colour stays.
 */
export function zoneAccent(color: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return FLOOR4_ZONE_COLORS[0];
  const rgb = rgbOf(color);
  if (!(Math.max(...rgb) >= 200 && Math.min(...rgb) >= 150)) return color.toUpperCase();
  const hue = hueOf(rgb);
  if (hue === null) return "#475467";
  const near = FLOOR4_ZONE_COLORS.map((c) => ({ c, d: hueGap(hueOf(rgbOf(c)) ?? 0, hue) })).sort((a, b) => a.d - b.d)[0];
  return near.d <= 25 ? near.c : hslHex(hue, 0.75, 0.42);
}
