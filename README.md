# Playwright Website Audit Framework

This framework automatically reads website targets from CSV, crawls every discovered internal page, and audits each page across desktop, mobile, and iPad viewports. It generates visual evidence, raw JSON results, Allure results, custom per-site reports, and a batch summary.

## Quick Start

1. For a single website, set `BASE_URL` in `.env` (or pass it inline). This is the zero-configuration mode and takes precedence over the CSV. No page objects or page-specific code are required.

```env
BASE_URL=https://example.com
MAX_PAGES=75
MAX_DEPTH=4
```

For batch audits, leave `BASE_URL` unset and add target websites to `test-data/audit-targets.csv`. Pull requests use `test-data/audit-targets-pr.csv` for a smaller smoke audit.

```csv
name,url,enabled,maxPages,maxDepth
bgcseva,https://bgcseva.org/,true,75,4
example,https://example.com,true,10,2
```

2. Install dependencies and browsers.

```bash
npm install
npx playwright install
```

3. Run the full audit.

```bash
npm run audit
```

The command crawls same-domain navigation, breadcrumbs, header/footer links, HTML/XML sitemaps, and internal links; dynamically creates page/viewport tests; and writes HTML, JSON, Allure, screenshot, trace, and raw-evidence output under `reports/`, `screenshots/`, and `traces/`.

## Dashboard (frontend + backend)

A web dashboard can configure, start, monitor and review audits without editing the CSV or using the
terminal. It drives this same engine; the command-line workflow above is unchanged.

```text
frontend/   React + TypeScript + Tailwind UI (sign-in, dashboard, new audit, live progress, results, history)
backend/    Express + TypeScript API that validates requests and runs the engine as a background job
```

