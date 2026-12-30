# Testing types and issue detection

| Category | Result |
|---|---|
| DOM/layout defects, overlap, off-screen, overflow, clipping, empty regions, alignment | Implemented through `utils/domDetectors.ts`; heuristic and susceptible to dynamic/intentional layouts |
| Responsive | Implemented through `ResponsiveAudit` and five Playwright projects; execution depends on selected target/run |
| Visual evidence | Implemented screenshots and annotated evidence; pixel-perfect regression baseline is not proven |
| Broken links/4xx/5xx/anchors/redirects | Implemented in `LinkValidator`; redirect-chain/infinite-loop coverage is limited by navigation model |
| Images/alt/delivery/distortion | Implemented in `ImageValidator` |
| Console/JS/network failures | Implemented via `BrowserSignalCollector` and technical audits |
| Forms/buttons/header/footer/popups/context menu/video | Implemented validators, mostly generic heuristics |
| Accessibility | Axe integration plus DOM assertions; not a complete manual WCAG/keyboard audit |
| SEO | `SEOAudit`; title, description, canonical, headings, robots and OG checks are present |
| Performance | `PerformanceAudit`/`performanceMetrics`; metrics are collected, but no stable benchmark protocol |
| Security/deployment/content integrity/search/filter/misdirected requests | Modules and tests exist; scope is framework-specific and should not be treated as penetration testing |
| Load/stress testing and AI/LLM review | Not implemented/evidenced |
