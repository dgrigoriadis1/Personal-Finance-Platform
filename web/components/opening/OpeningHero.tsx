"use client";

import Link from "next/link";
import { Suspense, use, useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { BlockMark } from "@/components/BrandMark";
import { useScrollSettle } from "@/lib/ui/settle";
import { RichText } from "@/components/RichText";
import type { Dictionary, Locale } from "@/lib/i18n/dictionaries";
import { HERO_LAYERS, clampFan, fanStep, focusFromKeys, heroLit, leanToward, turnStep, wheelFan, type HeroLayer } from "@/lib/opening/hero";
import { SAMPLE_PERSON, SAMPLE_PURCHASE, type SampleFigures } from "@/lib/opening/sample";
import { LOGO_COLOURS, shade } from "@/lib/ui/brand";
import { formatDay, formatMoney, formatMonth } from "@/lib/ui/money";
import { useOpeningLight } from "./OpeningStage";

type Copy = Dictionary["opening"];
const fill = (text: string, vars: Record<string, string>) => Object.entries(vars).reduce((out, [k, v]) => out.split(`{${k}}`).join(v), text);
const plain = (text: string) => text.split("{anna}").join("Anna");
/** The computer hero stack's starting tilt in degrees (design step 20: the computer intro has no phone). */
export const STACK_TILT = 6;

/** Where each layer's real tool lives, for the Reduce motion list. */
const TOOL_HREF: Record<HeroLayer, string> = { check: "/check", payday: "/budget", budget: "/budget", cards: "/tools/credit-cards", goals: "/budget" };

/**
 * Layer colours, top to bottom: the logo's top bar, then its four colours (never two the same in one stack). The top
 * bar follows --logo-top: white on the footage, the look's own logo ink once the footage has faded to the page.
 */
const LAYER_FILL: Record<HeroLayer, string> = { check: "var(--logo-top)", payday: LOGO_COLOURS[3], budget: LOGO_COLOURS[2], cards: LOGO_COLOURS[1], goals: LOGO_COLOURS[0] };
const LAYER_EDGE: Record<HeroLayer, string> = { check: "var(--hero-top-edge)", payday: shade(LOGO_COLOURS[3], 0.8), budget: shade(LOGO_COLOURS[2], 0.8), cards: shade(LOGO_COLOURS[1], 0.8), goals: shade(LOGO_COLOURS[0], 0.8) };

/** The money check total waits for the card data; everything else is on the first paint. */
function CheckTotal({ full, locale }: { full: Promise<SampleFigures>; locale: Locale }) {
  return <>{formatMoney(use(full).check.total, locale)}</>;
}

function Figure({ id, o, base, full, locale }: { id: HeroLayer; o: Copy; base: SampleFigures; full: Promise<SampleFigures>; locale: Locale }) {
  const money = (n: number) => formatMoney(n, locale);
  const text = o.layers[id].figure;
  if (id === "check") {
    const [before, after] = text.split("{amount}");
    return (
      <>
        {before}
        <Suspense fallback={<span className="load-line wait-bar hero-figure-wait" />}><CheckTotal full={full} locale={locale} /></Suspense>
        {after}
      </>
    );
  }
  if (id === "payday") return <>{fill(text, { amount: money(base.payday) })}</>;
  if (id === "budget") return <>{fill(text, { amount: money(base.left) })}</>;
  if (id === "goals") return <>{fill(text, { saved: money(base.goal.saved), target: money(base.goal.target) })}</>;
  return <>{text}</>;
}

/** A layer opened up: that tool's screen for the sample person, every line worked out by its engine. */
function ViewLines({ id, o, base, full, locale }: { id: HeroLayer; o: Copy; base: SampleFigures; full: Promise<SampleFigures>; locale: Locale }) {
  const money = (n: number) => formatMoney(n, locale);
  const lines = o.views[id].lines;
  if (id === "check") {
    const f = use(full);
    const [cards, rrsp] = f.check.parts;
    return (
      <>
        <p className="hero-view-big num"><RichText text={fill(o.checkLine, { amount: money(f.check.total) })} /></p>
        <ul className="list">
          <li>{fill(lines[0], { rrsp: money(rrsp.contribution), amount: money(rrsp.amount) })}</li>
          {cards.counted && <li>{fill(lines[1], { cards: money(cards.amount) })}</li>}
        </ul>
      </>
    );
  }
  if (id === "cards") {
    const g = use(full).groceries;
    if (!g) return <p className="muted">{o.cardsNone}</p>;
    return (
      <>
        <p className="hero-view-big">{fill(lines[0], { card: `${g.issuer} ${g.card}` })}</p>
        <ul className="list">
          <li className="num">{fill(lines[1], { purchase: money(g.perPurchase), spend: money(SAMPLE_PURCHASE), yearly: money(g.yearly) })}</li>
        </ul>
        <p className="figure-source"><a href={g.sourceUrl} rel="noopener noreferrer" target="_blank">{fill(o.cardsSource, { date: formatDay(g.checkedOn, locale) })}</a></p>
      </>
    );
  }
  const big =
    id === "payday" ? fill(o.layers.payday.figure, { amount: money(base.payday) })
    : id === "budget" ? fill(o.layers.budget.figure, { amount: money(base.left) })
    : fill(o.layers.goals.figure, { saved: money(base.goal.saved), target: money(base.goal.target) });
  const vars: Record<string, string> = {
    income: money(SAMPLE_PERSON.income),
    goal: money(base.goal.monthly),
    pay: money(base.monthPay),
    monthly: money(base.goal.monthly),
    month: formatMonth(base.goal.lands, locale),
  };
  return (
    <>
      <p className="hero-view-big num">{big}</p>
      <ul className="list">
        {lines.map((line) => <li key={line}>{fill(line, vars)}</li>)}
      </ul>
    </>
  );
}

/**
 * The computer website hero's stack (design hand-off step 10, Dec 22, 2026). No phone anywhere: the name logo
 * folds in from the stack, large and centred (app/page.tsx), then steps aside for this five-layer stack on the right, the
 * slogan low on the left with Start and "I already use Anna" under it (shared with the phone opening).
 * Drag, scroll or the arrow keys turn the stack and fan its layers apart; each layer names its part with a sample figure for one made-up person, worked out by Anna's
 * engines. A layer opens into that tool's sample screen with "Make my own" and "Back to the stack".
 * Once someone drags, scrolls or opens it, the footage fades out to the look's own page (frames 3 and 4), and while a
 * mouse is over it the stack tilts a few degrees toward it (design step 22, item 6). It never moves on its own.
 * Reduce motion shows the stack still, with the five parts listed beside it as links (CSS picks which).
 * CSS 3D transforms only, no packages.
 */
export function OpeningHero({ o, locale, base, full }: { o: Copy; locale: Locale; base: SampleFigures; full: Promise<SampleFigures> }) {
  const [fan, setFan] = useState(0);
  const [turn, setTurn] = useState(0);
  const [view, setView] = useState<HeroLayer | null>(null);
  // Hand-off step 10: a few degrees toward the mouse, only while it's over the stack (never on its own).
  const [lean, setLean] = useState(0);
  const stack = useRef<HTMLDivElement>(null);
  // Frames 3 and 4: once the stack is in use, the footage fades out to the page (OpeningStage).
  const setLit = useOpeningLight();
  const lit = heroLit({ fan, turn, view });
  useEffect(() => setLit(lit), [lit, setLit]);
  // Design step 20: on a computer the stack, not a phone, starts tilted and settles flat as you scroll.
  useScrollSettle(stack, STACK_TILT);
  const viewTitle = useRef<HTMLHeadingElement>(null);
  const layerButtons = useRef<Partial<Record<HeroLayer, HTMLButtonElement | null>>>({});
  const drag = useRef<{ x: number; y: number; fan: number; turn: number; moved: boolean; id: number } | null>(null);
  const suppressClick = useRef(false);
  const fanRef = useRef(fan);
  fanRef.current = fan;

  // Scrolling over the stack opens it up (and closes it on the way back); once it's fully open or shut,
  // the page scrolls as usual. A native listener, because React's wheel events can't stop the page scrolling.
  useEffect(() => {
    const el = stack.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const next = wheelFan(fanRef.current, e.deltaY);
      if (next === fanRef.current) return;
      e.preventDefault();
      setFan(next);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [view]);

  useEffect(() => {
    if (view) viewTitle.current?.focus();
  }, [view]);

  const back = useCallback(() => {
    const was = view;
    setView(null);
    if (was) window.requestAnimationFrame(() => layerButtons.current[was]?.focus());
  }, [view]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const key = e.key;
    if (key === "ArrowLeft" || key === "ArrowRight") setTurn((t) => turnStep(t, key === "ArrowRight" ? 1 : -1));
    else if (key === "ArrowUp" || key === "ArrowDown") setFan((f) => fanStep(f, key === "ArrowUp" ? 1 : -1));
    else if (key === "Home") setFan(0);
    else if (key === "End") setFan(1);
    else return;
    e.preventDefault();
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, fan, turn, moved: false, id: e.pointerId };
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d && e.pointerType === "mouse") {
      const r = e.currentTarget.getBoundingClientRect();
      setLean(leanToward(e.clientX, r.left, r.width));
    }
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
    if (!d.moved) {
      d.moved = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    // Sideways turns it; up and down open and close it, so a finger can do both on a touch screen.
    setTurn(d.turn + dx * 0.5);
    setFan(clampFan(d.fan - dy / 240));
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved) {
      suppressClick.current = true;
      window.setTimeout(() => (suppressClick.current = false), 0);
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    }
  };

  const open = fan >= 0.5;
  const money = (n: number) => formatMoney(n, locale);
  const who = fill(o.sampleWho, { income: money(SAMPLE_PERSON.income) });

  return (
    <div className="hero-side">
      <div className="hero-stage" hidden={view !== null}>
        <div
          ref={stack}
          className="hero-stack"
          role="group"
          tabIndex={0}
          aria-label={plain(o.stackLabel)}
          aria-describedby="hero-hint"
          data-open={open ? "true" : undefined}
          data-fan={fan.toFixed(2)}
          data-turn={String(Math.round(turn))}
          data-lean={String(lean)}
          style={{ "--fan": fan, "--turn": turn, "--lean": lean } as CSSProperties}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={() => setLean(0)}
        >
          <ol className="hero-layers">
            {HERO_LAYERS.map((id, i) => (
              <li key={id} className="hero-layer-row" style={{ "--k": HERO_LAYERS.length - 1 - i, "--c": LAYER_FILL[id], "--e": LAYER_EDGE[id] } as CSSProperties}>
                <button
                  ref={(el) => {
                    layerButtons.current[id] = el;
                  }}
                  type="button"
                  className="hero-layer"
                  data-layer={id}
                  onFocus={(e) => {
                    if (focusFromKeys(e.currentTarget)) setFan((f) => (f < 1 ? 1 : f));
                  }}
                  onClick={(e) => {
                    if (suppressClick.current) {
                      e.preventDefault();
                      return;
                    }
                    setView(id);
                  }}
                >
                  <span className="hero-slab-box" aria-hidden="true"><span className="hero-slab" /></span>
                  <span className="hero-layer-text">
                    <span className="hero-layer-name">{o.layers[id].name}</span>{" "}
                    <span className="hero-layer-figure num"><Figure id={id} o={o} base={base} full={full} locale={locale} /></span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
        <p id="hero-hint" className="hero-hint">
          {o.hint} <span className="visually-hidden">{o.hintKeys}</span>
        </p>
      </div>
      {view && (
        <div className="hero-view" role="group" aria-labelledby="hero-view-title" onKeyDown={(e) => e.key === "Escape" && back()} data-view={view}>
          <p className="hero-view-tag">{o.sample}</p>
          <h2 id="hero-view-title" ref={viewTitle} tabIndex={-1}>{o.layers[view].name}</h2>
          <Suspense fallback={<p className="load-line wait-bar hero-view-big" />}>
            <ViewLines id={view} o={o} base={base} full={full} locale={locale} />
          </Suspense>
          <p className="figure-source"><RichText text={who} /></p>
          <div className="btn-row">
            <Link className="btn" href="/start">{o.makeMine}</Link>
            <button type="button" className="btn secondary" onClick={back}>{o.back}</button>
          </div>
        </div>
      )}
      {/* Reduce motion: the stack stands still, with the five parts listed beside it as links. */}
      <div className="hero-still">
        <BlockMark className="hero-still-mark" />
        <ul className="hero-still-list" aria-label={plain(o.stillLabel)}>
          {HERO_LAYERS.map((id) => (
            <li key={id}>
              <Link href={TOOL_HREF[id]}>
                <span className="hero-layer-name">{o.layers[id].name}</span>{" "}
                <span className="hero-layer-figure num"><Figure id={id} o={o} base={base} full={full} locale={locale} /></span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
