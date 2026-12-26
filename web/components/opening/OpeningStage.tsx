"use client";

import { getImageProps } from "next/image";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cutAt, footageMayRun, loopFor, type FootageShape, type OpeningLoop } from "@/lib/opening/footage";
import { FOOTAGE_WAIT_MS, INTRO_MS, footageWanted, screenMayChange, selfMotion, type FootageState } from "@/lib/opening/motion";
import { MEDIA } from "@/lib/ui/layout";

/** Reduce motion, data saver (the Save-Data hint or prefers-reduced-data) or a slow connection: one still, nothing moves. */
export function stillOnly(): boolean {
  if (typeof window === "undefined") return true;
  const mq = (q: string) => typeof window.matchMedia === "function" && window.matchMedia(q).matches;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !footageMayRun({
    reduceMotion: mq("(prefers-reduced-motion: reduce)"),
    saveData: conn?.saveData === true || mq("(prefers-reduced-data: reduce)"),
    slow: conn?.effectiveType === "slow-2g" || conn?.effectiveType === "2g",
  });
}

/** The current cut, shared with the phone so its screen changes with the footage. Stopped means the still. */
const CutContext = createContext<{ cut: number; stopped: boolean }>({ cut: 0, stopped: true });
export const useOpeningCut = () => useContext(CutContext);

/**
 * Hand-off step 10, frames 3 and 4: the computer hero says when someone has dragged, scrolled or opened its stack;
 * the section then fades the footage out to the look's own page (data-lit) and stops the loop on its still.
 */
const LightContext = createContext<(lit: boolean) => void>(() => {});
export const useOpeningLight = () => useContext(LightContext);

type Footage = Readonly<Record<FootageShape, OpeningLoop>>;

/**
 * The still: the loop's first frame, upright on phones and an iPad upright, wide elsewhere (a <picture>, so each
 * screen downloads only its own). Through next/image for the right size, with a tiny blurred copy behind it while it
 * loads (speed.md tips 4 and 7). Fetched early; width and height keep its shape, so nothing shifts.
 */
function OpeningPosterPicture({ footage }: { footage: Footage }) {
  const common = { alt: "", sizes: "100vw" };
  const phone = footage.phone.poster;
  const wide = footage.wide.poster;
  const {
    props: { srcSet: phoneSet },
  } = getImageProps({ ...common, src: phone.src, width: phone.width, height: phone.height });
  const { props: wideProps } = getImageProps({ ...common, src: wide.src, width: wide.width, height: wide.height, loading: "eager", fetchPriority: "high" });
  const blurs = { "--poster-blur-phone": `url("${phone.blur}")`, "--poster-blur-wide": `url("${wide.blur}")` } as CSSProperties;
  return (
    <picture className="opening-poster-frame" style={blurs}>
      <source media={MEDIA.phoneLike} srcSet={phoneSet} sizes="100vw" width={phone.width} height={phone.height} />
      {/* next/image's own props (getImageProps), with alt="" because the still is decoration. */}
      <img {...wideProps} alt="" className="opening-poster" />
    </picture>
  );
}

/**
 * The background slot: the still first, then, once the intro has finished and the page has loaded, and only when
 * motion and data allow it, the loop for this screen's shape (autoplay, muted, looped, inline, never any sound). It
 * isn't in the page until then, so it never holds up the first paint or Start. The wash sits over the footage only.
 * Decoration, so it's hidden from screen readers.
 */
