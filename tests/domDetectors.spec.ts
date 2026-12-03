import { expect, test } from '@playwright/test';
import { auditConfig } from '../config/auditConfig';
import {
  detectDomDefects,
  detectFormRowAlignmentDefects,
  detectReloadShiftDefects,
  detectShiftDefects
} from '../utils/domDetectors';

test.describe.configure({ mode: 'serial' });

test('detects human-visible server-rendered position changes between loads', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  let requestCount = 0;
  await page.route('https://shift.test/menu', async (route) => {
    requestCount += 1;
    const margin = requestCount % 2 === 1 ? 0 : 70;
    await route.fulfill({
      contentType: 'text/html',
      body: `<ul><li style="margin-left:${margin}px"><a href="/menu">Moving menu item</a></li></ul>`
    });
  });
  await page.goto('https://shift.test/menu');

  const defects = await detectReloadShiftDefects(page);

  expect(defects).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'Content Shift' })]));
  expect(defects.find((item) => item.type === 'Content Shift')?.details).toMatchObject({
    assertion: 'human-visible reload position stability',
    decision: 'CRITICAL',
    pixelMovement: 70
  });
});

test('ignores barely noticeable reload movement in human vision mode', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  let requestCount = 0;
  await page.route('https://shift.test/small-menu', async (route) => {
    requestCount += 1;
    const margin = requestCount % 2 === 1 ? 0 : 25;
    await route.fulfill({
      contentType: 'text/html',
      body: `<ul><li style="margin-left:${margin}px"><a href="/menu">Small moving menu item</a></li></ul>`
    });
  });
  await page.goto('https://shift.test/small-menu');

  const defects = await detectReloadShiftDefects(page);

  expect(defects.filter((item) => item.type.includes('Shift'))).toHaveLength(0);
});

test('strict mode preserves legacy reload sensitivity', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const originalMode = auditConfig.layoutShift.mode;
  auditConfig.layoutShift.mode = 'strict';
  try {
    let requestCount = 0;
    await page.route('https://shift.test/strict-menu', async (route) => {
      requestCount += 1;
      const margin = requestCount % 2 === 1 ? 0 : 3;
      await route.fulfill({
        contentType: 'text/html',
        body: `<ul><li style="margin-left:${margin}px"><a href="/menu">Strict moving menu item</a></li></ul>`
      });
    });
    await page.goto('https://shift.test/strict-menu');

    const defects = await detectReloadShiftDefects(page);

    expect(defects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'Content Shift',
          details: expect.objectContaining({
            assertion: 'reload position stability',
            layoutShiftMode: 'strict'
          })
        })
      ])
    );
  } finally {
    auditConfig.layoutShift.mode = originalMode;
  }
});

test('reports persistent human-visible in-load movement with importance evidence', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const originalStabilityWindow = auditConfig.layoutShift.stabilityWindowMs;
  const originalPersistence = auditConfig.layoutShift.persistenceMs;
  auditConfig.layoutShift.stabilityWindowMs = 50;
  auditConfig.layoutShift.persistenceMs = 900;
  try {
    await page.setContent(`
      <style>
        #hero { position:absolute; left:20px; top:20px; width:260px; height:60px; }
      </style>
      <section id="hero"><button>Get started</button></section>
      <script>
        setTimeout(() => { document.querySelector('#hero').style.top = '70px'; }, 600);
      </script>
    `);

    const defects = await detectShiftDefects(page);

    expect(defects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'Layout Shift',
          selector: '#hero',
          severity: 'Critical',
          details: expect.objectContaining({
            assertion: 'human-visible post-load layout stability',
            importanceCategory: 'hero',
            pixelMovement: 50,
            decision: 'CRITICAL'
          })
        })
      ])
    );
  } finally {
    auditConfig.layoutShift.stabilityWindowMs = originalStabilityWindow;
    auditConfig.layoutShift.persistenceMs = originalPersistence;
  }
});

