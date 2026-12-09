/**
 * Deterministic UUIDv7-shaped ids for development data, so links stay stable across reloads.
 * Namespaces keep entity types apart: devId("usr", 3) → 0193e5a0-0003-7000-8000-…
 */
const NAMESPACES = {
  usr: "0001",
  ins: "0002",
  bat: "0003",
  ses: "0004",
  pln: "0005",
  sub: "0006",
  pay: "0007",
  msg: "0008",
  ann: "0009",
  mat: "000a",
  ntf: "000b",
} as const;

export function devId(namespace: keyof typeof NAMESPACES, n: number): string {
  const tail = n.toString(16).padStart(12, "0");
  return `0193e5a0-${NAMESPACES[namespace]}-7000-8000-${tail}`;
}

/** Stable pseudo-random number in [0, 1) derived from a string seed. */
export function seeded(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10_000) / 10_000;
}
