import { expect, type Locator, type Page } from "@playwright/test";
import { DICT, expectNoAxeProblems, plain, test, waitForSettled, watchErrors } from "./helpers";

// The website's stack story (design step 19, moment 1; Dimitri's Dec 24, 2026 reel): scrubbed to the scroll.
const t = DICT.en;
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const opacity = (el: Locator) => el.evaluate((n) => Number(getComputedStyle(n).opacity));

test("the stack story follows the scroll: the layers land as you scroll down and come apart on the way back", async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const story = page.locator("section.stack-story");
  await expect(story).toHaveAttribute("data-scrub", "true");
  await expect(story.getByRole("heading", { name: t.home.storyHeading })).toBeAttached();
  const top = await story.evaluate((n) => n.getBoundingClientRect().top + window.scrollY);
  const span = await story.evaluate((n) => (n as HTMLElement).offsetHeight - window.innerHeight);
  const goals = story.locator('[data-layer="goals"]');
  const check = story.locator('[data-layer="check"]');
  await page.evaluate((y) => window.scrollTo(0, y), top);
  await expect.poll(() => opacity(check)).toBeLessThan(0.05);
  await page.evaluate((y) => window.scrollTo(0, y), top + span);
  await expect.poll(() => opacity(goals)).toBeGreaterThan(0.95);
  await expect.poll(() => opacity(check)).toBeGreaterThan(0.95);
  await page.evaluate((y) => window.scrollTo(0, y), top);
  await expect.poll(() => opacity(goals)).toBeLessThan(0.05);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test("with Reduce motion the stack story is one still frame with every layer and its line", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const story = page.locator("section.stack-story");
  await expect(story).not.toHaveAttribute("data-scrub", "true");
  for (const id of ["check", "payday", "budget", "cards", "goals"] as const) {
    const layer = story.locator(`[data-layer="${id}"]`);
    await expect(layer).toContainText(t.home.storyLines[id]);
    expect(await opacity(layer)).toBe(1);
  }
  await story.scrollIntoViewIfNeeded();
  await expectNoAxeProblems(page);
});

// Design step 22, item 6, from hand-off step 10 (frames 3 and 4): once the computer hero's stack is in use, the
// footage fades out to the look's own page; while the mouse is over the stack, it tilts a few degrees toward it.
test("on a computer the footage fades out to the page once the stack is in use, and the stack leans toward the mouse", async ({ page }) => {
  // Six page loads in one test: the five looks each reload the page.
  test.setTimeout(90_000);
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await waitForSettled(page);
  const opening = page.locator("section.opening");
  const fade = () => opening.locator(".opening-wash").evaluate((n) => Number(getComputedStyle(n, "::after").opacity));
  await expect(opening).not.toHaveAttribute("data-lit", "true");
  expect(await fade()).toBe(0);
  await expect(opening).toHaveCSS("color", "rgb(255, 255, 255)");

  const stack = page.getByRole("group", { name: plain(t.opening.stackLabel) });
  const k = (await stack.boundingBox())!;
  const lean = async () => Number(await stack.getAttribute("data-lean"));
  // The stack sits at a slight angle, so its box's edges aren't on the stack: point well inside it.
  await page.mouse.move(k.x + k.width * 0.75, k.y + k.height / 2, { steps: 4 });
  await expect.poll(lean).toBeGreaterThan(0);
  await page.mouse.move(k.x + k.width * 0.25, k.y + k.height / 2, { steps: 4 });
  await expect.poll(lean).toBeLessThan(0);
  expect(Math.abs(await lean())).toBeLessThanOrEqual(5);
  // Leaning toward the mouse doesn't count as using the stack.
  await expect(opening).not.toHaveAttribute("data-lit", "true");

  await page.mouse.wheel(0, 200);
  await expect(opening).toHaveAttribute("data-lit", "true");
  await expect.poll(fade).toBeGreaterThan(0.95);
  const colours = () => opening.evaluate((n) => [getComputedStyle(n).color, getComputedStyle(document.body).color]);
  const [words, body] = await colours();
  expect(words).toBe(body);
  await expect(page.locator("video.opening-clip")).toHaveCount(0);
  await waitForSettled(page);
  await expectNoAxeProblems(page);

  // Shut again, the hero sits on the footage's still.
  await stack.focus();
  await page.keyboard.press("Home");
  await expect(opening).not.toHaveAttribute("data-lit", "true");
  await expect.poll(fade).toBeLessThan(0.05);
  expect(await sideways(page)).toBeLessThanOrEqual(0);

  // In each of the five looks, the faded-in page is the look's own and the words take its colours.
  for (const look of ["glass", "ice", "liquid", "night", "ember"]) {
    await page.evaluate((v) => window.localStorage.setItem("anna-look", v), look);
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-look", look);
    await waitForSettled(page);
    const s = (await stack.boundingBox())!;
    // Well inside the tilted stack, where the first part of this test already scrolls it open.
    await page.mouse.move(s.x + s.width * 0.5, s.y + s.height * 0.5, { steps: 4 });
    await page.mouse.wheel(0, 200);
    await expect(opening, look).toHaveAttribute("data-lit", "true");
    await expect.poll(fade).toBeGreaterThan(0.95);
    const [w, b] = await colours();
    expect(w, look).toBe(b);
  }
  expect(errors).toEqual([]);
});
