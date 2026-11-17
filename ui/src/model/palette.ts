// model/palette — a stable colour per graphify community: hues stepped by the golden angle from the community's rank by
// size, so the largest communities get well-separated hues and a given graph always colours the same way. Nodes with no
// community take a neutral grey. Edge and selection colours are the user's (hue / saturation / lightness), converted
// here. React-free.
import type { Community } from "./graphifyModel";

const GOLDEN_ANGLE = 137.508;
export const UNASSIGNED_COLOR = 0x7a7f87;

// h in degrees, s and l in 0..1
export function hslToHex(h: number, s: number, l: number): number {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return (Math.round(f(0) * 255) << 16) | (Math.round(f(8) * 255) << 8) | Math.round(f(4) * 255);
}

// a blended toward b by t (0 = a, 1 = b)
export function mixHex(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

// a CSS colour token's current value on the root (e.g. "--bg" → 0x16181c); #rgb / #rrggbb only
export function cssColor(token: string): number {
  const v = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  const hex = v.startsWith("#") ? v.slice(1) : "";
  const full = hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex;
  if (!/^[0-9a-f]{6}$/i.test(full)) throw new Error(`${token} is not a #rrggbb colour: "${v}"`);
  return parseInt(full, 16);
}

// community id -> colour, from the communities sorted by size (largest first)
export function communityColors(communities: Community[]): Map<number, number> {
  return new Map(communities.map((c, rank) => [c.id, hslToHex((rank * GOLDEN_ANGLE) % 360, 0.62, 0.58)]));
}
