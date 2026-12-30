# Framework capabilities

## Architecture

TypeScript/CommonJS Playwright Test project. `tests/website-audit.spec.ts` is the production test entry point; `playwright.config.ts` supplies five projects, retries, workers, global setup/teardown, Allure, maintenance and optional progress reporters. `WebsiteCrawler` uses Playwright browser pages plus `APIRequestContext`; `GenericPage` avoids page-specific objects. `audits/` contains Accessibility, ComponentAssertion, ContentIntegrity, Deployment, MisdirectedRequest, Performance, Responsive, SEO, Security, SearchFilter, Technical and Visual audits. `validators/` contains Button, ContextMenu, Footer, Form, Header, Image, Link, Popup, and Video validators.

## Verified inputs and limits

`utils/targetCsvReader.ts` reads `test-data/audit-targets.csv` (or `TARGETS_CSV`). Each row supports name, URL, enabled, maxPages and maxDepth. `auditConfig.ts` defaults to 75 pages, depth 4, two workers, 240s test timeout and one-hour global timeout. Optional storage state supports authenticated sessions. These limits are operational controls, not evidence of unlimited crawl capacity.

## Outputs

`reports/` contains custom HTML/JSON/XLS/history/raw results and Allure results; `screenshots/`, `traces/`, and `logs/` are evidence locations. Historical reports contain page, viewport, issue, severity, selector, evidence and timestamps. Trace/video are configurable and default off. Dockerfile and GitHub Actions are present; Docker browser installation/runtime was not executed in this assessment.

## Classification

Implemented: crawl, same-domain filtering, sitemap/HTML link extraction, viewport projects, DOM defect detection, screenshots, link/image/form/button/header/footer/popup/video validators, console/network signals, Axe, SEO, performance, severity, grouping, custom reports, Allure, retries, concurrency, CI.

Partial: redirect-chain reporting, SPA/deep-state discovery, sticky/menu behavior, keyboard accessibility, visual regression, performance benchmarking, auth/protected coverage, platform compatibility, scalability evidence, report accuracy.

Unsupported or unverified: LLM/AI reasoning, guaranteed exhaustive crawl, human-equivalent visual judgment, verified CMS/framework adapters, manually validated accuracy metrics, full WCAG conformance, load testing, and benchmarked 400+ website operation.
