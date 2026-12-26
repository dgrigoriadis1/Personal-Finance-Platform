/**
 * The computer hero's stack (design hand-off step 10, Dec 22, 2026): five layers, top to bottom, each one a
 * part of Anna with a sample figure. Drag, scroll and the arrow keys turn it and fan the layers apart; these
 * are the steps, kept here so they can be tested without a browser.
 */
export const HERO_LAYERS = ["check", "payday", "budget", "cards", "goals"] as const;
export type HeroLayer = (typeof HERO_LAYERS)[number];

/** How far one arrow key turns the stack, in degrees. */
export const TURN_STEP = 15;
/** How far one arrow key opens it up: four presses from shut to fully open. */
export const FAN_STEP = 0.25;
/** Scroll distance (in wheel pixels) from shut to fully open. */
export const WHEEL_RANGE = 400;

export const clampFan = (f: number) => (Number.isFinite(f) ? Math.min(1, Math.max(0, f)) : 0);

/** One arrow press: +1 opens or turns right, -1 closes or turns left. */
export const fanStep = (fan: number, dir: 1 | -1) => clampFan(Math.round((fan + dir * FAN_STEP) * 100) / 100);
export const turnStep = (turn: number, dir: 1 | -1) => {
  const t = turn + dir * TURN_STEP;
  // Kept within one turn either way, so the number never grows without end.
  return ((t % 360) + 540) % 360 - 180;
};

/** Scrolling down over the stack opens it, up closes it; once it's fully open or shut, the page scrolls instead. */
export const wheelFan = (fan: number, deltaY: number) => clampFan(fan + (Number.isFinite(deltaY) ? deltaY : 0) / WHEEL_RANGE);

/**
 * Whether a layer took focus from the keyboard (Tab), which opens the stack so its names show. A mouse press
 * focuses the layer too, but then the stack stays as it is, so the layer doesn't move away under the pointer
 * before the click lands (button sweep, Dec 26). Where :focus-visible can't be asked, it counts as the keyboard.
 */
export function focusFromKeys(el: { matches(selectors: string): boolean }): boolean {
  try {
    return el.matches(":focus-visible");
  } catch {
    return true;
  }
}

/**
 * Hand-off step 10, frames 3 and 4: once someone drags, scrolls or turns the stack, or opens a layer, the footage
 * fades out to the light page. Shut, unturned and with no layer open, the hero sits on the footage again.
 */
export const heroLit = (s: { fan: number; turn: number; view: string | null }) => s.fan > 0 || s.turn !== 0 || s.view !== null;

/** How far (degrees) the stack tilts toward the mouse at the edge of the stack (hand-off step 10: "a few degrees"). */
export const LEAN_MAX = 4;

/**
 * The tilt toward a mouse at `x` over a stack from `left`, `width` wide: 0 at the centre, LEAN_MAX at either edge,
 * leaning the side the mouse is on, and never past LEAN_MAX when the mouse is beyond the edge.
 */
export function leanToward(x: number, left: number, width: number): number {
  if (!(width > 0) || !Number.isFinite(x) || !Number.isFinite(left)) return 0;
  const share = Math.min(1, Math.max(-1, ((x - left) / width - 0.5) * 2));
  return Math.round(share * LEAN_MAX * 10) / 10 + 0;
}