test('detects and identifies the control and image when a corner image obstructs a control', async ({
  page
}) => {
  await page.setContent(`
    <style>
      select { position:absolute; top:90px; left:50%; transform:translateX(-50%); width:calc(100% - 54px); max-width:970px; height:21px; }
      img { position:fixed; right:0; top:0; width:100px; height:100px; }
    </style>
    <select id="dropdown" aria-label="Example"><option>Example</option></select>
    <img id="corner-ribbon" alt="Corner ribbon" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100'%3E%3Crect width='100' height='100' fill='green'/%3E%3C/svg%3E">
  `);

  await page.setViewportSize({ width: 1024, height: 1366 });
  const portrait = await detectDomDefects(page);
  const overlap = portrait.find((item) => item.type === 'Element Overlap');
  expect(overlap?.selector).toBe('#dropdown');
  expect(overlap?.details).toMatchObject({
    occludedSelector: '#dropdown',
    occludingSelector: '#corner-ribbon',
    imageObstructsControl: true
  });
  expect(await page.locator(overlap?.selector ?? '').count()).toBe(1);
  expect(await page.locator(String(overlap?.details.occludingSelector)).count()).toBe(1);
  expect(portrait).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: 'Element Overlap',
        selector: expect.stringContaining('#dropdown'),
        details: expect.objectContaining({
          occludedSelector: '#dropdown',
          criticalEdgeBlocked: true,
          persistenceSamples: 3
        })
      })
    ])
  );

  await page.setViewportSize({ width: 1366, height: 1024 });
  const landscape = await detectDomDefects(page);
  expect(landscape.filter((item) => item.type === 'Element Overlap')).toHaveLength(0);
});

test('ignores a small edge overlap that does not block the control center', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(`
    <style>
      #occluder { position:absolute; left:771px; top:59px; width:87px; height:109px; z-index:2; }
      #target { position:absolute; left:744px; top:71px; width:38px; height:17px; }
    </style>
    <a id="occluder" href="/menu">Menu entry</a>
    <a id="target" href="/article">Article link</a>
  `);

  const defects = await detectDomDefects(page);

  expect(defects.filter((item) => item.type === 'Element Overlap')).toHaveLength(0);
});

test('reports a fixed accessibility iframe blocking a substantial part of a header CTA', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(`
    <style>
      body { margin:0; }
      header { position:relative; height:80px; }
      #free-trial { position:absolute; right:20px; top:10px; width:160px; height:54px; }
      #accessibility-widget { position:fixed; right:8px; top:5px; width:80px; height:64px; border:0; z-index:1000; }
    </style>
    <header><button id="free-trial">Free Trial</button></header>
    <iframe id="accessibility-widget" title="Accessibility options" srcdoc="<html><body></body></html>"></iframe>
  `);

  const defects = await detectDomDefects(page);
  const overlap = defects.find((item) => item.type === 'Element Overlap');

  expect(overlap).toMatchObject({
    selector: '#free-trial',
    details: {
      occludedSelector: '#free-trial',
      occludingSelector: '#accessibility-widget',
      centerBlocked: false
    }
  });
  expect(Number(overlap?.details.occludedCoverage)).toBeGreaterThanOrEqual(0.25);
});

