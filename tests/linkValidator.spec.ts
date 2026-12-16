import { expect, request, test } from '@playwright/test';
import crypto from 'crypto';
import fs from 'fs';
import { createServer } from 'http';
import { AddressInfo } from 'net';
import os from 'os';
import path from 'path';
import { auditConfig } from '../config/auditConfig';
import { LinkValidator } from '../validators/LinkValidator';

async function withIsolatedLinkCache<T>(run: (cacheDir: string) => Promise<T>): Promise<T> {
  const previousCacheDir = auditConfig.linkCacheDir;
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'playwright-link-cache-'));
  auditConfig.linkCacheDir = cacheDir;
  try {
    return await run(cacheDir);
  } finally {
    auditConfig.linkCacheDir = previousCacheDir;
    fs.rmSync(cacheDir, { recursive: true, force: true });
  }
}

test('broken internal links identify the exact anchor and attach only its evidence', async ({ page }) => {
  const server = createServer((request, response) => {
    if (request.url === '/broken-path') {
      response.writeHead(500, { 'content-type': 'text/html' });
      response.end('<html><body>Server Error</body></html>');
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end('<html><body><main><a id="broken-link" href="/broken-path">Open broken page</a></main></body></html>');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  await page.setContent(`<a id="broken-link" href="${baseUrl}/broken-path">Open broken page</a>`);
  const api = await request.newContext({ ignoreHTTPSErrors: true });
  try {
    await withIsolatedLinkCache(async () => {
      const result = await new LinkValidator(api, baseUrl).validate(page, `${baseUrl}/source`, 'Desktop');
      const issue = result.issues.find((candidate) => candidate.description.includes('Internal link has a failure'));
      expect(issue).toBeDefined();
      expect(issue?.selector).toBe('#broken-link');
      expect(issue?.details).toEqual(expect.objectContaining({
        destinationUrl: `${baseUrl}/broken-path`,
        linkText: 'Open broken page',
        selector: '#broken-link'
      }));
      expect(issue?.evidence).toHaveLength(1);
      expect(issue?.evidenceDetails?.[0]).toEqual(expect.objectContaining({
        annotated: true
      }));
    });
  } finally {
    await api.dispose();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    );
  }
});

test('reports visible CTA anchors that use placeholder href values', async ({ page }) => {
  await page.setContent(`
    <style>
      .cta {
        display:inline-block;
        min-width:180px;
        padding:14px 20px;
        background:#b91c1c;
        color:white;
        text-transform:uppercase;
      }
    </style>
    <a id="call-office" class="cta" href="#">Call NexGen Office</a>
    <a id="email-office" class="cta" href="#">Contact Via Email</a>
  `);
  const api = await request.newContext({ ignoreHTTPSErrors: true });
  try {
    const result = await new LinkValidator(api, 'https://example.com').validate(page, 'https://example.com/careers', 'Desktop');

    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({
        category: 'Links',
        selector: '#call-office',
        evidenceDetails: [expect.objectContaining({ label: 'link-cta-issue-0', annotated: true })],
        description: expect.stringContaining('Visible CTA link has no actionable destination')
      }),
      expect.objectContaining({
        category: 'Links',
        selector: '#email-office',
        evidenceDetails: [expect.objectContaining({ label: 'link-cta-issue-1', annotated: true })],
        description: expect.stringContaining('Visible CTA link has no actionable destination')
      })
    ]));
  } finally {
    await api.dispose();
  }
});

test('does not report close controls as missing CTA destinations', async ({ page }) => {
  await page.setContent(`
    <a id="close-drawer" class="close" href="javascript:void(0);" style="display:block;width:40px;height:40px;">X</a>
  `);
  const api = await request.newContext({ ignoreHTTPSErrors: true });
  try {
    const result = await new LinkValidator(api, 'https://example.com').validate(page, 'https://example.com/careers', 'Desktop');

    expect(result.issues.filter((issue) => issue.description.includes('Visible CTA link has no actionable destination'))).toHaveLength(0);
  } finally {
    await api.dispose();
  }
});

