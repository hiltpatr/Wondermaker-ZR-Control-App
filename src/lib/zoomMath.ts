/**
 * Pinch / pan / double-tap maths for a view that is scaled around its centre.
 *
 * Model: a content point `c` (measured from the view's top-left) is drawn at
 *   p = centre + (tx, ty) + scale * (c - centre)
 * which is exactly what React Native's [translateX, translateY, scale] transform produces.
 */
export interface ZoomState {
  scale: number;
  tx: number;
  ty: number;
}

export interface Pt {
  x: number;
  y: number;
}

export const IDENTITY: ZoomState = { scale: 1, tx: 0, ty: 0 };
export const MAX_ZOOM = 6;
export const DOUBLE_TAP_ZOOM = 2.5;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Keep the zoom in range and make sure the picture always covers the view (no empty edges). */
export function clampState(s: ZoomState, w: number, h: number): ZoomState {
  const scale = clamp(s.scale, 1, MAX_ZOOM);
  const maxX = ((scale - 1) * w) / 2;
  const maxY = ((scale - 1) * h) / 2;
  return { scale, tx: clamp(s.tx, -maxX, maxX), ty: clamp(s.ty, -maxY, maxY) };
}

/** Where the content point `c` is drawn on screen. */
export function project(s: ZoomState, c: Pt, w: number, h: number): Pt {
  return { x: w / 2 + s.tx + s.scale * (c.x - w / 2), y: h / 2 + s.ty + s.scale * (c.y - h / 2) };
}

/**
 * Two fingers moved from midpoint `m0` (spread `d0`) to midpoint `m1` (spread `d1`).
 * The content that was under the old midpoint stays under the new one, so zoom follows the fingers.
 */
export function pinchStep(prev: ZoomState, m0: Pt, m1: Pt, d0: number, d1: number, w: number, h: number): ZoomState {
  if (d0 < 1 || d1 < 1) return prev;
  const scale = clamp((prev.scale * d1) / d0, 1, MAX_ZOOM);
  const cx = w / 2;
  const cy = h / 2;
  const px = (m0.x - cx - prev.tx) / prev.scale;
  const py = (m0.y - cy - prev.ty) / prev.scale;
  return clampState({ scale, tx: m1.x - cx - scale * px, ty: m1.y - cy - scale * py }, w, h);
}

/** One finger drags the picture; does nothing when not zoomed in. */
export function panStep(prev: ZoomState, dx: number, dy: number, w: number, h: number): ZoomState {
  if (prev.scale <= 1) return prev;
  return clampState({ scale: prev.scale, tx: prev.tx + dx, ty: prev.ty + dy }, w, h);
}

/** Double tap: zoom in around the tapped point, or back out if already zoomed. */
export function doubleTapStep(prev: ZoomState, p: Pt, w: number, h: number): ZoomState {
  if (prev.scale > 1.05) return IDENTITY;
  const s = DOUBLE_TAP_ZOOM;
  return clampState({ scale: s, tx: (1 - s) * (p.x - w / 2), ty: (1 - s) * (p.y - h / 2) }, w, h);
}

export const distance = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const midpoint = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
