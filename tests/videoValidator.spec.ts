import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { expect, test } from '@playwright/test';
import { VideoValidator } from '../validators/VideoValidator';

let server: Server;
let baseUrl: string;

test.beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server = createServer((req, res) => {
      if (req.url?.startsWith('/missing.mp4')) {
        res.writeHead(404, { 'content-type': 'video/mp4' });
        res.end('missing');
        return;
      }
      if (req.url?.startsWith('/wrong-mime.mp4')) {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end('<!doctype html><title>Not a video</title>');
        return;
      }
      if (req.url?.startsWith('/fake-youtube')) {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(
          '<!doctype html><html><body><h1>Video unavailable</h1><p>This video is unavailable.</p></body></html>'
        );
        return;
      }
      if (req.url?.startsWith('/fake-vimeo')) {
        res.writeHead(404, { 'content-type': 'text/html' });
        res.end('<!doctype html><p>Sorry</p><p>This video does not exist.</p>');
        return;
      }
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('ok');
    });
    server.listen(0, () => {
      const address = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${address.port}`;
      resolve();
    });
  });
});

test.afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

test('reports broken video URL and incorrect MIME type with report-ready fields', async ({
  page,
  request
}) => {
  await page.setContent(`
    <section class="video-player">
      <video id="broken-video" controls src="${baseUrl}/missing.mp4" style="width:320px;height:180px"></video>
    </section>
    <section class="video-player">
      <video id="wrong-mime-video" controls src="${baseUrl}/wrong-mime.mp4" style="width:320px;height:180px"></video>
    </section>
  `);

  const result = await new VideoValidator(request).validate(
    page,
    'https://quality.test/videos',
    'Desktop',
    'video-test'
  );
  const broken = result.issues.find((issue) => issue.description.startsWith('Broken Video URL'));
  const wrongMime = result.issues.find((issue) => issue.description.startsWith('Incorrect Video MIME Type'));

  expect(broken).toMatchObject({
    category: 'Videos',
    selector: '#broken-video',
    severity: expect.stringMatching(/Critical|High/),
    expected: expect.stringContaining('successful media response'),
    actual: expect.stringContaining('HTTP 404'),
    suggestedFix: expect.stringContaining('Restore the missing video file')
  });
  expect(wrongMime).toMatchObject({
    category: 'Videos',
    selector: '#wrong-mime-video',
    severity: 'High',
    expected: expect.stringContaining('video MIME type'),
    actual: expect.stringContaining('text/html'),
    suggestedFix: expect.stringContaining('Content-Type')
  });
  expect(result.findings.map((finding) => finding.failureType)).toEqual(
    expect.arrayContaining(['Broken Video URL', 'Incorrect Video MIME Type'])
  );
  expect(result.checks.some((check) => check.component === 'Video' && check.result === 'FAIL')).toBe(true);
});

test('reports visible player usability failures without generic technical wording', async ({
  page,
  request
}) => {
  await page.setContent(`
    <section class="video-player" style="width:340px;height:200px;border:1px solid #ccc">
      <video id="hidden-video" controls src="${baseUrl}/missing.mp4" style="display:none;width:320px;height:180px"></video>
    </section>
    <section class="video-player" style="position:relative;width:340px;height:200px">
      <video id="disabled-control-video" src="data:video/mp4;base64,AAAA" style="width:320px;height:180px;background:#111"></video>
      <button id="disabled-play" class="play-button" disabled style="position:absolute;left:120px;top:70px;width:90px;height:44px">Play</button>
    </section>
  `);

  const result = await new VideoValidator(request).validate(
    page,
    'https://quality.test/videos',
    'Desktop',
    'video-test'
  );
  const hidden = result.issues.find((issue) => issue.description.startsWith('Video hidden by CSS'));
  const disabled = result.issues.find((issue) => issue.description.startsWith('Play Button Disabled'));

  expect(hidden).toMatchObject({
    category: 'Videos',
    selector: '#hidden-video',
    severity: 'High',
    actual: expect.stringContaining('display is none'),
    suggestedFix: expect.stringContaining('visibility')
  });
  expect(disabled).toMatchObject({
    category: 'Videos',
    selector: '#disabled-control-video',
    severity: 'High',
    description: expect.stringContaining('Users can see the play control'),
    suggestedFix: expect.stringContaining('Enable the play control')
  });
  expect(result.issues.every((issue) => issue.category === 'Videos')).toBe(true);
});

test('consolidates embedded player failures and validates modal close', async ({ page, request }) => {
  await page.setContent(`
    <style>
      .mfp-wrap { position: fixed; inset: 0; z-index: 9999; background: rgba(0, 0, 0, .8); }
      .mfp-wrap iframe { width: 320px; height: 180px; }
      .mfp-close { position: absolute; top: 0; right: 0; width: 44px; height: 44px; }
    </style>
    <div id="video-launcher" class="play" style="width:220px;height:60px">Watch this video</div>
    <script>
      document.getElementById('video-launcher').addEventListener('click', () => {
        const modal = document.createElement('div');
        modal.className = 'mfp-wrap mfp-ready';
        modal.innerHTML = '<button class="mfp-close" type="button">×</button><iframe src="${baseUrl}/fake-vimeo?provider=vimeo.com"></iframe>';
        document.body.append(modal);
        modal.querySelector('button').addEventListener('click', () => modal.remove());
      });
    </script>
  `);

  const result = await new VideoValidator(request).validate(
    page,
    'https://quality.test/videos',
    'Desktop',
    'video-test'
  );
  const unavailable = result.issues.find((issue) =>
    issue.description.startsWith('Embedded Video Failed To Load')
  );

  expect(unavailable).toMatchObject({
    category: 'Videos',
    severity: 'High',
    selector: expect.any(String),
    actual: expect.stringContaining('HTTP response: http://127.0.0.1:'),
    suggestedFix: expect.stringContaining('Verify the provider video ID')
  });
  expect(unavailable?.actual).toContain('Provider player: Sorry This video does not exist.');
  expect(result.issues).toHaveLength(1);
  expect(
    result.findings.filter((finding) => finding.failureType === 'Embedded Video Failed To Load')
  ).toHaveLength(1);
  expect(result.findings.some((finding) => finding.failureType === 'Embedded Video Unavailable')).toBe(false);
  expect(result.checks).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        component: 'Popup',
        checkName: 'Popup close action dismisses overlay',
        result: 'PASS'
      })
    ])
  );
  await expect(page.locator('.mfp-wrap')).toHaveCount(0);
});

test('detects an icon-only video link that opens a broken player without duplicate findings', async ({
  page,
  request
}) => {
  await page.setContent(`
    <style>
      .video-promo { position:relative; width:420px; height:180px; }
      .cta-icon { display:inline-flex; width:64px; height:64px; background:#f90; }
      .cta-icon::before { content:"▶"; margin:auto; color:white; }
      .mfp-wrap { position:fixed; inset:0; z-index:9999; background:rgba(0,0,0,.8); }
      .mfp-wrap iframe { width:320px; height:180px; }
      .mfp-close { position:absolute; top:0; right:0; width:44px; height:44px; }
    </style>
    <section class="video-promo">
      <h2>WATCH OUR VIDEO TO KNOW MORE</h2>
      <a id="video-launcher" class="cta-icon" href="#video-modal"></a>
    </section>
    <script>
      document.querySelector('#video-launcher').addEventListener('click', event => {
        event.preventDefault();
        const modal = document.createElement('div');
        modal.className = 'mfp-wrap mfp-ready';
        modal.innerHTML = '<button class="mfp-close" type="button">Close</button><iframe id="video-frame" title="Company video" src="${baseUrl}/fake-vimeo?provider=vimeo.com"></iframe>';
        document.body.append(modal);
        modal.querySelector('button').addEventListener('click', () => modal.remove());
      });
    </script>
  `);

  const result = await new VideoValidator(request).validate(
    page,
    'https://quality.test/videos',
    'Desktop',
    'video-test'
  );

  expect(result.issues).toHaveLength(1);
  expect(result.issues[0]).toMatchObject({
    category: 'Videos',
    severity: 'High',
    selector: '#video-frame',
    description: expect.stringContaining('Embedded Video Failed To Load'),
    actual: expect.stringContaining('HTTP response:')
  });
  expect(result.findings).toHaveLength(1);
  await expect(page.locator('.mfp-wrap')).toHaveCount(0);
});

test('reports one high-severity issue when an icon-only video launcher opens no player', async ({
  page,
  request
}) => {
  await page.setContent(`
    <style>
      .video-promo { width:420px; height:180px; }
      .cta-icon { display:inline-flex; width:64px; height:64px; background:#f90; }
      .cta-icon::before { content:"▶"; margin:auto; color:white; }
    </style>
    <section class="video-promo">
      <h2>WATCH OUR VIDEO TO KNOW MORE</h2>
      <a id="video-launcher" class="cta-icon" href="#video-modal"></a>
    </section>
  `);

  const result = await new VideoValidator(request).validate(
    page,
    'https://quality.test/videos',
    'Desktop',
    'video-test'
  );

  expect(result.issues).toHaveLength(1);
  expect(result.issues[0]).toMatchObject({
    category: 'Videos',
    severity: 'High',
    selector: '#video-launcher',
    description: expect.stringContaining('Video availability')
  });
  expect(result.checks).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ component: 'Video', result: 'FAIL', severity: 'High' })
    ])
  );
  expect(result.findings).toHaveLength(1);
});

test('does not classify a linked brand image as a video launcher', async ({ page, request }) => {
  await page.setContent(`
    <article>
      <p>WATCH OUR VIDEO TO KNOW MORE</p>
      <a id="cbre-link" href="#cbre"><img src="/cbre-logo.png" alt="CBRE" width="100" height="30"></a>
    </article>
  `);

  const result = await new VideoValidator(request).validate(
    page,
    'https://quality.test/videos',
    'Desktop',
    'video-test'
  );

  expect(result.checks.filter((check) => check.component === 'Video')).toHaveLength(0);
  expect(result.issues).toHaveLength(0);
});

test('ignores a brand image and reports an unavailable YouTube player opened by its video control', async ({
  page,
  request
}) => {
  await page.setContent(`
    <section id="video-promo">
      <h2>WATCH OUR VIDEO TO KNOW MORE</h2>
      <a id="video-launcher" href="#video-modal"><img src="/orange-control.png" alt="" width="64" height="64"></a>
    </section>
    <section id="client-logos">
      <p>We are proud to provide service for companies like these</p>
      <a id="cbre-link" href="#cbre"><img src="/cbre-logo.png" alt="CBRE" width="100" height="30"></a>
    </section>
    <script>
      document.querySelector('#video-launcher').addEventListener('click', event => {
        event.preventDefault();
        const player = document.createElement('iframe');
        player.id = 'video-frame';
        player.title = 'YouTube player';
        player.src = '${baseUrl}/fake-youtube?provider=youtube.com';
        document.body.append(player);
      });
    </script>
  `);

  const result = await new VideoValidator(request).validate(
    page,
    'https://quality.test/videos',
    'Desktop',
    'video-test'
  );

  expect(result.issues).toHaveLength(1);
  expect(result.issues[0]).toMatchObject({
    category: 'Videos',
    severity: 'High',
    selector: '#video-frame',
    description: expect.stringContaining('Embedded Video Failed To Load'),
    actual: expect.stringContaining('Video unavailable')
  });
  expect(result.findings).toHaveLength(1);
});
