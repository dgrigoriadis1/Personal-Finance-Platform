import { expect, type Page } from "@playwright/test";
import { test } from "./helpers";
import { DICT, expectNoAxeProblems, plain, useLocale, waitForSettled, watchErrors } from "./helpers";

// Design hand-off step 10 (Dec 22, 2026): the opening screen on a phone, the computer website hero with no phone,
// and the wide app layout on an iPad held sideways. Every figure is a sample for one made-up person, worked out by
// Anna's engines (unit tests in tests/opening.test.ts); these check the screens in a real browser.

const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;
/** Puts a profile in this browser the way the app keeps it, so Home has stacks to show. */
async function seedIncome(page: Page) {
  await page.goto("/faq");
  await page.evaluate(() => window.localStorage.setItem("anna_profile_v1", JSON.stringify({ income: 70000, province: "QC" })));
}
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/**
 * The logo's fold at a given moment (Dimitri, Dec 22, 9:41 AM: "start just w the stacks and then the full name
 * populate and fold in as a fade"): pauses the logo's animations at `ms` and reads the stacked A, the block and
 * the rest of the name. `scope` picks the phone's logo or the computer hero's.
 */
async function logoAt(page: Page, scope: string, ms: number) {
  return page.evaluate(
    ([scope, ms]) => {
      const svg = document.querySelector(`${scope} .logo-fold-svg`)!;
      const running = document.getAnimations().filter((a) => {
        const t = (a.effect as KeyframeEffect | null)?.target as Element | null;
        return Boolean(t && (t === svg || svg.contains(t)));
      });
      for (const a of running) {
        a.pause();
        a.currentTime = ms;
      }
      const op = (el: Element) => Number(getComputedStyle(el).opacity);
      const frames = [...svg.querySelectorAll(".lockup-frame")];
      return { running: running.length, a: op(frames[0]), block: op(frames[3]), rest: op(svg.querySelector(".brand-rest")!) };
    },
    [scope, ms] as const,
  );
}

