# Duplicate grouping assessment

`utils/issueGrouping.ts` provides stable issue keys and explicitly coalesces related image failures such as missing source, request failure, HTTP status, empty response, unrecognized payload, broken rendering and lazy-loading failure. `utils/issueFactory.ts` and report grouping supply normalized issue records.

This demonstrates root-cause intent for images, but it does not prove global correctness. Viewport grouping, same defect across pages, selector changes, or similar wording across unrelated components can still produce either duplicates or over-merging. The report corpus has no manually reviewed grouping benchmark. Recommendation: group by target, normalized URL, DOM identity/semantic component, category and root-cause family, while retaining every viewport occurrence as evidence.
