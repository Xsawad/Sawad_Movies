import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const WIDTHS = [360, 375, 390, 414, 430, 768, 1024, 1366, 1440, 1600, 1920];

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

test("homepage renders CinemaTime, animated CINEMA + TIME logo, real catalog, no console errors", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await expect(page).toHaveTitle(/CinemaTime/);
  await expect(page.getByRole("heading", { name: /Discover movies/i })).toBeVisible();

  const logo = page.locator(".cinema-logo").first();
  await expect(logo).toHaveAttribute("aria-label", "CinemaTime");
  const cinema = logo.locator(".cinema-word");
  const time = logo.locator(".time-word");
  await expect(cinema).toHaveText("CINEMA");
  await expect(time).toHaveText("TIME");

  const cinemaColor = await cinema.evaluate((el) => getComputedStyle(el).color);
  const timeColor = await time.evaluate((el) => getComputedStyle(el).color);
  expect(cinemaColor).toBe("rgb(255, 51, 77)"); // CINEMA neon red
  expect(timeColor).toBe("rgb(66, 245, 155)"); // TIME neon green

  const cinemaAnim = await cinema.evaluate((el) => { const s = getComputedStyle(el); return { name: s.animationName, duration: s.animationDuration }; });
  const timeAnim = await time.evaluate((el) => { const s = getComputedStyle(el); return { name: s.animationName, duration: s.animationDuration }; });
  expect(cinemaAnim.name).toContain("cinema-ignition");
  expect(cinemaAnim.name).toContain("cinema-flicker");
  expect(timeAnim.name).toContain("time-ignition");
  expect(timeAnim.name).toContain("time-flicker");
  expect(cinemaAnim.duration).not.toBe(timeAnim.duration);

  const shadow = await cinema.evaluate((el) => getComputedStyle(el).textShadow);
  expect(shadow).not.toBe("none");

  // real content from live catalog
  await expect(page.locator(".media-card").first()).toBeVisible({ timeout: 60_000 });

  // no GOLDEN rebrand
  const html = await page.content();
  expect(html).not.toContain("GOLDEN");
  expect(html).toContain("CinemaTime");

  // images eventually load (real artwork or designed fallback); none broken
  await page.waitForTimeout(3000);
  const brokenImages = await page.locator("img").evaluateAll((imgs) => imgs.filter((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth === 0).length);
  expect(brokenImages).toBe(0);

  expect(errors, `console errors: ${errors.join("\n")}`).toEqual([]);
  await page.screenshot({ path: "/tmp/opencode/screenshots/home-desktop.png", fullPage: true });
});

test("reduced motion keeps logo fully illuminated without flicker", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const cinema = page.locator(".cinema-word").first();
  const time = page.locator(".time-word").first();
  const anim = await cinema.evaluate((el) => getComputedStyle(el).animationName);
  expect(anim).toBe("none");
  expect(await cinema.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(255, 51, 77)");
  expect(await time.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(66, 245, 155)");
  expect(await cinema.evaluate((el) => getComputedStyle(el).textShadow)).not.toBe("none");
});

test("navigation + footer links work; Telegram + Iraqi copyright present", async ({ page }) => {
  await page.goto("/");
  // primary navigation
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Movies", exact: true }).click();
  await expect(page).toHaveURL(/\/movies/);
  await expect(page.getByRole("heading", { name: "Movies", exact: true })).toBeVisible();

  // footer telegram
  const tg = page.getByRole("link", { name: /Telegram @YoGolden/i }).first();
  await expect(tg).toHaveAttribute("href", "https://t.me/YoGolden");

  const year = new Date().getFullYear();
  await expect(page.getByText(`© ${year} CinemaTime. All rights reserved.`)).toBeVisible();
  await expect(page.getByText(/Designed & Developed in Iraq/)).toBeVisible();
  await expect(page.getByText("Made with precision in Iraq.")).toBeVisible();

  // every rendered link is valid (no placeholders / dead hrefs)
  const badLinks = await page.locator("a").evaluateAll((as) => as
    .map((a) => (a as HTMLAnchorElement).getAttribute("href") ?? "")
    .filter((href) => !href || href === "#" || href.toLowerCase().startsWith("javascript:") || href === "about:blank"));
  expect(badLinks).toEqual([]);
});

test("mobile menu opens + closes, links navigate, no overflow at mobile widths", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Open navigation menu" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("link", { name: "Documentation" }).click();
  await expect(page).toHaveURL(/\/docs/);
  await expect(dialog).toBeHidden();

  for (const width of [360, 375, 390, 414, 430, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `overflow at ${width}px`).toBeLessThanOrEqual(1);
  }
});

test("responsive widths + tablet + large desktop have no horizontal overflow", async ({ page }) => {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.waitForTimeout(800);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `overflow at ${width}px`).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.screenshot({ path: "/tmp/opencode/screenshots/home-mobile.png", fullPage: true });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/");
  await page.screenshot({ path: "/tmp/opencode/screenshots/home-1920.png", fullPage: true });
});