test('does not report accordion fragment links with a valid controlled panel as missing anchors', async ({ page }) => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end(`
      <h3 id="accordion-trigger" role="tab" aria-controls="accordion-panel" aria-expanded="false">
        <a href="#how-do-your-receptionists-know-what-to-say">How do your receptionists know what to say?</a>
      </h3>
      <div id="accordion-panel" role="tabpanel" hidden>Accordion answer</div>
      <a href="#missing-target">Broken in-page link</a>
    `);
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address() as AddressInfo;
  const origin = `http://127.0.0.1:${address.port}/`;
  const api = await request.newContext({ ignoreHTTPSErrors: true });

  try {
    await page.goto(origin);
    const result = await new LinkValidator(api, origin).validate(page, origin, 'Desktop');
    const missingAnchorIssues = result.issues.filter((issue) =>
      issue.description.startsWith('Anchor target is missing:')
    );

    expect(missingAnchorIssues).toEqual([
      expect.objectContaining({
        description: 'Anchor target is missing: #missing-target'
      })
    ]);
  } finally {
    await api.dispose();
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test('accepts working same-page top and dynamic links, reports a missing target, and restores page state', async ({
  page
}) => {
  await withIsolatedLinkCache(async () => {
    const server = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end(`
        <style>
          html { scroll-behavior: auto; }
          body { min-height: 2400px; margin: 0; }
          #totop { position: fixed; right: 12px; bottom: 12px; width: 48px; height: 48px; }
        </style>
        <main>
          <a id="totop" href="#top" aria-label="Back to top">Top</a>
          <a id="dynamic-link" href="#dynamic-target">Dynamic target</a>
          <a id="missing-link" href="#missing-target">Missing target</a>
        </main>
        <script>
          document.querySelector('#totop').addEventListener('click', (event) => {
            event.preventDefault();
            window.scrollTo(0, 0);
          });
          document.querySelector('#dynamic-link').addEventListener('click', (event) => {
            event.preventDefault();
            const target = document.createElement('div');
            target.id = 'dynamic-target';
            target.textContent = 'Loaded after activation';
            document.body.append(target);
            target.scrollIntoView();
          });
        </script>
      `);
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    const api = await request.newContext({ ignoreHTTPSErrors: true });

    try {
      await page.goto(origin);
      await page.evaluate(() => window.scrollTo(0, 80));
      const initialUrl = page.url();
      const result = await new LinkValidator(api, origin).validate(page, initialUrl, 'Desktop');
      const anchorIssues = result.issues.filter((issue) =>
        issue.description.startsWith('Anchor target is missing:')
      );

      expect(anchorIssues).toHaveLength(1);
      expect(anchorIssues[0]).toMatchObject({
        description: 'Anchor target is missing: #missing-target',
        selector: '#missing-link',
        viewport: 'Desktop',
        evidenceDetails: [expect.objectContaining({ label: 'broken-anchor-2', annotated: true })]
      });
      expect(anchorIssues[0].evidence?.[0]).toBe(anchorIssues[0].evidenceDetails?.[0].path);
      expect(await page.locator('#dynamic-target').count()).toBe(1);
      expect(page.url()).toBe(initialUrl);
      expect(await page.evaluate(() => window.scrollY)).toBe(80);
    } finally {
      await api.dispose();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });
});

test('waits for a fragment target created asynchronously by its link handler', async ({ page }) => {
  await withIsolatedLinkCache(async () => {
    const server = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end(`
        <a id="delayed-link" href="#delayed-target">Load the delayed section</a>
        <script>
          document.querySelector('#delayed-link').addEventListener('click', (event) => {
            event.preventDefault();
            setTimeout(() => {
              const target = document.createElement('section');
              target.id = 'delayed-target';
              target.textContent = 'Loaded after a delay';
              document.body.append(target);
              target.scrollIntoView();
            }, 350);
          });
        </script>
      `);
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    const api = await request.newContext({ ignoreHTTPSErrors: true });

    try {
      await page.goto(origin);
      const result = await new LinkValidator(api, origin).validate(page, page.url(), 'Desktop');
      expect(result.issues.filter((issue) =>
        issue.description === 'Anchor target is missing: #delayed-target'
      )).toHaveLength(0);
      expect(await page.locator('#delayed-target').count()).toBe(1);
    } finally {
      await api.dispose();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });
});

test('reports a header logo that resolves to another hostname and includes its redirect chain', async ({
  page
}) => {
  const server = createServer((request, response) => {
    if (request.url === '/logo') {
      response.writeHead(302, { location: '/destination' });
      response.end();
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end('<main>Homepage</main>');
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address() as AddressInfo;
  const origin = `http://127.0.0.1:${address.port}`;
  const api = await request.newContext({ ignoreHTTPSErrors: true });

  try {
    await page.setContent(`
      <header>
        <a class="site-logo" href="${origin}/logo">
          <img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" alt="Site logo">
        </a>
      </header>
    `);
    const result = await new LinkValidator(api, `http://localhost:${address.port}/`).validate(
      page,
      `http://localhost:${address.port}/`,
      'Desktop'
    );

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          category: 'Links',
          description: expect.stringContaining('Header logo navigates outside the audited website')
        })
      ])
    );
    expect(result.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          linkType: 'logo',
          finalUrl: `${origin}/destination`,
          redirectChain: [`${origin}/logo`, `${origin}/destination`]
        })
      ])
    );
  } finally {
    await api.dispose();
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test('checks each successful link destination once per run and reuses its status for later pages', async ({ page }) => {
  let hits = 0;
  const server = createServer((_request, response) => {
    hits += 1;
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end('Available');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const api = await request.newContext();
  fs.mkdirSync(auditConfig.linkCacheDir, { recursive: true });

  try {
    await page.setContent(`<a href="${origin}/missing">Missing page</a>`);
    const validator = new LinkValidator(api, `${origin}/`);
    const first = await validator.validate(page, `${origin}/one`, 'Desktop');
    const second = await validator.validate(page, `${origin}/two`, 'Mobile Portrait');

    expect(hits).toBe(1);
    for (const [result, source] of [[first, `${origin}/one`], [second, `${origin}/two`]] as const) {
      expect(result.findings).toEqual([
        expect.objectContaining({ sourceUrl: source, destinationUrl: `${origin}/missing`, statusCode: 200 })
      ]);
      expect(result.issues).toHaveLength(0);
    }
  } finally {
    fs.rmSync(auditConfig.linkCacheDir, { recursive: true, force: true });
    await api.dispose();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('confirms API link failures in the browser and does not report a hidden but working menu link', async ({ page }) => {
  const server = createServer((incoming, response) => {
    if (incoming.headers.cookie === 'session=valid') {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end('Available in browser session');
      return;
    }
    response.writeHead(404, { 'content-type': 'text/html' });
    response.end('Unavailable without browser session');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const api = await request.newContext({ ignoreHTTPSErrors: true });

  try {
    await page.context().addCookies([{ name: 'session', value: 'valid', url: origin }]);
    await page.setContent(`
      <nav>
        <ul><li><a href="${origin}/album" style="display:none">Photo Gallery</a></li></ul>
      </nav>
    `);
    await withIsolatedLinkCache(async () => {
      const result = await new LinkValidator(api, origin).validate(page, `${origin}/source`, 'Desktop');
      const finding = result.findings.find((item) => item.destinationUrl === `${origin}/album`);

      expect(finding).toMatchObject({
        statusCode: 200,
        sourceVisible: false,
        finalUrl: `${origin}/album`
      });
      expect(finding?.failureType).toBeUndefined();
      expect(result.issues.filter((issue) => issue.description.includes('Internal link has a failure'))).toHaveLength(0);
    });
  } finally {
    await api.dispose();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    );
  }
});

test('keeps hidden failing social-share links as diagnostics without reporting a customer-facing bug', async ({ page, request }) => {
  const server = createServer((_incoming, response) => {
    response.writeHead(403, { 'content-type': 'text/html' });
    response.end('Forbidden');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const api = request;

  try {
    await page.setContent(`<div class="sharing-hidden" style="display:none"><a href="${origin}/share?via=x"><span hidden>Share on X</span>X</a></div>`);
    await withIsolatedLinkCache(async () => {
      const result = await new LinkValidator(api, origin).validate(page, `${origin}/source`, 'Desktop');
      expect(result.findings).toEqual([
        expect.objectContaining({ statusCode: 403, sourceVisible: false, failureType: expect.any(String) })
      ]);
      expect(result.issues.filter((issue) => issue.description.includes('Internal link has a failure'))).toHaveLength(0);
    });
  } finally {
    await api.dispose();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('does not reuse cached 4xx responses after the destination recovers', async ({ page }) => {
  await withIsolatedLinkCache(async () => {
    let apiHits = 0;
    let available = false;
    const server = createServer((incoming, response) => {
      if (incoming.headers['x-audit-probe'] === 'api') apiHits += 1;
      response.writeHead(available ? 200 : 404, { 'content-type': 'text/html' });
      response.end(available ? 'Recovered' : 'Not found');
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const api = await request.newContext({
      extraHTTPHeaders: { 'x-audit-probe': 'api' }
    });

    try {
      await page.setContent(`<a href="${origin}/recovering">Recovering page</a>`);
      const validator = new LinkValidator(api, `${origin}/`);
      const failed = await validator.validate(page, `${origin}/source-one`, 'Desktop');
      expect(failed.issues).toEqual(
        expect.arrayContaining([expect.objectContaining({ severity: 'High' })])
      );

      available = true;
      const recovered = await validator.validate(page, `${origin}/source-two`, 'Desktop');
      expect(apiHits).toBe(2);
      expect(recovered.findings).toEqual([
        expect.objectContaining({ destinationUrl: `${origin}/recovering`, statusCode: 200 })
      ]);
      expect(recovered.issues.filter((issue) => issue.description.includes('Internal link has a failure'))).toHaveLength(0);
    } finally {
      await api.dispose();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
  });
});

test('retries a transient server error and reports the recovered link as healthy', async ({ page }) => {
  await withIsolatedLinkCache(async () => {
    let hits = 0;
    const server = createServer((_request, response) => {
      hits += 1;
      response.writeHead(hits === 1 ? 520 : 200, { 'content-type': 'text/html' });
      response.end(hits === 1 ? 'Transient edge error' : 'Available');
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const api = await request.newContext();

    try {
      await page.setContent(`<a href="${origin}/recovering">Recovering page</a>`);
      const result = await new LinkValidator(api, `${origin}/`).validate(page, `${origin}/source`, 'Desktop');

      expect(hits).toBe(2);
      expect(result.findings).toEqual([
        expect.objectContaining({ destinationUrl: `${origin}/recovering`, statusCode: 200 })
      ]);
      expect(
        result.issues.filter((issue) => issue.description.includes('Internal link has a failure'))
      ).toHaveLength(0);
    } finally {
      await api.dispose();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });
});

test('rechecks cached server errors and does not cache persistent 5xx responses', async ({ page }) => {
  await withIsolatedLinkCache(async (cacheDir) => {
    let hits = 0;
    const server = createServer((_request, response) => {
      hits += 1;
      response.writeHead(hits <= 4 ? 520 : 200, { 'content-type': 'text/html' });
      response.end(hits <= 4 ? 'Transient edge error' : 'Recovered');
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const destinationUrl = `${origin}/recovering`;
    const cachePath = path.join(
      cacheDir,
      `${crypto.createHash('sha1').update(destinationUrl).digest('hex')}.json`
    );
    fs.writeFileSync(
      cachePath,
      JSON.stringify({
        sourceUrl: `${origin}/old-source`,
        destinationUrl,
        statusCode: 520,
        redirectChain: [],
        finalUrl: destinationUrl
      }),
      'utf-8'
    );
    const api = await request.newContext();

    try {
      await page.setContent(`<a href="${destinationUrl}">Recovering page</a>`);
      const validator = new LinkValidator(api, `${origin}/`);
      const failed = await validator.validate(page, `${origin}/source`, 'Desktop');
      expect(hits).toBe(4);
      expect(failed.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ severity: 'High', actual: 'Browser navigation received HTTP 520.' })
        ])
      );

      const recovered = await validator.validate(page, `${origin}/source-two`, 'Desktop');
      expect(hits).toBe(5);
      expect(recovered.findings).toEqual([
        expect.objectContaining({ destinationUrl: destinationUrl, statusCode: 200 })
      ]);
      expect(
        recovered.issues.filter((issue) => issue.description.includes('Internal link has a failure'))
      ).toHaveLength(0);
    } finally {
      await api.dispose();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });
});
