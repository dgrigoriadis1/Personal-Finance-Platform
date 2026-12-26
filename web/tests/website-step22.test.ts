import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LEAN_MAX, heroLit, leanToward } from "../lib/opening/hero";
import { MEDIA } from "../lib/ui/layout";
import { LOOKS, MAIN_LOOK_IDS, contrast, lookExtraVars } from "../lib/ui/looks";

// Design step 22, build queue item 6 (Dec 25, 2026): the website's opening. The stack story, the logo's A turning
// into the block and the scroll settle are covered in stack-story.test.ts and settle.test.ts; these cover what
// item 6 added: the phone gliding into place, the footage fading out to the page once the computer hero's stack is
// in use (hand-off step 10, frames 3 and 4), and the stack's lean toward the mouse.

const css = readFileSync(join(__dirname, "../app/globals.css"), "utf8");
const tokens = css.split("/* @end-tokens")[0];
/** Every Reduce motion block, whole (one-line ones and multi-line ones). */
const reduce = css
  .split("@media (prefers-reduced-motion: reduce) {")
  .slice(1)
  .map((b) => (b.startsWith("\n") ? b.slice(0, b.indexOf("\n}")) : b.slice(0, b.indexOf("}\n") + 1)))
  .join("\n");

describe("design step 20: the phone glides into place, 300 ms, once", () => {
  it("has the phone-settle token from tokens-v2 (300 ms)", () => {
    expect(tokens).toMatch(/--dur-phone-settle: 300ms;/);
  });

  it("the opening phone rises with transform only, ease-out, once, ending with the logo's fold", () => {
    expect(css).toContain(".opening-device { animation: device-rise var(--dur-phone-settle) var(--ease) calc(var(--logo-fold) - var(--dur-phone-settle)) both; }");
    const frames = css.match(/@keyframes device-rise \{([^\n]*)\}/)![1];
    const props = [...frames.matchAll(/([a-z-]+)\s*:/g)].map((p) => p[1]);
    expect(new Set(props)).toEqual(new Set(["transform"]));
    expect(css).not.toMatch(/device-rise[^;]*infinite/);
  });

  it("the computer hero's stack comes in on the same 300 ms", () => {
    expect(css).toMatch(/\.hero-side \{[^}]*animation: hero-in var\(--dur-phone-settle\) var\(--ease\) var\(--hero-intro-late\) both; \}/);
  });

  it("Reduce motion: the phone doesn't move and the page's fade is an instant swap", () => {
    expect(reduce).toContain(".opening-device { animation: none; }");
    expect(reduce).toContain(".opening-wash::after { transition: none; }");
  });
});

describe("hand-off step 10, frames 3 and 4: the footage fades out to the page once the stack is in use", () => {
  it("lights up on a drag, a scroll, a turn or an open layer, and goes back to the footage once shut and still", () => {
    expect(heroLit({ fan: 0, turn: 0, view: null })).toBe(false);
    expect(heroLit({ fan: 0.25, turn: 0, view: null })).toBe(true);
    expect(heroLit({ fan: 0, turn: -15, view: null })).toBe(true);
    expect(heroLit({ fan: 0, turn: 0, view: "budget" })).toBe(true);
  });

  it("fades with opacity only, on the computer hero's layout alone, and gives the words back the look's colours", () => {
    expect(css).toMatch(/\.opening-wash::after \{ content: ""; position: absolute; inset: 0; background: var\(--page-bg, var\(--page\)\); opacity: 0; transition: opacity var\(--dur-move\) var\(--ease\); \}/);
    const at = css.indexOf(`@media ${MEDIA.hero} {\n  .opening[data-lit] .opening-wash::after { opacity: 1; }`);
    expect(at).toBeGreaterThan(0);
    const block = css.slice(at, css.indexOf("\n}", at));
    for (const v of ["--ink", "--muted", "--line", "--accent", "--on-accent", "--focus", "--logo-top"]) expect(block).toContain(`${v}: inherit;`);
    // Never lit on the phone layout, where the phone opening has no stack to use.
    const count = (s: string) => s.split(".opening[data-lit]").length - 1;
    expect(count(css)).toBe(count(block));
  });

  it("in every one of the five looks, the page's words and the stack's top layer stand out on the page", () => {
    for (const id of MAIN_LOOK_IDS) {
      const l = LOOKS[id];
      expect(contrast(l.ink, l.base), id).toBeGreaterThanOrEqual(4.5);
      expect(contrast(lookExtraVars(l)["--logo-top"], l.base), id).toBeGreaterThanOrEqual(3);
    }
  });

  it("the stack's top layer follows the logo's top bar instead of a fixed white", () => {
    const hero = readFileSync(join(__dirname, "../components/opening/OpeningHero.tsx"), "utf8");
    expect(hero).toContain('check: "var(--logo-top)"');
    expect(hero).toContain('check: "var(--hero-top-edge)"');
    expect(hero).not.toContain("LOGO_INK_ON_DARK");
  });
});

describe("hand-off step 10: the stack tilts a few degrees toward the mouse", () => {
  it("is flat at the centre, leans the side the mouse is on, and never past a few degrees", () => {
    expect(leanToward(150, 100, 100)).toBe(0);
    expect(leanToward(200, 100, 100)).toBe(LEAN_MAX);
    expect(leanToward(100, 100, 100)).toBe(-LEAN_MAX);
    expect(leanToward(175, 100, 100)).toBeCloseTo(LEAN_MAX / 2);
    expect(leanToward(5000, 100, 100)).toBe(LEAN_MAX);
    expect(leanToward(-5000, 100, 100)).toBe(-LEAN_MAX);
    expect(LEAN_MAX).toBeLessThanOrEqual(5);
  });

  it("gives no lean for a stack with no size or a pointer it can't place", () => {
    expect(leanToward(10, 0, 0)).toBe(0);
    expect(leanToward(Number.NaN, 0, 100)).toBe(0);
  });

  it("leans with a transform on the slab, on the same 240 ms move", () => {
    expect(css).toContain("transform: rotateY(calc(var(--lean, 0) * 1deg)) rotateX(var(--hero-tilt)) rotateZ(calc(45deg + var(--turn) * 1deg)); transition: transform var(--dur-move) var(--ease);");
  });
});