Setup (once, after the engine's `npm ci` and `npx playwright install`):

1. Add the sign-in credentials to `.env` (never to `.env.example`):

   ```env
   DASHBOARD_USER_ID=999
   DASHBOARD_PASSWORD=change-me
   ```

2. Install both apps:

   ```bash
   cd backend && npm ci && cd ..
   cd frontend && npm ci && cd ..
   ```

Run it in one terminal by building the frontend and letting the backend serve it:

```bash
cd frontend && npm run build && cd ..
cd backend && npm start          # open http://127.0.0.1:4300
```

For frontend development, run `npm run dashboard:dev` from the project root (starts both apps; Ctrl+C
stops both) and open http://localhost:5173. Vite proxies `/api` to the backend.

### Share the dashboard with someone else (ngrok)

```bash
npm run share      # Ctrl+C stops sharing
```

This starts the dashboard (if it isn't already running) and an ngrok HTTPS tunnel to it. Send the
`https://…` Forwarding URL that ngrok prints. The other person signs in with `DASHBOARD_USER_ID` /
`DASHBOARD_PASSWORD` from `.env`.

- Needs once: [ngrok](https://ngrok.com/download) and `ngrok config add-authtoken <token>`.
- Refuses to start unless `DASHBOARD_PASSWORD` is at least 12 characters: anyone with the link reaches the sign-in page.
- The URL changes every run. For a fixed one, claim your free static domain in the ngrok dashboard and set `NGROK_DOMAIN` in `.env`.
- Free ngrok shows visitors a one-time "You are about to visit" page; they click **Visit Site**.
- Anyone signed in can start audits, which run on this machine.

How it connects to the engine:

- **Start Audit** writes a one-row targets CSV for that audit and runs
  `playwright test --config=playwright.config.ts --project=<viewport>...` with `TARGETS_CSV` pointing at
  it, so `test-data/audit-targets.csv` is never modified. Saved websites are read from that CSV.
- `reporters/progress-reporter.ts` streams per-test progress to the backend. It is enabled only when
  `AUDIT_PROGRESS_FILE` is set, so command-line runs are unaffected.
- Audits share `reports/`, `screenshots/` and the page inventory, so **one audit runs at a time**.
  When an audit ends, its reports and the screenshots it captured are copied to
  `backend/data/audits/<audit-id>/`, so history keeps working after later runs overwrite `reports/`.
- Dashboard runs set `AUDIT_FAIL_ON_SEVERITY=Off`: findings appear in the dashboard instead of failing
  the job.

Backend settings (in `.env`): `BACKEND_HOST` (default `127.0.0.1`), `BACKEND_PORT` (default `4300`),
`AUDIT_MAX_PAGES_LIMIT` (default `200`), `AUDIT_MAX_DEPTH_LIMIT` (default `6`), `AUDIT_JOB_TIMEOUT_MS`,
and `AUDIT_ALLOW_PRIVATE_TARGETS` (default `false`).

Security notes:

- Every API route, report and screenshot requires a signed-in session (httpOnly cookie, 12 hours).
  Five failed sign-ins from one address lock that address out for 15 minutes.
- Start URLs that resolve to localhost, private networks or cloud metadata endpoints are rejected,
  including through redirects of the start URL. The engine's crawler follows same-domain links only,
  but it does not re-check addresses during the crawl.
- The backend binds to `127.0.0.1` by default. Before exposing it on a network, put it behind HTTPS
  and replace the single shared account with real user management.

## What Runs

The audit flow is automatic:

1. `global-setup.ts` reads enabled rows from `test-data/audit-targets.csv`.
2. Each target is crawled from its base URL, XML sitemaps, HTML sitemaps, header links, footer links, breadcrumbs, and internal links.
   Links found directly on the configured base page are prioritized before sitemap-only URLs when `maxPages` is reached.
3. `tests/website-audit.spec.ts` creates an audit test for each discovered URL.
4. Playwright projects execute the same test across:
   - Desktop Full HD `1920 x 1080`
   - Mobile Portrait `393 x 852`
   - Mobile Landscape `852 x 393`
   - iPad Pro Portrait `1024 x 1366`
   - iPad Pro Landscape `1366 x 1024`
5. Each test captures screenshots, issues, console/network findings, SEO data, accessibility violations, image/link/video problems, forms, buttons, and performance metrics.
6. `global-teardown.ts` aggregates all raw results into per-site HTML reports and a batch summary.

Button visibility findings include a dedicated annotated screenshot, copied CSS selector, and element identification details (label, tag, computed visibility, and rendered size). If a hidden control has no rendered box, the evidence marks its nearest visible container and explains that the control itself has no visible location to outline. Button findings do not reuse unrelated page screenshots.

Button validation also discovers icon-only links and controls (including Font Awesome and back-to-top patterns) without treating ordinary text navigation links as buttons. It checks accessible names, icon pseudo-elements/images/SVGs and loaded icon-font state, and target dimensions. Recognized back-to-top controls are checked after scrolling; activation is attempted only for a safe same-page top link or a `javascript:void(0)` control explicitly identified as back-to-top, and the original scroll position is restored. Generic button accessible-name findings are Medium on desktop and Suggestions on mobile and iPad. These findings use the existing button issue/evidence format; the site-wide accessibility issue filter and other audit categories are unchanged.

The visual audit separately checks visible form controls and form-less filter/control groups sharing a horizontal row for vertical-center drift. Findings include per-control bounding boxes, the measured center spread and tolerance, and highlighted control evidence. Standalone controls are only compared when they share a local container, avoiding page-wide comparisons; stacked layouts and rows with fewer than three controls are ignored. This additive check does not change the existing DOM detector result cap or form label/input alignment check.

When a navigation returns HTTP 4xx/5xx, the audit reports the deployment response and skips page-content checks for that viewport. CAPTCHA/security challenge pages are also detected by their URL, title, or challenge text, including HTTP 202 challenge responses and meta-refresh navigation. The crawler retains the originally requested URL, stops discovering links from the challenge, and reports one high-severity access-blocked finding with the challenge URL and screenshot evidence instead of reporting missing page regions. The framework does not attempt to solve or bypass CAPTCHA; ask the site administrator to allowlist the authorized audit runner or provide an approved staging environment. This prevents access-denied, challenge, or server-error pages from being misreported as missing headers, footers, or content. The header-logo link is checked separately, including off-site destinations and its complete HTTP redirect chain; an off-site final destination is reported as a high-severity link issue.

### Precision-first search/filter functional checks

On Desktop Full HD, the audit looks for same-origin `GET` forms with clearly labeled single-select filters and a search/filter submit control. It creates cases from filter values explicitly present in listing records, then checks them against an unfiltered baseline. A visible baseline record proves that at least one match exists; the baseline does not need to expose the entire dataset. A reported baseline count must not contradict the extracted records. To report missing results, the filtered page must settle without request/runtime errors, preserve the selected values, and either show a stable explicit empty state (with a zero count if it provides one) or expose a complete, non-paginated result set whose records can be checked. Failed requests, HTTP errors, JavaScript/console errors, ambiguous records, unstable results, and incomplete filtered results cause the check to be **Not verified**, not a defect.

This intentionally favors precision over coverage. Many sites will be skipped unless their markup exposes a complete count and labeled record attributes; the check does not guess whether a zero-result message is wrong. It only uses safe-looking, same-origin GET search forms, never submits POST forms, and caps generated filter cases per page. No browser-only detector can guarantee zero false positives against incorrect source data or dishonest/inaccurate result counts, so findings should still be reviewed as site behavior changes.

## Reports

After `npm run audit`, open the custom audit results with:

```bash
npm run show-report
```

This opens the default custom audit report at `reports/website-audit-report.html` in the system browser.

Available report files include:

- `reports/website-audit-report.html`
- `reports/batch-summary.html`
- `reports/<target-name>/website-audit-report.html`
- `reports/<target-name>/broken-links-report.html`
- `reports/<target-name>/broken-images-report.html`
- `reports/<target-name>/video-report.html`
- `reports/<target-name>/responsive-report.html`
- `reports/<target-name>/performance-report.html`
- `reports/accessibility-report.html` and `reports/seo-report.html`
- `reports/<target-name>/accessibility-report.html` and `reports/<target-name>/seo-report.html`

The custom dashboard is the canonical report opened by `npm run show-report`. Each generated
dashboard includes current severity charts, a historical severity trend stored under
`reports/history/severity-history.json`, page-level drill-down links, screenshot/video evidence,
JSON and Excel export buttons, and a light/dark theme switch that follows the system theme until
changed. Exports contain the currently visible findings after applying the dashboard filters. Set
`REPORT_HISTORY_RETENTION` in `.env` to control how many run snapshots are retained.

The report sections are linked: summary figures, severity bars, page cards and the findings counts
in **Page executions** filter the issue list and jump to it, and each issue links to its page
execution rows. User-visible visual, responsive, and component findings are listed before crawl and
metadata findings. The same problem found in several viewports is shown as one issue card listing every
affected viewport. Selecting a viewport in the filter also limits screenshots to that viewport: issue
evidence and **Page executions** rows of other viewports are hidden. The dashboard does the same in
its Issues and **Pages and screenshots** tabs, which share one viewport filter. **Download PDF** in the report header downloads a PDF rendered by the dashboard
backend (`GET /api/audits/:id/report.pdf`); when a report file is opened directly from disk, the
button opens the browser's print dialog, where it can be saved as a PDF.

Findings with the same severity, category, and issue type are consolidated into one issue per target,
across components, source pages, and viewports. The grouped issue retains affected selectors, pages,
viewports, individual finding details, and relevant evidence, and remains available when filtering by
any affected page. Destination-specific link failures remain separate for each destination. HTTP
failures are rechecked through browser navigation before they are reported, so browser-accessible
destinations aren't flagged from a request-only failure. Confirmed broken internal links are High
severity; the report doesn't attach a misleading screenshot when the source link is hidden in a
collapsed menu.

Visual issue evidence includes an annotated defect-region derivative and, when available, the
unmodified original capture. Use the `View annotated` action to locate the defect quickly and
`Original` to inspect the source image at its preserved quality. Long selectors, URLs, diagnostics,
and JSON details wrap or scroll inside their own report regions so they cannot overlap neighboring
cards or push screenshots outside the page layout.

Issue titles and page URLs include copy icons with accessible labels and clipboard fallback support.
The dashboard keeps Excel as the primary spreadsheet export, alongside JSON export. Toolbar actions
remain aligned in one controlled row. The audit viewport matrix is Desktop Full HD `1920 x 1080`,
Mobile Portrait `393 x 852`, Mobile Landscape `852 x 393`, iPad Pro Portrait `1024 x 1366`, and
iPad Pro Landscape `1366 x 1024`.

Screenshots are stored in `screenshots/`. Raw results are stored in `reports/raw-results/`.

### Assertion register

Every audit records an **Assertion Register** in the **Assertions** sheet of the Excel report and in
the JSON report (it is not shown in the HTML report). Unlike the findings, it includes both PASS and
FAIL records. Each record identifies the component and check name and includes the
expected result, actual result, plain-language comment, severity, recommendation, page, viewport,
timestamp, stable element locator, bounding box, available response/console data, and screenshot
evidence. This makes the same report useful to QA, engineering, product, and business readers.
The configured Playwright test viewport (for example, `Desktop Full HD — 1920 × 1080`) is recorded
on findings, assertion records, page executions, and Playwright test annotations. The report also
shows a separate content-adapted layout viewport when a mobile page expands `window.innerWidth` due
to viewport metadata, shrink-to-fit behavior, or minimum-width content. Screenshot dimensions and
the primary test viewport label always reflect the Playwright project configuration.

Example rendered record:

```text
Component: Image
Check: Image rendering
Result: FAIL
Severity: High
Expected: Complete image with natural dimensions greater than zero
Actual: complete=true, natural=0x0
Comment: Image failed to render.
Recommendation: Verify the image URL, format, and deployment.
```

`utils/assertionFactory.ts` is the shared typed assertion-to-report adapter.
`audits/ComponentAssertionAudit.ts` applies reusable, non-submitting component assertions.

### Layout-shift detection

The framework uses `LAYOUT_MODE=humanVision` by default. In this mode, layout movement is treated
like a senior QA reviewer would treat it: browser CLS is collected, but it is supporting evidence
only. CLS alone does not create a failing finding when no visible element movement is detected.

The framework uses three complementary signals:

1. Browser CLS from `performance.getEntriesByType('layout-shift')` is retained in metrics and evidence.
2. In-load snapshots detect persistent movement after fonts are ready and a visual stability window passes.
3. Equivalent-load snapshots detect server-rendered/random instability that occurs only after reload.

The second rule is required for `/shifting_content/menu`: that page chooses a position during each
request and remains stable afterward, so its browser CLS can correctly be `0` even though users see
the menu jump between visits. Shift evidence records the unique DOM locator plus before/after boxes
and delta. Element, before-state, and post-shift screenshots are attached to the finding.

Human-vision thresholds are configurable in `config/auditConfig.ts` and through `.env`:

- `LAYOUT_MODE=humanVision` or `strict`
- `LAYOUT_WARNING_PX=25`
- `LAYOUT_FAIL_PX=40`
- `LAYOUT_CRITICAL_PX=60`
- `LAYOUT_VIEWPORT_PERCENT=5`
- `LAYOUT_PERSISTENCE_MS=500`
- `LAYOUT_STABILITY_WINDOW_MS=750`
- `LAYOUT_IGNORE_SELECTORS` as a pipe-separated selector list

The default ignore list excludes common dynamic UI such as cookie banners, chat widgets, toast
notifications, advertisements, carousels, spinners, progress bars, and fixed or sticky layers.
Strict mode keeps the legacy detector sensitivity for teams that intentionally want very small
movements reported.

### Visual quality detection

Raster images are compared at their natural and displayed dimensions; enlargement beyond the configured tolerance creates an `Upscaled Image` finding. A luminance-based canvas Laplacian score detects low-sharpness raster assets, with downloaded-byte fallback for cross-origin CDN images that taint a DOM canvas. SVG and animated GIF assets are excluded from blur scoring. Every image-quality finding includes its selector, dimensions or score, expected and actual values, remediation, and screenshot evidence.

Repeated layouts are evaluated for grid/card column alignment, same-row height mismatch, inconsistent horizontal or vertical gaps, and label/input alignment. These checks augment the existing overlap, clipping, overflow, obstruction, empty-container, distortion, and layout-shift detectors.

Mobile and iPad visual audits also flag large, mostly empty in-page regions as excessive responsive whitespace. The check is limited to those viewport profiles, requires a substantial visible region with no meaningful content, and assigns High severity when the empty area occupies a large share of the viewport.

### Video validation

Native video players and identified embeds—including YouTube, Vimeo, Wistia, Dailymotion, Loom, Vidyard, Brightcove, JW Player, and Twitch—are validated as user-facing media components. When no player is present initially, the framework may activate a visible, explicitly identified video launcher, including an icon-only control near a “Watch/Play video” heading. Linked images with ordinary labels (such as company logos) are not treated as video controls solely because broader page copy mentions video. Activated launchers are checked for a resulting player; embedded provider error messages such as “Video unavailable” produce a High-severity finding. Detected modal close controls are also validated. For each embedded player, overlapping load, provider, and browser-security failures are consolidated into one finding with the individual causes retained in its details. The framework reports realistic playback defects such as missing sources, HTTP failures, incorrect MIME types, unavailable provider videos, unsupported codecs, hidden or clipped players, disabled or unresponsive play controls, blocked autoplay without a manual fallback, stuck loading indicators, black frames, frozen frames, stalled playback, stuck poster overlays, CORS playback failures, and blocked embedded players. Video findings are written to the main website report and `video-report.html` with selector, expected and actual behavior, severity, recommendation, technical details, and available screenshot evidence.

## Configuration

Use `.env` for runtime configuration:

```env
TARGETS_CSV=test-data/audit-targets.csv
MAX_PAGES=75
MAX_DEPTH=4
AUDIT_WORKERS=2
API_VALIDATION_CONCURRENCY=8
IMAGE_BLUR_SHARPNESS_THRESHOLD=24
IMAGE_UPSCALE_TOLERANCE=1.15
CONTEXT_MENU_EXPECTED_ALERT_TEXT=You selected a context menu
AUDIT_FAIL_ON_SEVERITY=Medium
GLOBAL_TIMEOUT_MS=10800000
LINK_CHECK_LIMIT_PER_PAGE=150
SCREENSHOT_MODE=on
LAYOUT_MODE=humanVision
LAYOUT_WARNING_PX=25
LAYOUT_FAIL_PX=40
LAYOUT_CRITICAL_PX=60
LAYOUT_VIEWPORT_PERCENT=5
LAYOUT_PERSISTENCE_MS=500
LAYOUT_STABILITY_WINDOW_MS=750
```

### Reuse an approved browser session

Some sites grant access to a browser only after a human verification step. Run
`npm run auth:save -- https://your-site.example/`. A visible Playwright browser opens;
complete the site's normal verification there, return to the terminal, and press Enter to save the
session to `test-data/audit-storage-state.json`. The crawler, audit browser, and API link checks will
then use the saved cookies and local storage. To use a different path, set
`AUDIT_STORAGE_STATE=path/to/state.json` in `.env`; restart the dashboard/backend if you change
that setting while it is running. Session files are credentials: keep them private, do not
commit or share them, and regenerate them when the site expires the session. The runner does not
solve or bypass verification challenges.

The CSV supports `name,url,enabled,maxPages,maxDepth`. Blank `name` values are generated from the hostname. Blank `maxPages` and `maxDepth` values fall back to `.env`. Rows with `enabled=false` are skipped.

For every target, the framework stays on the same domain, removes duplicate URLs, handles redirects, and skips unsafe or irrelevant URLs such as logout, mailto, tel, JavaScript, checkout, delete, and remove links.

## Architecture

- `crawlers/WebsiteCrawler.ts` discovers the page inventory.
- `audits/` contains visual, responsive, accessibility, SEO, performance, technical, and generic component assertion engines.
- `audits/ContentIntegrityAudit.ts` detects visible raw structural/script tags, encoded HTML, PHP diagnostics, stack traces, unresolved template expressions, and CMS shortcodes while excluding pre/code elements, Markdown fences, syntax-highlighted blocks, and explicit audit opt-outs.
- `validators/` contains header, footer, link, image, video, form, and button validators.
- `validators/ContextMenuValidator.ts` non-destructively verifies context-menu hotspots, right-click dispatch, alert appearance, exact alert text, and alert acceptance.
- `utils/` contains logging, evidence capture, DOM defect detection, severity classification, URL normalization, and file helpers.
- `reporters/HtmlReportGenerator.ts` creates executive and topic-specific HTML reports.
- `fixtures/audit-fixtures.ts` collects browser console and network signals.

## CI/CD

The GitHub Actions workflow runs on pull requests, manual dispatch, and a nightly schedule. Pull requests read `test-data/audit-targets-pr.csv`; scheduled and manual runs read `test-data/audit-targets.csv`. Both CSVs must contain at least one enabled, approved target or setup fails with a clear error.

Every run uploads a `website-audit-reports` artifact containing the custom combined and per-site HTML reports, JSON/XLS summaries, raw results, history, screenshots, traces, and logs. Manual and scheduled runs also publish the interactive `reports/website-audit-report.html` dashboard to GitHub Pages. The **Publish audit dashboard** job summary links to the published dashboard. Pull-request runs remain artifact-only and do not deploy Pages.

The Pages bundle preserves the `reports/` and `screenshots/` layout so relative evidence links in the dashboard work. It includes generated HTML/XLS reports and screenshots, but excludes raw result JSON, logs, and traces. Each deployment replaces the previous Pages dashboard; use the downloadable workflow artifact for a run-specific copy.

To enable deployment, a repository administrator must set **Settings → Pages → Build and deployment → Source** to **GitHub Actions** once. The report and screenshots published to Pages are publicly accessible; do not publish audit targets or evidence containing private information.

CI defaults to `AUDIT_FAIL_ON_SEVERITY=Medium` and a three-hour audit timeout. Override these through GitHub Actions repository variables `AUDIT_FAIL_ON_SEVERITY` and `GLOBAL_TIMEOUT_MS`. The job runs the TypeScript build and ESLint before the audit. A generated report is still published when the audit fails its quality gate, and the workflow preserves the audit failure status after deployment.

## Running on a small server (2 cores / 4 GB RAM / 2 GB swap)

`.env.example` is tuned for this size. Measured there with 2 workers:

|                                                  | Value                            |
| ------------------------------------------------ | -------------------------------- |
| Time per page per viewport                       | ~31 s (heavy pages up to ~2 min) |
| Pages per hour, all 5 viewports                  | ~23                              |
| Peak memory while testing                        | ~1.5 GB                          |
| Peak memory while building reports for 200 pages | ~2.7 GB                          |

What keeps it stable:

- **One audit at a time.** Every run shares `reports/`, `screenshots/` and the page inventory. A lock file (`reports/.audit-run.lock`) refuses a second run, from the command line or the dashboard, while one is in progress. A lock left by a crashed run is taken over automatically. Don't run `npm ci` while an audit is running.
- **Workers = CPU cores.** Each worker drives its own Chromium.
- **No retries, traces or videos by default.** Findings fail tests on purpose, so retries only repeat work. Trace and video recording costs ~30% run time and ~30 MB per page with findings. Turn them on with `TRACE_MODE` / `VIDEO_MODE` only to debug the engine.
- **2.5 GB heap for the engine.** Report generation holds every result in memory. Node's default heap on a 4 GB server (~1 GB) runs out at roughly 100–200 pages.
- **Page budget.** The dashboard rejects audits above `AUDIT_MAX_PAGES_LIMIT` (60), which fits the 3-hour `GLOBAL_TIMEOUT_MS`.
- **Screenshots are cleared at the start of each run.** The dashboard copies each audit's evidence into `backend/data/audits/` first.

What makes it fast (detection rules and their waits are unchanged):

- **Each link is checked once per run.** A link's status depends only on its URL, so the result is shared on disk (`reports/.link-cache/`, deleted at the end of the run) by every page, viewport and worker. Timeouts and network errors are never shared; they are re-checked.
- **Sites are crawled in parallel**, one per worker (`AUDIT_WORKERS`). Each site is still crawled exactly as before.
- **No pointless network waits for evidence.** If a page's network never goes idle within 10 s of loading (analytics, chat widgets), screenshot preparation skips its extra 5 s `networkidle` wait. The waits used by detection, including the reload check, still run.
- **The quality gate reuses the results report generation already loaded**, instead of parsing every raw file again.

## Docker

Build and run:

```bash
docker build -t website-audit .
docker run --rm --cpus=2 --memory=4g --memory-swap=6g --shm-size=1g --env-file .env -v "%cd%/test-data:/app/test-data" -v "%cd%/reports:/app/reports" -v "%cd%/screenshots:/app/screenshots" website-audit
```

`.dockerignore` keeps `.env` (your dashboard password), `node_modules`, reports and saved audits out of the image; `--env-file .env` passes the settings at run time instead.

`--shm-size=1g` matters: Docker's default 64 MB of shared memory crashes Chromium on large pages.

## Quality Gates

The framework records findings rather than failing the entire audit on every issue. A page returning a server error fails its Playwright test because it prevents meaningful auditing. All other findings are reported with severity and suggested fixes.

Set `AUDIT_FAIL_ON_SEVERITY` to `Medium`, `High`, or `Critical` to fail the final audit when a finding at that severity or higher is present. Set it to `Off` to report findings without failing teardown. The legacy `AUDIT_FAIL_ON_HIGH_SEVERITY=true` setting remains supported and is treated as a `High` threshold when the new setting is absent.

Button targets smaller than the recommended touch size and button text that becomes unavailable on hover are reported as **Suggestions**, not bugs. Suggestions remain visible and filterable in the reports, but are excluded from bug totals, severity counts, health-score penalties, and quality-gate failures.