test('does not report adjacent inline links as overlapping when their bounding boxes span multiple lines', async ({
  page
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(`
    <p style="position:relative; width:420px; margin:0;">
      <a id="wrapped">Top<br><br>Bottom</a>
      <a id="following" style="position:absolute; left:5px; top:18px;">Next link</a>
    </p>
  `);

  const inlineGeometry = await page.evaluate(() => {
    const wrapped = document.querySelector('#wrapped')!;
    const following = document.querySelector('#following')!;
    const wrappedBox = wrapped.getBoundingClientRect();
    const followingBox = following.getBoundingClientRect();
    const fragmentIntersections = Array.from(wrapped.getClientRects()).some((wrappedFragment) =>
      Array.from(following.getClientRects()).some(
        (followingFragment) =>
          wrappedFragment.right > followingFragment.left &&
          wrappedFragment.left < followingFragment.right &&
          wrappedFragment.bottom > followingFragment.top &&
          wrappedFragment.top < followingFragment.bottom
      )
    );
    return {
      boxesOverlap:
        wrappedBox.right > followingBox.left &&
        wrappedBox.left < followingBox.right &&
        wrappedBox.bottom > followingBox.top &&
        wrappedBox.top < followingBox.bottom,
      fragmentIntersections
    };
  });
  expect(inlineGeometry).toEqual({ boxesOverlap: true, fragmentIntersections: false });

  const defects = await detectDomDefects(page);

  expect(defects.filter((item) => item.type === 'Element Overlap')).toHaveLength(0);
});

test('generates unique selectors for deeply nested elements and duplicate ids', async ({ page }) => {
  await page.setContent(`
    <main>
      <div><div><div><div><div><div><div><div>
        <section id="duplicate" class="feature-card" style="width:420px;height:220px;border:1px solid #bbb;"></section>
        <section id="duplicate" class="feature-card" style="width:420px;height:220px;border:1px solid #bbb;"></section>
      </div></div></div></div></div></div></div></div>
    </main>
  `);

  const defects = await detectDomDefects(page);
  const cards = defects.filter((item) => item.type === 'Empty Container');

  expect(cards).toHaveLength(2);
  for (const defect of cards) {
    const match = await page.evaluate((selector) => {
      const elements = document.querySelectorAll(selector);
      return {
        count: elements.length,
        className: elements[0]?.getAttribute('class'),
        id: elements[0]?.getAttribute('id')
      };
    }, defect.selector);
    expect(match).toEqual({ count: 1, className: 'feature-card', id: 'duplicate' });
  }
  expect(new Set(cards.map((item) => item.selector)).size).toBe(2);
});

test('does not report content that scrolls underneath a higher sticky header', async ({ page }) => {
  await page.setContent(`
    <style>
      body { margin:0; min-height:1800px; }
      header { position:fixed; z-index:10; inset:0 0 auto; height:80px; background:white; }
      #logo { position:absolute; left:40px; top:10px; width:280px; height:60px; }
      #portrait { position:absolute; left:40px; top:0; width:420px; height:480px; }
    </style>
    <header><a id="logo" href="/"><span>Company logo</span></a></header>
    <main><img id="portrait" alt="Team member" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='420' height='480'%3E%3Crect width='420' height='480' fill='navy'/%3E%3C/svg%3E"></main>
  `);

  const defects = await detectDomDefects(page);

  expect(defects.filter((item) => item.type === 'Element Overlap')).toHaveLength(0);
});

test('does not report hidden offscreen contact drawers as visible defects', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(`
    <style>
      body { margin:0; min-height:1200px; overflow-x:hidden; }
      aside { position:fixed; left:-430px; top:120px; width:400px; background:white; }
      .tab { position:fixed; left:0; top:220px; width:58px; height:190px; background:#b91c1c; color:white; }
      input, textarea { display:block; width:370px; height:40px; margin:12px; }
      .message { width:400px; height:125px; }
    </style>
    <button class="tab">Contact Us</button>
    <aside aria-label="Contact drawer">
      <form>
        <input id="fullname" placeholder="Name">
        <input id="email" placeholder="Email">
        <input id="phone" placeholder="Phone">
        <div class="message"></div>
      </form>
    </aside>
    <main><h1>Visible page content</h1><p>The drawer is closed and should not be audited as visible page damage.</p></main>
  `);

  const defects = await detectDomDefects(page);

  expect(defects.filter((item) => item.type === 'Off-screen Content')).toHaveLength(0);
  expect(defects.filter((item) => item.type === 'Empty Container')).toHaveLength(0);
});

test('does not report animated reveal placeholders as empty containers', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(`
    <style>
      #workflow-visual { width:100%; height:360px; transition:opacity 800ms ease, transform 800ms ease; }
      .reveal-motion { transform:translateY(28px); will-change:transform, opacity; background:linear-gradient(#eef, #fff); }
    </style>
    <main>
      <section id="workflow-visual" class="workflow reveal-motion" data-aos="fade-up"></section>
      <section><h2>Next content</h2><p>The following section is visible.</p></section>
    </main>
  `);

  const defects = await detectDomDefects(page);

  expect(defects.filter((item) => item.type === 'Empty Container')).toHaveLength(0);
});

test('reports a named empty content card that would look broken to a manual tester', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(`
    <main>
      <section id="feature-card" class="feature-card" style="width:420px;height:220px;border:1px solid #bbb;box-shadow:0 2px 6px #ddd;"></section>
    </main>
  `);

  const defects = await detectDomDefects(page);

  expect(defects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: 'Empty Container',
        selector: '#feature-card',
        severity: 'Medium',
        details: expect.objectContaining({
          width: 422,
          height: 222
        })
      })
    ])
  );
});

test('reports large blank whitespace after the footer', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(`
    <style>
      body { margin:0; min-height:1000px; }
      main { height:260px; }
      footer { height:180px; background:#790814; color:white; }
    </style>
    <main><h1>Transparency in Coverage Rule</h1></main>
    <footer>Footer links</footer>
  `);

  const defects = await detectDomDefects(page);

  expect(defects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: 'Excessive Page-End Whitespace',
        selector: 'body > footer:nth-of-type(1)',
        severity: 'High',
        details: expect.objectContaining({
          trailingWhitespace: 560
        })
      })
    ])
  );
});