export function OpeningBackdrop({
  footage,
  loop,
  onState,
  onCut,
}: {
  footage: Footage;
  loop: OpeningLoop | null;
  onState: (s: FootageState) => void;
  onCut: (cut: number) => void;
}) {
  // React sets `muted` as a property only; set the attribute too, so every browser (iOS above all) allows autoplay.
  const start = useCallback(
    (v: HTMLVideoElement | null) => {
      if (!v) return;
      v.defaultMuted = true;
      v.muted = true;
      v.setAttribute("muted", "");
      try {
        const p = v.play() as Promise<void> | undefined;
        p?.catch?.(() => onState("failed"));
      } catch {
        onState("failed");
      }
    },
    [onState],
  );
  return (
    <div className="opening-backdrop" aria-hidden="true" data-live={loop ? "true" : undefined}>
      <OpeningPosterPicture footage={footage} />
      {loop && (
        <video
          key={loop.src}
          ref={start}
          className="opening-clip"
          src={loop.src}
          width={loop.width}
          height={loop.height}
          poster={loop.poster.src}
          muted
          playsInline
          autoPlay
          loop
          preload="auto"
          disablePictureInPicture
          tabIndex={-1}
          onPlaying={() => onState("playing")}
          onError={() => onState("failed")}
          onTimeUpdate={(e) => onCut(cutAt(e.currentTarget.currentTime, loop.durationMs))}
        />
      )}
      {/* Its ::after is the look's own page, faded in over the footage once the computer hero's stack is in use (CSS, data-lit). */}
      <div className="opening-wash" />
    </div>
  );
}

/**
 * The first screen's section, with one background behind both arrangements (Dimitri, Dec 22, 2026, 9:41 AM: "the
 * same background B roll on the website and the actual hero page of the app"): the same clips (lib/opening/footage.ts)
 * and the same wash behind the phone opening and the computer hero, upright or wide to fit the screen.
 *
 * Motion follows the budget in lib/opening/motion.ts (R&R backlog 37): one thing moves on its own at a time. The
 * section carries it as data-motion (intro, footage, hover or none) and the CSS lets only that one move. A tap
 * anywhere stops the loop on the still.
 */
export function OpeningStage({ footage, labelledBy, children }: { footage: Footage; labelledBy: string; children: ReactNode }) {
  const [phone, setPhone] = useState(false);
  const [still, setStill] = useState(false);
  const [introDone, setIntroDone] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [state, setState] = useState<FootageState>("off");
  const [cut, setCut] = useState(0);
  const [lit, setLitState] = useState(false);
  const lastCut = useRef(0);
  const setLit = useCallback((on: boolean) => {
    setLitState(on);
    // The footage is under the light page now, so it stops on its still, as after a tap.
    if (on) setStopped(true);
  }, []);

  useEffect(() => {
    setStill(stillOnly());
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(MEDIA.phoneLike);
    const sync = () => setPhone(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  // The intro runs from the first paint; the footage waits for it to finish and for the page to load.
  useEffect(() => {
    const t0 = performance.now();
    let timer = 0;
    const begin = () => {
      timer = window.setTimeout(() => setIntroDone(true), Math.max(0, INTRO_MS - (performance.now() - t0)));
    };
    const stop = () => setStopped(true);
    window.addEventListener("pointerdown", stop, { once: true });
    if (document.readyState === "complete") begin();
    else window.addEventListener("load", begin, { once: true });
    return () => {
      window.removeEventListener("load", begin);
      window.removeEventListener("pointerdown", stop);
      window.clearTimeout(timer);
    };
  }, []);

  const loop = footageWanted({ still, introDone, stopped }) ? loopFor(phone) : null;
  const src = loop?.src ?? null;

  // A new loop (the first start, or the screen turned) starts loading; if it hasn't played in time, it counts as unable to.
  // A layout effect, so "loading" is set in the same commit, before a blocked play() can report "failed".
  useLayoutEffect(() => {
    lastCut.current = 0;
    setCut(0);
    if (!src) {
      setState("off");
      return;
    }
    setState("loading");
    const timer = window.setTimeout(() => setState((s) => (s === "loading" ? "failed" : s)), FOOTAGE_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [src]);

  const onCut = useCallback((i: number) => {
    if (i === lastCut.current) return;
    lastCut.current = i;
    setCut((c) => c + 1);
  }, []);

  const motion = selfMotion({ still, introDone, stopped, footage: state, phone });
  const moving = screenMayChange(motion);

  return (
    <section className="opening" aria-labelledby={labelledBy} data-motion={motion} data-lit={lit ? "true" : undefined}>
      <OpeningBackdrop footage={footage} loop={loop} onState={setState} onCut={onCut} />
      <LightContext.Provider value={setLit}>
        <CutContext.Provider value={{ cut: moving ? cut : 0, stopped: !moving }}>{children}</CutContext.Provider>
      </LightContext.Provider>
    </section>
  );
}