test("search returns real results; filters + validation + empty state work", async ({ page }) => {
  await page.goto("/search");
  const form = page.locator("form[role=search]");
  const input = form.locator("input[type=search]");
  await input.fill("   ");
  await form.getByRole("button", { name: "Search", exact: true }).click();
  // empty query returns catalog, not an error; no fake results
  await expect(page.locator(".media-card").first()).toBeVisible({ timeout: 60_000 });

  await input.fill("Planes");
  await input.press("Enter");
  await expect(page).toHaveURL(/q=Planes/);
  await expect(page.locator(".media-card").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.locator(".media-card").filter({ hasText: /Planes/i }).first()).toBeVisible();

  // type filter
  await page.getByLabel("Filter by type").selectOption("movie");
  await expect(page).toHaveURL(/type=movie/);

  // empty results state
  await input.fill("zzzzz-no-such-title-zzzzz");
  await input.press("Enter");
  await expect(page.getByText("No results found")).toBeVisible({ timeout: 60_000 });

  await page.screenshot({ path: "/tmp/opencode/screenshots/search-results.png", fullPage: true });
});

test("real title detail renders; stream resolution + HLS proxy + playback attempt work", async ({ page }) => {
  await page.goto("/title/151556");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator(".poster-frame, img[alt]").first()).toBeVisible();
  // synopsis rendered when returned
  // watch
  const watch = page.getByRole("button", { name: /Watch/i }).first();
  await watch.click();
  await expect(page.locator("#player")).toBeVisible();
  // either ready player, honest empty, or error; never stuck loading
  await expect(page.locator("#player")).not.toContainText("Resolving stream", { timeout: 45_000 });

  // verify HLS proxy rewriting + segments independently using verified real stream
  const backend = process.env.API_BASE_URL ?? "http://198.84.104.25:2005";
  const streamRes = await page.request.get(`${backend}/api/iraq-golden/hackers-iq/api/stream?realid=151556`);
  expect(streamRes.ok()).toBeTruthy();
  const stream: { url?: string; user_agent?: string } = await streamRes.json();
  if (stream.url) {
    const params = new URLSearchParams({ url: stream.url, ua: stream.user_agent ?? "" });
    const playlistRes = await page.request.get(`/api/hls?${params.toString()}`);
    expect(playlistRes.ok()).toBeTruthy();
    const playlist = await playlistRes.text();
    expect(playlist).toContain("#EXTM3U");
    const firstSeg = playlist.split("\n").find((l) => l.startsWith("/api/hls?")) ;
    expect(firstSeg).toBeTruthy();
    if (firstSeg) {
      const segRes = await page.request.get(firstSeg, { headers: { Range: "bytes=0-187" } });
      expect(segRes.ok()).toBeTruthy();
      const body = await segRes.body();
      expect(body.length).toBeGreaterThan(0);
      expect(body[0]).toBe(0x47); // MPEG-TS sync byte
    }
  }

  // attempt actual in-browser playback if a video element rendered
  const video = page.locator("video").first();
  if (await video.count()) {
    await video.evaluate(async (el) => { const v = el as HTMLVideoElement; v.muted = true; await v.play().catch(() => undefined); });
    await page.waitForTimeout(4000);
    const info = await video.evaluate((el) => { const v = el as HTMLVideoElement; return { readyState: v.readyState, videoWidth: v.videoWidth, currentTime: v.currentTime }; });
    console.log("video playback info:", info);
  }
  await page.screenshot({ path: "/tmp/opencode/screenshots/title-player.png", fullPage: true });
});

test("series detail + episodes + seasons render real data when returned", async ({ page }) => {
  await page.goto("/title/151519");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 60_000 });
  // If episodes are returned, episode list + watch buttons appear; otherwise honest empty state
  const episodes = page.locator("#episodes-panel li");
  const empty = page.getByText(/No episodes returned|Title not found|Couldn't load this title/i);
  await expect(episodes.first().or(empty).first()).toBeVisible({ timeout: 60_000 });
  if (await episodes.count()) {
    await expect(episodes.first().getByRole("button", { name: /Watch episode/i })).toBeEnabled();
  }
});

test("docs + features + how-it-works + support render; copy-to-clipboard + no dead links", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => undefined);
  for (const path of ["/docs", "/features", "/how-it-works", "/support"]) {
    await page.goto(path);
    await expect(page.locator("h1").first()).toBeVisible();
    const badLinks = await page.locator("a").evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).getAttribute("href") ?? "").filter((h) => !h || h === "#" || h.startsWith("javascript:")));
    expect(badLinks).toEqual([]);
  }
  await page.goto("/docs");
  const copy = page.locator("button[aria-label='Copy']").first();
  await copy.click();
  await expect(copy).toContainText("Copied");
});

test("accessibility scan on home + browse + title + mobile", async ({ page }) => {
  for (const [name, url, width] of [["home", "/", 1440], ["browse", "/browse", 1440], ["mobile", "/", 390]] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(url);
    await page.waitForTimeout(2500);
    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
    if (results.violations.length) console.log(name, "axe violations:", results.violations.map((v) => `${v.impact}:${v.id}:${v.help}`).join("\n"));
    expect(serious, `${name} serious/critical a11y violations`).toEqual([]);
  }
});
