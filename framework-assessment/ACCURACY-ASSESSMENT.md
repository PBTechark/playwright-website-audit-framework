# Accuracy assessment

## Result

Precision, recall, F1, specificity, false-positive rate, false-negative rate, and overall accuracy are **unknown**. The repository contains findings and screenshots, but no manual adjudication record mapping each finding to a confirmed defect, and no verified-negative inventory. Counting findings as true positives would be methodologically invalid.

## Evidence reviewed

`reports/website-audit-report.json` and per-target JSON files contain findings, severities, selectors, evidence paths, viewport names and timestamps. Examples include overlap and annotated screenshots for `ashmanco`, button-size evidence for `3springshospitality`, and cookie-preference visibility findings for `answermti`. These prove execution/output, not correctness. 47 JSON reports and 58 screenshots were present at assessment time.

## Required measurement protocol

Create a frozen corpus of defects and verified clean pages across all five viewports. Two reviewers should label each finding by root cause, with disagreements resolved. Then calculate TP/FP/FN/TN per category, viewport, component and website. Keep `Suggestion` separate from defect metrics. Record browser version, URL revision, run date, consent/auth state and dynamic-content exclusions.

## Risks observed

Generic selectors and geometry heuristics can flag intentional overlays, cookie controls, animation, ads or responsive off-canvas content. Conversely, inaccessible shadow DOM, canvas, cross-origin iframe internals, post-interaction states and unvisited SPA routes can be missed. Existing `issueGrouping.ts` has image and related issue normalization, but grouping correctness also needs labeled root-cause examples.