test('does not report a fixed control overlapping empty footer background as an obstruction', async ({
  page
}) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.setContent(`
    <style>
      body { margin:0; min-height:1300px; }
      main { height:600px; }
      footer { position:relative; height:260px; background:#eee; }
      #floating { position:fixed; bottom:8px; right:8px; width:44px; height:44px; z-index:10; }
    </style>
    <main><p>Page content</p></main>
    <footer><div style="height:150px"></div><p>© Example</p></footer>
    <button id="floating">Chat</button>
  `);
  await page.evaluate(() => window.scrollTo(0, 0));
  const defects = await detectDomDefects(page);
  expect(defects.filter((item) => item.type === 'Footer Obstruction')).toHaveLength(0);
});

test('reports a fixed control when hit testing proves it covers footer text', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.setContent(`
    <style>
      body { margin:0; }
      main { height:600px; }
      footer { position:relative; height:260px; background:#eee; }
      #floating { position:fixed; bottom:0; left:0; width:180px; height:60px; z-index:10; }
    </style>
    <main><p>Page content</p></main>
    <footer><a id="footer-link" style="position:absolute;bottom:8px;left:8px;width:200px;height:40px" href="/privacy">Important footer links and copyright</a></footer>
    <button id="floating">Floating action</button>
  `);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const defects = await detectDomDefects(page);
  expect(defects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: 'Footer Obstruction',
        selector: '#floating',
        details: expect.objectContaining({ hitTested: true, hidesFooterContent: true })
      })
    ])
  );
});

test('does not report a normal sticky header as footer obstruction', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.setContent(`
    <style>
      body { margin:0; }
      header { position:sticky; top:0; height:72px; background:#fff; z-index:10; }
      main { min-height:1200px; }
      footer { height:220px; background:#222; color:#fff; }
    </style>
    <header><a href="/">Logo</a></header>
    <main><h1>About</h1><p>Content</p></main>
    <footer>Footer content</footer>
  `);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

  const defects = await detectDomDefects(page);

  expect(defects.filter((item) => item.type === 'Footer Obstruction')).toHaveLength(0);
});

test('does not report fixed header links against a contentinfo wrapper that includes pre-footer content', async ({
  page
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(`
    <style>
      body { margin:0; }
      #header-outer { position:fixed; top:0; left:0; right:0; height:80px; z-index:10; background:white; }
      main { height:600px; }
      [role="contentinfo"] { height:900px; }
      .before-footer { height:300px; }
      footer { height:600px; }
    </style>
    <div id="header-outer">
      <header><nav><a href="/about">About</a><a href="/contact">Contact</a></nav></header>
    </div>
    <main>Page content</main>
    <div role="contentinfo">
      <section class="before-footer"><h1>Questions? Connect with us.</h1></section>
      <footer><a href="/privacy">Privacy</a></footer>
    </div>
  `);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

  const defects = await detectDomDefects(page);

  expect(defects.filter((item) => item.type === 'Footer Obstruction')).toHaveLength(0);
});

test('reports an independent fixed control that overlaps footer content', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(`
    <style>
      body { margin:0; }
      main { height:600px; }
      footer { position:relative; height:260px; }
      footer a { position:absolute; left:20px; bottom:10px; width:160px; height:40px; }
      #floating-control { position:fixed; left:20px; bottom:0; width:160px; height:50px; z-index:10; }
    </style>
    <main>Page content</main>
    <footer><a id="footer-link" href="/privacy">Privacy</a></footer>
    <button id="floating-control">Help</button>
  `);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

  const defects = await detectDomDefects(page);

  expect(defects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: 'Footer Obstruction',
        selector: '#floating-control'
      })
    ])
  );
});

test('reports only partially visible content that is actually cut off', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(`
    <style>
      body { margin:0; overflow-x:hidden; }
      #cta { position:absolute; left:-90px; top:80px; width:180px; height:48px; }
    </style>
    <button id="cta">Partially hidden CTA</button>
  `);

  const defects = await detectDomDefects(page);

  expect(defects).toEqual(
    expect.arrayContaining([expect.objectContaining({ type: 'Off-screen Content', selector: '#cta' })])
  );
});

test('does not report DOM overflow when users cannot horizontally scroll', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(`
    <style>
      body { margin:0; overflow-x:hidden; }
      #decor { position:absolute; left:1400px; top:40px; width:300px; height:120px; background:#eee; }
    </style>
    <main><h1>Rendered content is fine</h1><p>No visible customer-facing overflow exists.</p></main>
    <div id="decor" aria-hidden="true"></div>
  `);

  const defects = await detectDomDefects(page);

  expect(defects.filter((item) => item.type === 'Horizontal Scroll')).toHaveLength(0);
  expect(defects.filter((item) => item.type === 'Off-screen Content')).toHaveLength(0);
});