for (const locale of ["en", "fr"] as const) {
  const t = DICT[locale];
  const o = t.opening;

  test.describe(`first screen (${locale})`, () => {
    test.beforeEach(async ({ context, baseURL }) => {
      await useLocale(context, locale, baseURL!);
    });

    test("on a phone: the white logo, the phone, the slogan, then Start; Start works at once", async ({ page }) => {
      const errors = watchErrors(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/");
      const logo = page.locator(".opening-logo");
      const device = page.locator(".opening-device");
      const slogan = page.getByRole("heading", { level: 1, name: t.brand.slogan });
      const start = page.getByRole("link", { name: o.start, exact: true });
      await expect(logo).toBeVisible();
      await expect(device).toBeVisible();
      await expect(slogan).toBeVisible();
      await expect(start).toBeVisible();
      await expect(page.getByRole("link", { name: plain(o.signIn), exact: true })).toHaveAttribute("href", "/sign-in");
      // No computer hero on a phone.
      await expect(page.locator(".hero-side")).toBeHidden();

      // Top to bottom: logo (about 60% of the screen's width), phone, slogan, Start; Start clear of the floating pill.
      // Measured once the intro (the fold and the phone gliding up into place) has finished.
      await waitForSettled(page);
      const [l, d, s, st, pill] = [await box(page, ".opening-logo-svg"), await box(page, ".opening-device"), await slogan.boundingBox(), await start.boundingBox(), await box(page, ".tab-pill-bar")];
      expect(Math.abs(l.width - 0.6 * 390)).toBeLessThanOrEqual(2);
      expect(st!.y + st!.height).toBeLessThanOrEqual(844);
      expect(l.y + l.height).toBeLessThanOrEqual(d.y);
      expect(d.y + d.height).toBeLessThanOrEqual(s!.y);
      expect(s!.y + s!.height).toBeLessThanOrEqual(st!.y);
      expect(st!.y + st!.height).toBeLessThanOrEqual(pill.y);

      // The phone screen is never under the wash: what's drawn at its centre is the phone itself.
      const onTop = await page.evaluate(([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest(".opening-device")), [d.x + d.width / 2, d.y + d.height / 2]);
      expect(onTop).toBe(true);
      await expect(device).toHaveAttribute("data-screen", "payday");
      await expect(device.locator('[data-page="payday"]')).toBeVisible();
      await expectNoAxeProblems(page);
      expect(await sideways(page)).toBeLessThanOrEqual(0);

      await start.click();
      await expect(page).toHaveURL(/\/start$/);
      expect(errors).toEqual([]);
    });

    test("the logo starts as the stack alone, then the name fades and folds in, on the phone and on the computer", async ({ page }) => {
      for (const [width, height, scope] of [[390, 844, ".opening-logo"], [1280, 800, ".hero-name"]] as const) {
        await page.setViewportSize({ width, height });
        await page.goto("/");
        const start = await logoAt(page, scope, 0);
        expect(start.running, scope).toBeGreaterThan(0);
        expect(start, scope).toMatchObject({ a: 0, block: 1, rest: 0 });
        const end = await logoAt(page, scope, 900);
        expect(end, scope).toMatchObject({ a: 1, block: 0, rest: 1 });
      }
    });

    test("one background, the same still, loop and wash, behind the phone opening and the computer hero", async ({ page }) => {
      for (const [width, height, shape] of [[390, 844, "phone-portrait-720x1280"], [1280, 800, "wide-1280x720"]] as const) {
        await page.setViewportSize({ width, height });
        await page.goto("/");
        const backdrop = page.locator(".opening > .opening-backdrop");
        await expect(backdrop, `${width}`).toHaveCount(1);
        await expect(backdrop).toBeVisible();
        await expect(backdrop.locator(".opening-wash")).toBeVisible();
        // The still shows first, upright or wide to fit the screen.
        const poster = backdrop.locator("img.opening-poster");
        await expect(poster).toBeVisible();
        expect(await poster.evaluate((img: HTMLImageElement) => img.currentSrc)).toContain(`opening-poster-${shape}`);
        await expect(page.locator(".opening")).toHaveCSS("color", "rgb(255, 255, 255)");

        // Then the loop: muted, inline, looped, with the still as its poster, never with sound.
        const video = page.locator("video.opening-clip");
        await expect(video).toHaveCount(1, { timeout: 8000 });
        const v = await video.evaluate((el: HTMLVideoElement) => ({ src: el.getAttribute("src"), muted: el.muted, mutedAttr: el.hasAttribute("muted"), inline: el.hasAttribute("playsinline"), loop: el.loop, autoplay: el.autoplay, poster: el.getAttribute("poster"), controls: el.controls }));
        expect(v).toMatchObject({ muted: true, mutedAttr: true, inline: true, loop: true, autoplay: true, controls: false });
        expect(v.src).toContain(`opening-loop-${shape}.mp4`);
        expect(v.poster).toContain(`opening-poster-${shape}.jpg`);
        await expect(backdrop).toHaveAttribute("aria-hidden", "true");
      }
      // The phone screen itself stays clear of the wash.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/");
      await expect(page.locator(".opening-screen")).toHaveCSS("background-color", "rgb(255, 255, 255)");
    });

    test("motion budget: one thing moves on its own at a time; the phone screen changes on the footage's cuts, or the phone hovers where it can't play", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/");
      const opening = page.locator(".opening");
      const device = page.locator(".opening-device");
      await expect(opening).toHaveAttribute("data-motion", "intro");
      await expect(device).toHaveAttribute("data-screen", "payday");
      // After the intro, either the footage plays (and the screen follows its cuts) or it can't (and the phone hovers).
      await expect(opening).toHaveAttribute("data-motion", /^(footage|hover)$/, { timeout: 10000 });
      const motion = await opening.getAttribute("data-motion");
      /** Animations running on their own inside the first screen, by what they move. */
      const running = () =>
        page.evaluate(() =>
          document
            .getAnimations()
            .filter((a) => a.playState === "running" && (a.effect as KeyframeEffect | null)?.getTiming().iterations === Infinity)
            .map((a) => (a.effect as KeyframeEffect).target as Element | null)
            .filter((el): el is Element => Boolean(el?.closest(".opening")))
            .map((el) => el.getAttribute("class")),
        );
      if (motion === "footage") {
        await expect(device).toHaveAttribute("data-screen", "check", { timeout: 6000 });
        await expect(device.locator('[data-page="check"] .opening-screen-big')).toContainText("$");
        expect(await running()).toEqual([]);
      } else {
        await page.waitForTimeout(3200);
        await expect(device).toHaveAttribute("data-screen", "payday");
        expect(await running()).toEqual(["opening-device"]);
      }
      // A tap anywhere stops it on the still.
      await page.mouse.click(5, 5);
      await expect(opening).toHaveAttribute("data-motion", "none");
      await expect(page.locator("video")).toHaveCount(0);
      expect(await running()).toEqual([]);

      // On a computer nothing in the hero moves by itself: the stack waits for a drag, a scroll or an arrow key.
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/");
      await expect(opening).toHaveAttribute("data-motion", /^(footage|none)$/, { timeout: 10000 });
      const stack = page.getByRole("group", { name: plain(o.stackLabel) });
      const turn = await stack.getAttribute("data-turn");
      await page.waitForTimeout(1500);
      await expect(stack).toHaveAttribute("data-turn", turn!);
      await expect(stack).toHaveAttribute("data-fan", "0.00");
      expect(await running()).toEqual([]);
    });

    test("the website hero's top bar is a slim glass pill: the logo, at most four links and Sign in", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/");
      const nav = page.locator(".site-header .nav-list");
      const links = nav.locator("a:visible");
      const names = (await links.allInnerTexts()).map((x) => x.trim());
      expect(names).toContain(t.nav.signIn);
      expect(names.filter((n) => n !== t.nav.signIn).length).toBeLessThanOrEqual(4);
      await expect(page.locator(".site-header .logo")).toBeVisible();
      const row = page.locator(".site-header .header-row");
      const radius = Number.parseFloat(await row.evaluate((el) => getComputedStyle(el).borderTopLeftRadius));
      expect(radius).toBeGreaterThanOrEqual(((await row.boundingBox())!.height / 2) - 1);
      // Every other page keeps the full menu.
      await page.goto("/faq");
      expect(await page.locator(".site-header .nav-list a:visible").count()).toBeGreaterThan(5);
    });

    test("Reduce motion and data saver keep one still, the phone on Payday", async ({ page, context }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      await page.waitForTimeout(3600);
      const device = page.locator(".opening-device");
      await expect(device).toHaveAttribute("data-screen", "payday");
      await expect(device.locator('[data-page="check"]')).toBeHidden();
      await expect(page.locator("video")).toHaveCount(0);
      await expect(page.locator("img.opening-poster")).toBeVisible();
      await expect(page.locator(".opening")).toHaveAttribute("data-motion", "none");
      // The full name at once, nothing moving.
      expect(await logoAt(page, ".opening-logo", 0)).toMatchObject({ running: 0, a: 1, block: 0, rest: 1 });
      await expectNoAxeProblems(page);

      // Data saver, with motion allowed: still one still.
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await context.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true }));
      await page.goto("/");
      await page.waitForTimeout(3600);
      await expect(device).toHaveAttribute("data-screen", "payday");
      await expect(page.locator("video")).toHaveCount(0);
      await expect(page.locator("img.opening-poster")).toBeVisible();
      await expect(page.locator(".opening")).toHaveAttribute("data-motion", "none");
    });

    test("on a computer: no phone; the slogan low on the left at 56 px; arrow keys, drag and scroll turn and open the stack", async ({ page }) => {
      const errors = watchErrors(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/");
      await expect(page.locator(".opening-device")).toBeHidden();
      const slogan = page.getByRole("heading", { level: 1, name: t.brand.slogan });
      await expect(slogan).toHaveCSS("font-size", "56px");
      await expect(page.getByRole("link", { name: o.start, exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: plain(o.signIn), exact: true })).toBeVisible();
      const stack = page.getByRole("group", { name: plain(o.stackLabel) });
      await expect(stack).toBeVisible();
      await expect(page.getByText(o.hint)).toBeVisible();
      await waitForSettled(page);
      const [s, k] = [await slogan.boundingBox(), await stack.boundingBox()];
      expect(s!.x + s!.width).toBeLessThanOrEqual(k!.x + 1);

      // Scroll over the stack opens it up; the page stays put until it's fully open.
      await expect(stack).toHaveAttribute("data-fan", "0.00");
      await page.mouse.move(k!.x + k!.width / 4, k!.y + k!.height - 40);
      await page.mouse.wheel(0, 200);
      await expect(stack).toHaveAttribute("data-fan", "0.50");
      expect(await page.evaluate(() => window.scrollY)).toBe(0);

      // Drag turns it.
      await page.mouse.down();
      await page.mouse.move(k!.x + k!.width / 4 + 90, k!.y + k!.height - 40, { steps: 6 });
      await page.mouse.up();
      await expect(stack).not.toHaveAttribute("data-turn", "0");

      // Arrow keys: up opens, right turns.
      await stack.focus();
      await page.keyboard.press("Home");
      await expect(stack).toHaveAttribute("data-fan", "0.00");
      for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowUp");
      await expect(stack).toHaveAttribute("data-fan", "1.00");
      const before = Number(await stack.getAttribute("data-turn"));
      await page.keyboard.press("ArrowRight");
      await expect(stack).toHaveAttribute("data-turn", String(((before + 15 + 540) % 360) - 180));

      // Each layer names its part with a sample figure.
      for (const id of ["check", "payday", "budget", "cards", "goals"] as const) {
        await expect(stack.getByRole("button", { name: new RegExp(`^${o.layers[id].name}`) })).toBeVisible();
      }
      await expect(stack.getByRole("button", { name: new RegExp(`^${o.layers.payday.name}`) })).toContainText("$");
      await waitForSettled(page);
      await expectNoAxeProblems(page);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });

    test("on a computer a layer opens its sample view, with Make my own and Back to the stack", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/");
      const stack = page.getByRole("group", { name: plain(o.stackLabel) });
      await stack.focus();
      await page.keyboard.press("End");
      const layer = stack.getByRole("button", { name: new RegExp(`^${o.layers.budget.name}`) });
      await layer.focus();
      await page.keyboard.press("Enter");
      const title = page.getByRole("heading", { level: 2, name: o.layers.budget.name, exact: true });
      await expect(title).toBeFocused();
      await expect(page.locator(".hero-view-tag")).toHaveText(o.sample);
      await expect(page.getByRole("link", { name: o.makeMine, exact: true })).toHaveAttribute("href", "/start");
      await expect(stack).toBeHidden();
      await waitForSettled(page);
      await expectNoAxeProblems(page);
      await page.getByRole("button", { name: o.back, exact: true }).click();
      await expect(stack).toBeVisible();
      await expect(layer).toBeFocused();

      // Escape goes back too.
      await page.keyboard.press("Enter");
      await expect(title).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(layer).toBeFocused();
    });

    // Button sweep, Dec 26: at 1440 x 900 the shut stack's lower layers and the page search's results didn't take clicks.
    test("on a computer at 1440 x 900, a click on a shut lower layer opens that layer, and search results take clicks", async ({ page }) => {
      const errors = watchErrors(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const stack = page.getByRole("group", { name: plain(o.stackLabel) });
      // Each name is the part, then its sample figure, which depends on the day, so the name is matched from its start.
      for (const id of ["payday", "goals"] as const) {
        await page.goto("/");
        await waitForSettled(page);
        await expect(stack).toHaveAttribute("data-fan", "0.00");
        await stack.getByRole("button", { name: new RegExp(`^${escape(o.layers[id].name)} `) }).click();
        await expect(page.locator(".hero-view")).toHaveAttribute("data-view", id);
        await expect(page.getByRole("heading", { level: 2, name: o.layers[id].name, exact: true })).toBeFocused();
      }

      // Dashboard and Questions and answers are links on the page behind too; the dialog's own take the click.
      for (const [name, path] of [[t.nav.dashboard, "/dashboard"], [t.nav.faq, "/faq"]] as const) {
        await page.goto("/");
        await waitForSettled(page);
        await page.getByRole("button", { name: t.nav.search, exact: true }).click();
        const dialog = page.getByRole("dialog", { name: t.nav.search });
        await expect(dialog).toBeVisible();
        await dialog.getByRole("link", { name, exact: true }).click();
        await expect(page).toHaveURL(new RegExp(`${path}$`));
      }
      expect(errors).toEqual([]);
    });

    test("on a computer with Reduce motion: the stack stands still, the five parts listed beside it as links", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      await expect(page.getByRole("group", { name: plain(o.stackLabel) })).toBeHidden();
      // The full name shows at once, still, above the words.
      await expect(page.locator(".hero-name")).toBeVisible();
      expect(await logoAt(page, ".hero-name", 0)).toMatchObject({ running: 0, a: 1, block: 0, rest: 1 });
      const list = page.getByRole("list", { name: plain(o.stillLabel) });
      await expect(list).toBeVisible();
      await expect(list.getByRole("link")).toHaveCount(5);
      await expect(list.getByRole("link", { name: new RegExp(`^${o.layers.cards.name}`) })).toHaveAttribute("href", "/tools/credit-cards");
      await expectNoAxeProblems(page);
    });

    test("no sideways scroll at 320 px, on the first screen and Home", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      for (const path of ["/", "/dashboard"]) {
        await page.goto(path);
        expect(await sideways(page), path).toBeLessThanOrEqual(0);
      }
      await expect(page.locator(".stacks-index")).toBeHidden();
    });
  });

  test.describe(`iPad held sideways (${locale})`, () => {
    test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });
    test.beforeEach(async ({ context, baseURL }) => {
      await useLocale(context, locale, baseURL!);
    });

    test("Home lists the stacks on the left and opens the tapped one on the right, with the pill centred and 420 px wide", async ({ page }) => {
      const errors = watchErrors(page);
      await seedIncome(page);
      await page.goto("/dashboard");
      expect(await page.evaluate(() => window.matchMedia("(pointer: coarse)").matches)).toBe(true);
      const bar = page.locator(".tab-pill-bar");
      await expect(bar).toBeVisible();
      const b = (await bar.boundingBox())!;
      expect(Math.round(b.width)).toBe(420);
      expect(Math.abs(b.x + b.width / 2 - 590)).toBeLessThanOrEqual(1);
      expect(820 - (b.y + b.height)).toBeGreaterThanOrEqual(23);

      const list = page.getByRole("list", { name: t.stacks.pick });
      await expect(list).toBeVisible();
      expect(Math.round((await list.boundingBox())!.width)).toBe(360);
      const items = list.getByRole("button");
      expect(await items.count()).toBeGreaterThan(1);
      await expect(items.first()).toHaveAttribute("aria-pressed", "true");
      const stacks = page.locator(".stacks > .stack");
      await expect(stacks.filter({ visible: true })).toHaveCount(1);
      const second = await items.nth(1).getAttribute("aria-controls");
      await items.nth(1).tap();
      await expect(items.nth(1)).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(`#${second}`)).toBeVisible();
      await expect(stacks.filter({ visible: true })).toHaveCount(1);
      // Wider than a phone, so the list sits left of the open stack.
      expect((await list.boundingBox())!.x + 360).toBeLessThanOrEqual((await page.locator(`#${second}`).boundingBox())!.x);
      await expectNoAxeProblems(page);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });

    test("the first screen is the computer hero, with no phone", async ({ page }) => {
      await page.goto("/");
      await expect(page.locator(".opening-device")).toBeHidden();
      await expect(page.getByRole("group", { name: plain(o.stackLabel) })).toBeVisible();
      expect(await sideways(page)).toBeLessThanOrEqual(0);
    });
  });

  test.describe(`iPad upright (${locale})`, () => {
    test.use({ viewport: { width: 834, height: 1194 }, hasTouch: true, isMobile: true });
    test.beforeEach(async ({ context, baseURL }) => {
      await useLocale(context, locale, baseURL!);
    });

    test("keeps the phone layout with wider margins", async ({ page }) => {
      await page.goto("/");
      await expect(page.locator(".opening-device")).toBeVisible();
      await expect(page.locator(".tab-pill-bar")).toBeVisible();
      await seedIncome(page);
      await page.goto("/dashboard");
      await expect(page.locator(".stacks-index")).toBeHidden();
      await expect(page.locator("main .wrap")).toHaveCSS("padding-left", "32px");
      expect(await sideways(page)).toBeLessThanOrEqual(0);
    });
  });
}
