/**
 * Fargeskala for watt: én fargetone fra lys (lav watt) til mørk rød (toppwatt i treningen).
 * Samme skala i 2D og 3D, og i forklaringen under banen.
 */
const STOPS: [number, [number, number, number]][] = [
  [0, [0xfd, 0xe8, 0xcf]],
  [0.3, [0xf9, 0xb4, 0x6b]],
  [0.55, [0xef, 0x76, 0x2f]],
  [0.8, [0xc9, 0x3f, 0x18]],
  [1, [0x7a, 0x1d, 0x0c]],
];

export function wattRgb(w: number | null, max: number): [number, number, number] {
  const t = w === null || !(max > 0) ? 0 : Math.max(0, Math.min(1, w / max));
  for (let i = 1; i < STOPS.length; i++) {
    const [t1, c1] = STOPS[i], [t0, c0] = STOPS[i - 1];
    if (t <= t1) {
      const f = (t - t0) / (t1 - t0);
      return [0, 1, 2].map((k) => Math.round(c0[k] + f * (c1[k] - c0[k]))) as [number, number, number];
    }
  }
  return STOPS[STOPS.length - 1][1];
}

export function wattColor(w: number | null, max: number): string {
  const [r, g, b] = wattRgb(w, max);
  return `rgb(${r},${g},${b})`;
}

/** CSS-gradient for forklaringen. */
export const wattGradient = `linear-gradient(90deg, ${STOPS.map(([t, c]) => `rgb(${c.join(',')}) ${t * 100}%`).join(', ')})`;

/** Data for sporet bak rytteren og merkene for en F200, i meter etter start/mål. */
export interface TrailPoint { m: number; lat: number; w: number | null }
export interface PowerMarks {
  /** Beste 5 s og 10 s (meter etter start/mål, fra og til), og toppwatt. */
  best5: { m0: number; m1: number; w: number; t0: number; t1: number } | null;
  best10: { m0: number; m1: number; w: number; t0: number; t1: number } | null;
  peak: { m: number; w: number } | null;
  /** Toppfart (meter etter start/mål og km/t). */
  top?: { m: number; kmh: number } | null;
  /** Et nøkkelfunn som vises i banen (meter etter start/mål og bolkens tid). */
  focus?: { m0: number; m1: number; t0: number; t1: number; good: boolean } | null;
}