test('does not report page horizontal scroll for content overflow contained within the viewport', async ({
  page
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(`
    <style>
      body { margin:0; }
      header { width:500px; height:80px; }
      #menu-content { width:600px; height:80px; }
    </style>
    <header><nav id="menu-content"><a href="/services">Services</a></nav></header>
    <main><h1>Page content remains within the viewport</h1></main>
  `);

  const widths = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
    headerScroll: document.querySelector('header')?.scrollWidth,
    headerClient: document.querySelector('header')?.clientWidth
  }));
  expect(widths.headerScroll).toBeGreaterThan(widths.headerClient ?? 0);
  expect(widths.page).toBe(widths.viewport);

  const defects = await detectDomDefects(page);

  expect(defects.filter((item) => item.type === 'Horizontal Scroll')).toHaveLength(0);
});

test('reports horizontal scroll only when visible content creates a user-scrollable defect', async ({
  page
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(`
    <style>
      body { margin:0; }
      #wide-content { width:1500px; padding:24px; background:#f5f5f5; }
    </style>
    <main id="wide-content"><h1>Wide user-facing content</h1><p>This content visibly forces horizontal scrolling.</p></main>
  `);

  const defects = await detectDomDefects(page);

  expect(defects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ type: 'Horizontal Scroll', selector: '#wide-content' })
    ])
  );
});

test('ignores floating back-to-top utilities near the viewport edge', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(`
    <style>
      body { margin:0; min-height:2400px; }
      #main-content { width:100%; min-height:1800px; }
      #back-shell { position:fixed; right:-186px; bottom:20px; width:256px; height:60px; }
      #back-to-top { width:42px; height:42px; }
    </style>
    <main id="main-content"><h1>About Us</h1><p>Rendered page content is visually intact.</p></main>
    <div id="back-shell"><button id="back-to-top" aria-label="Back to top">^</button></div>
  `);

  const defects = await detectDomDefects(page);

  expect(defects.filter((item) => item.type === 'Off-screen Content')).toHaveLength(0);
  expect(defects.filter((item) => item.type === 'Icon/Text Alignment')).toHaveLength(0);
});

test('detects visible icon and text alignment issues', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(`
    <div id="contact-row" style="display:flex; align-items:flex-start; gap:14px; margin:40px;">
      <img id="contact-icon" alt="" style="width:32px; height:32px; margin-top:28px;"
        src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32'%3E%3Ccircle cx='16' cy='16' r='16' fill='red'/%3E%3C/svg%3E">
      <p id="contact-text" style="margin:0; font-size:16px; line-height:20px;">Call<br>(757) 350-4580</p>
    </div>
  `);

  const defects = await detectDomDefects(page);

  expect(defects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: 'Icon/Text Alignment',
        selector: '#contact-row'
      })
    ])
  );
});

test('does not report aligned icon and text rows', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(`
    <div id="contact-row" style="display:flex; align-items:center; gap:14px; margin:40px;">
      <img id="contact-icon" alt="" style="width:32px; height:32px;"
        src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32'%3E%3Ccircle cx='16' cy='16' r='16' fill='green'/%3E%3C/svg%3E">
      <p id="contact-text" style="margin:0; font-size:16px; line-height:20px;">Call<br>(757) 350-4580</p>
    </div>
  `);

  const defects = await detectDomDefects(page);

  expect(defects.filter((item) => item.type === 'Icon/Text Alignment')).toHaveLength(0);
});

test('reports excessive empty regions as high severity on mobile and iPad only', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.setContent(`
    <main>
      <button>View All</button>
      <div id="blank-carousel" class="carousel-slider" style="height:520px">
        <span style="display:block;width:24px;height:3px;background:#1682d4"></span>
      </div>
      <h2>Next section</h2>
    </main>
  `);

  const mobileDefects = await detectDomDefects(page, 'Mobile Portrait');
  expect(mobileDefects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: 'Excessive Responsive Whitespace',
        selector: '#blank-carousel',
        severity: 'High',
        details: expect.objectContaining({ viewport: 'Mobile Portrait', height: 520 })
      })
    ])
  );

  await page.setViewportSize({ width: 1024, height: 1366 });
  const iPadDefects = await detectDomDefects(page, 'iPad Pro Portrait');
  expect(iPadDefects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: 'Excessive Responsive Whitespace',
        selector: '#blank-carousel',
        severity: 'High',
        details: expect.objectContaining({ viewport: 'iPad Pro Portrait' })
      })
    ])
  );

  const desktopDefects = await detectDomDefects(page, 'Desktop Full HD');
  expect(desktopDefects.filter((item) => item.type === 'Excessive Responsive Whitespace')).toHaveLength(0);
});

