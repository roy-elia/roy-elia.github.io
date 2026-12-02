import { test, expect } from '@playwright/test';

test.use({ colorScheme: 'dark' });

const iris = 'video[data-screen="iris"]';
// Read the state in one page.evaluate, not through a locator: while the home page loads
// its models over the network the main thread is busy enough that each locator call
// can take 5-8 s in headless Chromium, so a poll of locator reads ran out of time
// against the live site even though the video was playing. null = no video yet.
const isPaused = page =>
  page.evaluate(selector => document.querySelector(selector)?.paused ?? null, iris);

async function scrollToIris(page) {
  await page.goto('/');
  await expect(page.locator('#intro')).toBeVisible();
  // Iris is the third project
  await page.locator('#project-3').scrollIntoViewIfNeeded();
}

test('plays only while visible', async ({ page }) => {
  await scrollToIris(page);
  await expect.poll(() => isPaused(page), { timeout: 15_000 }).toBe(false);
  await page.locator('footer').scrollIntoViewIfNeeded();
  await expect.poll(() => isPaused(page)).toBe(true);
});

test('waits until scrolled to, then resumes where it paused', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#intro')).toBeVisible();
  const project = page.locator('#project-3');
  const time = () => page.locator(iris).evaluate(v => v.currentTime);
  // Only the top of the project peeks in at the bottom edge: not reached yet
  await project.evaluate(el => {
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo(0, top - window.innerHeight * 0.92);
  });
  await page.waitForTimeout(1500);
  expect(await isPaused(page)).toBe(true);
  // Reached: centred in the window
  await project.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await expect.poll(() => isPaused(page), { timeout: 8000 }).toBe(false);
  await expect.poll(time, { timeout: 8000 }).toBeGreaterThan(1);
  // Scrolled past
  await page.locator('footer').scrollIntoViewIfNeeded();
  await expect.poll(() => isPaused(page)).toBe(true);
  const pausedAt = await time();
  // Back again: carries on from the same moment, not from the start
  await project.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await expect.poll(() => isPaused(page), { timeout: 8000 }).toBe(false);
  expect(await time()).toBeGreaterThanOrEqual(pausedAt - 0.1);
});

test('never more than two playing', async ({ page }) => {
  // About ten stops, each waiting for its videos to settle: on a loaded machine
  // a stop can take a few seconds (model load, first decode), so allow for all of them
  test.setTimeout(90_000);
  // Watch the count in the page itself, at every play event and every frame, so a
  // third video that plays for a moment between two stops still fails the test
  await page.addInitScript(() => {
    window.__maxPlaying = 0;
    // Animation frames since a video last started or stopped: a quiet spell counted in
    // frames, not ms, so a main thread busy loading the next model cannot fake one
    window.__framesSinceChange = 0;
    const count = () => {
      const playing = [...document.querySelectorAll('video[data-screen]')].filter(
        video => !video.paused
      ).length;
      window.__maxPlaying = Math.max(window.__maxPlaying, playing);
    };
    for (const type of ['play', 'pause']) {
      document.addEventListener(
        type,
        () => {
          window.__framesSinceChange = 0;
          count();
        },
        true
      );
    }
    const sample = () => {
      count();
      window.__framesSinceChange++;
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.goto('/');
  await expect(page.locator('#intro')).toBeVisible();
  // Two stops per project: the project alone, then it and the next one each half on
  // screen (the most videos that can be visible at once), down to the footer
  const stops = await page.evaluate(() => {
    const sections = [...document.querySelectorAll('section[id^="project-"]')];
    const half = window.innerHeight / 2;
    return sections.flatMap(section => {
      const top = section.getBoundingClientRect().top + window.scrollY;
      const center = top + section.offsetHeight / 2;
      return [Math.round(center - half), Math.round(top + section.offsetHeight - half)];
    });
  });
  expect(stops.length).toBeGreaterThanOrEqual(10);
  let sawPlaying = false;
  for (const y of stops) {
    await page.evaluate(top => window.scrollTo(0, top), y);
    // Settled: every model on screen has loaded, and no video has started or stopped
    // for 20 frames since (at most 4 s per stop)
    await page.evaluate(() => (window.__framesSinceChange = 0));
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const onScreen = [...document.querySelectorAll('[data-loaded]')].filter(
              model => {
                const box = model.getBoundingClientRect();
                const shown =
                  Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0);
                return shown > box.height * 0.2;
              }
            );
            if (onScreen.some(model => model.dataset.loaded !== 'true')) return false;
            return window.__framesSinceChange >= 20;
          }),
        { timeout: 4000, intervals: [100] }
      )
      .toBe(true)
      // A stop that never settles is still checked below
      .catch(() => {});
    const { playing, max } = await page.evaluate(() => ({
      playing: [...document.querySelectorAll('video[data-screen]')].filter(
        video => !video.paused
      ).length,
      max: window.__maxPlaying,
    }));
    expect(max, `most videos playing at once, by y = ${y}`).toBeLessThanOrEqual(2);
    if (playing > 0) sawPlaying = true;
  }
  // Guard against a vacuous pass: some screen must have played on the way down
  expect(sawPlaying).toBe(true);
});

test('broken video keeps the still', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  await page.route('**/media/iris.*', route => route.fulfill({ status: 404, body: '' }));
  await scrollToIris(page);
  const canvas = page.locator('#project-3 canvas');
  await expect(canvas).toBeVisible();
  await expect(page.locator('#project-3 [data-loaded="true"]')).toBeVisible();
  // Give the video time to try and fail
  await page.waitForTimeout(1500);
  expect(await isPaused(page)).toBe(true);
  await expect(canvas).toBeVisible();
  expect(errors).toEqual([]);
});

test('a failed still lets the video take over the screen', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  // Fail the full-resolution stills only; the placeholder still loads
  await page.route(
    url =>
      /demo-iris(-large)?-[^/]*\.jpg$/.test(url.pathname) &&
      !/placeholder/.test(url.pathname),
    route => route.fulfill({ status: 404, body: '' })
  );
  await scrollToIris(page);
  // This checks the fallback, not speed (the perf specs time start-up). The wait covers
  // the device's whole start-up on the suite's software GPU, which compiles the sharpened
  // screen shader on the CPU: 8 s failed on a busy machine even before that shader ran,
  // and at load 60-85 every scene on the page took ~13 s to start
  await expect(page.locator(`${iris}[data-shown="true"]`)).toHaveCount(1, {
    timeout: 60_000,
  });
  expect(errors).toEqual([]);
});
