// Small helpers shared across the interface (ported from capri-macos).
export const sleep = (ms: number) =>
  new Promise<void>((r) => setTimeout(r, ms));
export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const pick = <T>(list: T[]): T =>
  list[Math.floor(Math.random() * list.length)];
export const clamp = (v: number, a: number, b: number) =>
  Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const ease = {
  linear: (t: number) => t,
  out: (t: number) => 1 - Math.pow(1 - t, 4), // power4.out
  in: (t: number) => t * t * t,
  inOut: (t: number) =>
    t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2,
};

// Calmer animations: when the OS has Reduce motion on (prefers-reduced-motion).
const systemReduced = matchMedia('(prefers-reduced-motion: reduce)');
export const reducedMotion = {
  setting: 'auto' as 'auto' | 'full' | 'reduced',
  get matches() {
    return (
      this.setting === 'reduced' ||
      (this.setting === 'auto' && systemReduced.matches)
    );
  },
  get system() {
    return systemReduced.matches;
  },
  onSystemChange(fn: () => void) {
    systemReduced.addEventListener('change', fn);
  },
};

// "{project} a fini" + {project: 'x'} -> "x a fini"
export const fmt = (str: string, vars: Record<string, unknown> = {}) =>
  str.replace(/\{(\w+)\}/g, (_: string, k: string) => String(vars[k] ?? ''));

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Tweens a set of numeric props on `target`, landed on whole drawing frames.
export function tween(
  target: Record<string, any>,
  to: Record<string, number>,
  ms: number,
  easing: (t: number) => number = ease.out,
): Promise<void> {
  const from: Record<string, number> = {};
  for (const k of Object.keys(to)) from[k] = target[k];
  const start = performance.now();
  return new Promise((resolve) => {
    if (ms <= 0) {
      Object.assign(target, to);
      resolve();
      return;
    }
    const tick = () => {
      const t = Math.min(1, (performance.now() - start) / ms);
      const e = easing(t);
      for (const k of Object.keys(to)) target[k] = lerp(from[k], to[k], e);
      if (t < 1) requestAnimationFrame(tick);
      else resolve();
    };
    requestAnimationFrame(tick);
  });
}