test('does not report ordinary-sized empty responsive spacing', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.setContent(`
    <main>
      <button>View All</button>
      <div id="normal-gap" style="height:200px"></div>
      <h2>Next section</h2>
    </main>
  `);

  const defects = await detectDomDefects(page, 'Mobile Portrait');

  expect(defects.filter((item) => item.type === 'Excessive Responsive Whitespace')).toHaveLength(0);
});

test('detects a large blank cross-origin iframe as responsive whitespace', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.route('https://audit.test/page', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<iframe title="Social widget" src="https://social.test/embed" style="width:363px;height:400px;border:0"></iframe>'
    })
  );
  await page.route('https://social.test/embed', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html><body></body></html>'
    })
  );
  await page.goto('https://audit.test/page');

  const defects = await detectDomDefects(page, 'Mobile Portrait');

  expect(defects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: 'Excessive Responsive Whitespace',
        selector: expect.stringContaining('iframe'),
        severity: 'High',
        details: expect.objectContaining({ contentState: 'empty embedded frame' })
      })
    ])
  );
});

test('does not report populated responsive iframes as whitespace', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.route('https://audit.test/page', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<iframe title="Social widget" src="https://social.test/embed" style="width:363px;height:400px;border:0"></iframe>'
    })
  );
  await page.route('https://social.test/embed', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html><body><p>Social content is rendered.</p></body></html>'
    })
  );
  await page.goto('https://audit.test/page');

  const defects = await detectDomDefects(page, 'Mobile Portrait');

  expect(
    defects.filter(
      (item) => item.type === 'Excessive Responsive Whitespace' && item.selector.includes('iframe')
    )
  ).toHaveLength(0);
});

test('ignores the two confirmed responsive-whitespace false-positive regions', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.setContent('<!doctype html><html><body></body></html>');
  await page.evaluate(() => {
    const appendNth = (parent: HTMLElement, tag: string, count: number): HTMLElement => {
      let selected: HTMLElement | null = null;
      for (let index = 0; index < count; index += 1) {
        const child = document.createElement(tag);
        parent.appendChild(child);
        selected = child;
      }
      if (!selected) throw new Error('Expected at least one child element.');
      return selected;
    };
    const addVisibleContent = (elements: HTMLElement[]) => {
      for (const element of elements) {
        const content = document.createElement('span');
        content.textContent = 'Visible page content';
        element.appendChild(content);
      }
    };

    const ancestors: HTMLElement[] = [];
    let node = appendNth(document.body, 'div', 7);
    ancestors.push(node);
    node = appendNth(node, 'div', 2);
    ancestors.push(node);
    for (let index = 0; index < 4; index += 1) {
      node = appendNth(node, 'div', 1);
      ancestors.push(node);
    }
    node = appendNth(node, 'main', 1);
    ancestors.push(node);
    node = appendNth(node, 'article', 1);
    ancestors.push(node);
    node = appendNth(node, 'div', 1);
    ancestors.push(node);
    node = appendNth(node, 'div', 1);
    ancestors.push(node);

    const sections = Array.from({ length: 6 }, () => document.createElement('section'));
    sections.forEach((section) => node.appendChild(section));
    const secondSection = sections[2];
    const firstSection = sections[5];
    const firstPath = [...ancestors, firstSection];
    node = firstSection;
    for (let index = 0; index < 8; index += 1) {
      node = appendNth(node, 'div', 1);
      firstPath.push(node);
    }
    const firstTarget = appendNth(node, 'div', 3);
    firstTarget.style.cssText = 'width:100vw;height:520px';
    addVisibleContent(firstPath);

    const secondPath = [...ancestors, secondSection];
    node = secondSection;
    for (let index = 0; index < 6; index += 1) {
      node = appendNth(node, 'div', 1);
      secondPath.push(node);
    }
    node = appendNth(node, 'ss3-force-full-width', 1);
    secondPath.push(node);
    for (let index = 0; index < 10; index += 1) {
      node = appendNth(node, 'div', 1);
      secondPath.push(node);
    }
    const secondTarget = appendNth(node, 'div', 2);
    secondTarget.style.cssText = 'width:100vw;height:520px';
    addVisibleContent(secondPath);
  });

  const defects = await detectDomDefects(page, 'Mobile Portrait');

  expect(
    defects.filter(
      (item) =>
        item.type === 'Excessive Responsive Whitespace' &&
        (item.selector.includes('section:nth-of-type(6)') || item.selector.includes('ss3-force-full-width'))
    )
  ).toHaveLength(0);
});

