# Framework assessment

## Executive dashboard

| Metric | Verified result |
|---|---|
| Implemented testing capabilities | 20 capability areas (assessment count; see coverage report) |
| Partially implemented capabilities | 15 capability areas |
| Unsupported/unverified capabilities | 18 capability areas |
| Supported component categories | 5 broad categories: navigation/header, content/media, interactive controls, forms, footer |
| Verified website technology types | 0 platform-specific types; only browser-level compatibility is evidenced |
| Testing categories | 12 audit modules plus validators |
| Historical websites/pages | Not reliably derivable from retained reports; CSV contains 59 target rows, 9 enabled |
| Historical report files/screenshots | 47 JSON files / 58 screenshots found |
| Manually validated findings | 0 recorded in repository |
| Precision / recall / F1 / FPR / FNR | Unknown; no adjudicated confusion matrix |
| Viewport coverage | 1920x1080, 393x852, 852x393, 1024x1366, 1366x1024 configured |
| Average execution time/page | Unknown; timestamps exist in reports but no aggregate benchmark |

The framework is a substantial browser-audit engine, not a proven full-site QA oracle. It has real crawling, DOM defect heuristics, evidence capture, link/image/form/header/footer/button/popup/video checks, accessibility, SEO, performance, reporting, and CI integration. Coverage is bounded by CSV enablement, `MAX_PAGES`/`MAX_DEPTH`, selector heuristics, browser state, and the absence of an adjudicated accuracy dataset.

Evidence anchors: `playwright.config.ts`, `config/auditConfig.ts`, `crawlers/WebsiteCrawler.ts`, `tests/website-audit.spec.ts`, `audits/`, `validators/`, `reporters/`, `.github/workflows/website-audit.yml`, and `reports/website-audit-report.json`.

## Key conclusions

* Dynamic discovery is implemented, but “entire website” is not guaranteed: defaults are 75 pages and depth 4, and targets can be as low as one page.
* Responsive execution is configured for five viewports, but historical reports inspected are predominantly single-viewport runs; configuration is not proof of execution.
* The visual engine is heuristic/DOM based. It is useful for evidence-led triage, but there is no pixel-baseline comparison or human-label corpus establishing accuracy.
* Accessibility uses Axe integration in the audit path; keyboard behavior and all WCAG success criteria are not equivalent to an Axe scan.
* No AI/LLM integration was found.

See the companion reports in this directory for the detailed evidence and roadmap.
