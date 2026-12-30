# Responsive coverage

Configured projects in `config/auditConfig.ts`: Desktop Full HD 1920x1080; Mobile Portrait 393x852; Mobile Landscape 852x393; iPad Pro Portrait 1024x1366; iPad Pro Landscape 1366x1024. `ResponsiveAudit` and `domDetectors.ts` add mobile/tablet-sensitive heuristics.

This is strong configuration coverage, not proof that every historical page ran on every project. The inspected historical JSON examples were single-viewport executions. Reports include viewport and resolution fields, allowing per-viewport findings and evidence, but the assessment found no cross-viewport root-cause adjudication dataset. Browser projects use `isMobile`/touch flags for tablet profiles; this is a simulation, not device lab coverage.

Limitations: no guaranteed interaction matrix for menus, carousels, tabs, modals or sticky elements; no network throttling/device CPU profile; no baseline diff protocol; dynamic content can make comparisons unstable.