test('detects repeated grid alignment, row height, and spacing inconsistencies', async ({ page }) => {
  await page.setContent(`
    <style>
      #cards { display:grid; position:relative; width:400px; height:300px; }
      .card { position:absolute; width:100px; height:100px; background:#eee; }
      .card:nth-child(1) { left:0; top:0; }
      .card:nth-child(2) { left:120px; top:0; }
      .card:nth-child(3) { left:240px; top:0; height:140px; }
      .card:nth-child(4) { left:0; top:170px; }
      .card:nth-child(5) { left:130px; top:170px; }
      .card:nth-child(6) { left:275px; top:170px; }
    </style>
    <section id="cards" class="cards-grid">
      <article class="card">One</article><article class="card">Two</article><article class="card">Three</article>
      <article class="card">Four</article><article class="card">Five</article><article class="card">Six</article>
    </section>
  `);

  const defects = await detectDomDefects(page);

  expect(defects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ type: 'Grid/Card Alignment', selector: '#cards' }),
      expect.objectContaining({ type: 'Repeated Row Height Mismatch', selector: '#cards' }),
      expect.objectContaining({ type: 'Spacing Inconsistency', selector: '#cards' })
    ])
  );
});

test('ignores asymmetric structural footer rows containing link sections and a form', async ({ page }) => {
  await page.setViewportSize({ width: 1092, height: 760 });
  await page.setContent(`
    <style>
      footer { display:block; width:1000px; }
      .grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:24px; }
      .cell { min-height:90px; }
      .tall { height:320px; }
      form { height:120px; }
    </style>
    <footer>
      <div id="footer-grid" class="grid">
        <div class="cell"><h3>Who we are</h3><a>About</a><a>Team</a></div>
        <div class="cell"><h3>Who you are</h3><a>One</a><a>Two</a><a>Three</a><a>Four</a><a>Five</a></div>
        <div class="cell"><h3>Start planning</h3><a>One</a><a>Two</a><a>Three</a><a>Four</a><a>Five</a><a>Six</a><a>Seven</a></div>
        <div class="cell tall"><h3>Practice areas</h3><a>One</a><a>Two</a><a>Three</a><a>Four</a><a>Five</a><a>Six</a><a>Seven</a><a>Eight</a></div>
        <form><h3>Newsletter</h3><input aria-label="Email"></form>
      </div>
    </footer>
  `);
  const defects = await detectDomDefects(page);
  expect(defects.filter((item) => item.type === 'Repeated Row Height Mismatch')).toHaveLength(0);
});

test('ignores repeated-height comparisons for structurally different siblings outside landmarks', async ({
  page
}) => {
  await page.setContent(`
    <style>.grid { display:grid; grid-template-columns:repeat(3,1fr); gap:12px; } .item { background:#eee; }</style>
    <main><div id="mixed" class="grid">
      <article class="item card">Card</article><article class="item card">Card<br>Extra<br>Text<br>More</article>
      <form class="item newsletter"><input aria-label="Email"></form>
    </div></main>
  `);
  const defects = await detectDomDefects(page);
  expect(defects.filter((item) => item.type === 'Repeated Row Height Mismatch')).toHaveLength(0);
});

test('preserves repeated card height checks and skips asymmetric grid-column spans', async ({ page }) => {
  await page.setContent(`
    <style>
      #cards { display:grid; position:relative; width:400px; height:300px; }
      .card { position:absolute; width:100px; height:100px; background:#eee; }
      #cards .card:nth-child(1) { left:0; top:0; }
      #cards .card:nth-child(2) { left:120px; top:0; }
      #cards .card:nth-child(3) { left:240px; top:0; height:150px; }
      #spans .narrow { grid-column:span 4; }
      #spans .wide { grid-column:span 8; height:100px; }
    </style>
    <main><section id="cards" class="cards-grid"><article class="card">One</article><article class="card">Two</article><article class="card">Three</article></section>
      <div id="spans" style="display:grid;position:relative;width:400px;height:200px;grid-template-columns:repeat(12,1fr)">
        <article style="position:absolute;left:0;top:0;width:80px;height:100px" class="card narrow">Narrow</article>
        <article style="position:absolute;left:100px;top:0;width:180px;height:100px" class="card wide">Wide</article>
        <article style="position:absolute;left:300px;top:0;width:80px;height:100px" class="card narrow">Narrow</article>
      </div>
    </main>
  `);
  const defects = await detectDomDefects(page);
  expect(defects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ type: 'Repeated Row Height Mismatch', selector: '#cards' })
    ])
  );
  expect(
    defects.some((item) => item.type === 'Repeated Row Height Mismatch' && item.selector === '#spans')
  ).toBe(false);
});

