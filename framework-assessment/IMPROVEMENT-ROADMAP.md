# Improvement roadmap

## P0

1. Build a manually adjudicated golden corpus and compute category/viewport precision and recall. Current problem: no TP/FP/FN/TN evidence. Expected improvement: measurable trust and regression detection. Approach: versioned fixtures, two reviewers, JSON labels and CI metric gates.
2. Make crawl coverage explicit. Record discovered, visited, skipped, redirected, blocked and capped URLs with reasons; add robots/canonical/parameter policies and interaction hooks.

## P1

1. Add stateful component contracts for menus, accordions, tabs, modals, search and keyboard traversal without submitting forms.
2. Add cross-origin iframe boundaries, shadow-DOM policy, SPA route instrumentation and authenticated multi-state inventories.
3. Add stable performance collection with throttling and percentile reporting.

## P2

1. Add platform smoke fixtures for WordPress, React/Next, Vue, Angular, Shopify and Drupal; report only verified compatibility.
2. Improve root-cause grouping with semantic identity and preserve viewport occurrences.

## P3

1. Add benchmark harness for 10/50/100/400 targets, resource budgets and trend charts.
2. Add report links from findings to evidence, trace retention policy, and machine-readable coverage/accuracy dashboards.
