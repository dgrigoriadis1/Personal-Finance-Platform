/**
 * The opening's motion budget (R&R backlog 37, docs/design/opening-screen.md, from Dimitri's Dec 22 hero reel:
 * motion "just enough to look and feel real, without scaring off the average consumer"): only one thing moves on
 * its own at a time, nothing spins by itself, the stack turns only when someone drags, scrolls or presses an arrow
 * key over it, and Reduce motion shows a still.
 *
 * The rule, in order:
 * 1. Reduce motion, data saver or a slow connection: nothing moves.
 * 2. First the intro (the logo folding in from the stack as the phone glides up under it, design step 20; on a
 *    computer, the name then stepping aside for the stack).
 *    The footage waits until it has finished and the page has loaded.
 * 3. A tap anywhere stops everything on the still.
 * 4. Then the footage loop. The phone screen changes only on the footage's cuts, so the two move as one loop.
 * 5. The phone hovers (a few px) only where the footage can't play: autoplay blocked (an iPhone in Low Power Mode),
 *    a browser that can't play it, or it hasn't started after FOOTAGE_WAIT_MS. Its screen then stays on Payday.
 * The computer hero has no phone, so there it's the footage or nothing.
 */

/** The intro's length, matching --hero-intro in app/globals.css (the phone's --logo-fold is shorter). */
export const INTRO_MS = 1900;
/** How long the footage may take to start before it counts as unable to play. */
export const FOOTAGE_WAIT_MS = 4000;

/** off: not asked for; loading: asked, not yet playing; playing; failed: blocked, unplayable or too slow. */
export type FootageState = "off" | "loading" | "playing" | "failed";
/** The one thing allowed to move on its own right now. */
export type SelfMotion = "none" | "intro" | "footage" | "hover";

export function selfMotion(s: { still: boolean; introDone: boolean; stopped: boolean; footage: FootageState; phone: boolean }): SelfMotion {
  if (s.still) return "none";
  if (!s.introDone) return "intro";
  if (s.stopped) return "none";
  if (s.footage === "playing") return "footage";
  if (s.footage === "failed" && s.phone) return "hover";
  return "none";
}

/** Whether the footage element is asked for at all: after the intro, before a tap, and only when motion is allowed. */
export const footageWanted = (s: { still: boolean; introDone: boolean; stopped: boolean }) => !s.still && s.introDone && !s.stopped;

/** The phone screen changes only on the footage's cuts. */
export const screenMayChange = (m: SelfMotion) => m === "footage";