test('detects a misaligned horizontal form label and input pair', async ({ page }) => {
  await page.setContent(`
    <style>
      form { display:flex; align-items:flex-start; gap:16px; }
      label { width:100px; height:20px; }
      input { width:220px; height:30px; margin-top:30px; }
    </style>
    <form id="profile"><label for="name">Name</label><input id="name" value="Ada"></form>
  `);

  const defects = await detectDomDefects(page);

  expect(defects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: 'Form Label/Input Alignment',
        selector: '#name',
        details: expect.objectContaining({ orientation: 'horizontal' })
      })
    ])
  );
});

test('detects shared-row alignment drift between filter controls and search actions', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(`
    <style>
      form { display:flex; align-items:flex-start; gap:20px; }
      .group { display:flex; align-items:center; gap:8px; }
      select, input { width:130px; height:28px; }
      button { width:90px; height:28px; }
      .search { margin-top:12px; }
    </style>
    <form id="filters">
      <div class="group"><label for="type">Property Type</label><select id="type"><option>All</option></select></div>
      <div class="group"><label for="status">Waitlist</label><select id="status"><option>All</option></select></div>
      <div class="group search"><input id="query" type="search" aria-label="Search"><button id="submit" type="submit">Search</button></div>
    </form>
  `);

  const defects = await detectFormRowAlignmentDefects(page);
  const defect = defects.find((item) => item.type === 'Form Row Alignment');

  expect(defect).toBeDefined();
  expect(defect).toMatchObject({
    selector: '#filters',
    severity: 'Medium',
    details: {
      controlSelectors: ['#type', '#status', '#query', '#submit'],
      centerSpread: 12,
      allowedCenterSpread: 8
    }
  });
});

test('does not report controls centered on the same form-row baseline', async ({ page }) => {
  await page.setContent(`
    <style>
      form { display:flex; align-items:center; gap:16px; }
      select, input { width:120px; height:28px; }
      button { width:80px; height:28px; }
    </style>
    <form id="filters">
      <select aria-label="Type"><option>All</option></select>
      <select aria-label="Status"><option>All</option></select>
      <input type="search" aria-label="Search">
      <button type="submit">Search</button>
    </form>
  `);

  const defects = await detectFormRowAlignmentDefects(page);

  expect(defects).toHaveLength(0);
});

test('detects misaligned controls in a filter row without a form element', async ({ page }) => {
  await page.setContent(`
    <style>
      .filters { display:flex; align-items:flex-start; gap:20px; }
      select, input { width:130px; height:28px; }
      button { width:90px; height:28px; }
      .search { margin-top:12px; }
    </style>
    <main>
      <div id="filters" class="filters">
        <select aria-label="Property type"><option>All</option></select>
        <select aria-label="Waitlist status"><option>All</option></select>
        <div class="search">
          <input type="search" aria-label="Search">
          <button>Search</button>
        </div>
      </div>
    </main>
  `);

  const defects = await detectFormRowAlignmentDefects(page);
  const defect = defects.find((item) => item.type === 'Form Row Alignment');

  expect(defect).toBeDefined();
  expect(defect).toMatchObject({
    selector: '#filters',
    severity: 'Medium',
    details: { containerSelector: '#filters' }
  });
  expect(defect?.details.controlSelectors).toHaveLength(4);
});

test('does not report aligned controls in a filter row without a form element', async ({ page }) => {
  await page.setContent(`
    <style>
      .filters { display:flex; align-items:center; gap:16px; }
      select, input { width:120px; height:28px; }
      button { width:80px; height:28px; }
    </style>
    <div id="filters" class="filters">
      <select aria-label="Type"><option>All</option></select>
      <select aria-label="Status"><option>All</option></select>
      <input type="search" aria-label="Search">
      <button>Search</button>
    </div>
  `);

  const defects = await detectFormRowAlignmentDefects(page);

  expect(defects).toHaveLength(0);
});

test('does not compare controls from separate stacked form rows', async ({ page }) => {
  await page.setContent(`
    <style>
      form { display:flex; flex-direction:column; align-items:flex-start; gap:12px; }
      select, input { width:120px; height:28px; }
      button { width:80px; height:28px; }
    </style>
    <form id="filters">
      <select aria-label="Type"><option>All</option></select>
      <select aria-label="Status"><option>All</option></select>
      <input type="search" aria-label="Search">
      <button type="submit">Search</button>
    </form>
  `);

  const defects = await detectFormRowAlignmentDefects(page);

  expect(defects).toHaveLength(0);
});
