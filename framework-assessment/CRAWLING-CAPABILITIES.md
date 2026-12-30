# Crawling capabilities

`WebsiteCrawler` starts at the CSV URL, probes common sitemap paths, recursively reads XML sitemap indexes and URL sets, parses simple HTML sitemap hrefs, then visits pages with Playwright and extracts header/nav/footer/breadcrumb/all-anchor links. `urlUtils.ts` normalizes URLs, restricts same domain, removes duplicates, skips mailto/tel/javascript/data/blob and logout-like or destructive paths, and excludes non-HTML extensions. Redirect final URLs are recorded.

The crawler uses breadth-first queueing and enforces target `maxPages` and `maxDepth`; defaults are 75 and 4. It waits for DOMContentLoaded and attempts network idle. CAPTCHA/access challenges are recorded. Optional storage state supports authenticated crawling.

Limitations: no guaranteed robots.txt policy, canonical URL strategy, parameter policy beyond normalization, sitemap discovery from robots.txt, authenticated workflow, infinite-scroll extraction, shadow DOM traversal, SPA route graph, or interaction-driven discovery. One shared page is used per crawl. Large sites are bounded by page/depth limits and sequential page visiting inside each crawler; browser workers parallelize audit tests, not necessarily one crawler per page. Dynamic links appearing after user actions may be missed.
