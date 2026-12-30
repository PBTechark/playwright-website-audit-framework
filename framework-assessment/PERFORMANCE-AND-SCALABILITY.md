# Performance and scalability

The repository exposes concurrency controls (`AUDIT_WORKERS`, crawl/API concurrency), Playwright workers, timeouts, retries, screenshots, traces/videos, report history and raw results. Historical JSON includes `startedAt`/`finishedAt`, but no repository-generated aggregate of page duration, CPU, memory, disk, or request/resource totals was found. Therefore average execution time and capacity at 10/50/100/400+ websites are unknown.

The default 2.5 GB Node heap, two workers, five viewport projects, full-page and defect evidence screenshots can create high I/O and memory pressure. Findings intentionally fail only when a quality-gate threshold is configured; retries re-run audits and can amplify cost. A credible benchmark should measure cold/warm browser startup, pages per worker, viewport count, screenshot bytes, report bytes, CPU/RAM, and timeout rate at 10/50/100/400 targets using a controlled local fixture corpus.
