# Component coverage

| Component | Status | Evidence / limitation | Evidence capture |
|---|---|---|---|
| Logo/branding | Partial | Header validator/DOM selectors; no brand correctness oracle | General/header shots |
| Main navigation/footer links/breadcrumbs | Implemented | crawler extracts header/nav/footer/breadcrumb and LinkValidator checks URLs | screenshots/findings |
| Dropdown/mega menu/hamburger | Partial | Header/responsive heuristics; behavior depends on detectable controls | findings where emitted |
| Sticky/fixed header | Partial | DOM/layout detectors can flag geometry; no universal scroll contract | layout evidence |
| Headings/paragraphs/cards/grids | Implemented | DOM defect and content-integrity heuristics | annotated defect shots |
| Images/galleries | Implemented | ImageValidator checks source, delivery, rendering, alt and distortion; gallery semantics are not comprehensive | image evidence |
| Video/iframes/media | Partial | VideoValidator has provider and delivery checks; cross-origin internals are limited | video findings |
| Accordions/tabs/sliders | Partial | selector/DOM detection; no generic state matrix | limited |
| Links/anchors | Implemented | LinkValidator checks internal responses, fragments and navigation patterns | link report |
| Buttons/CTAs | Implemented | ButtonValidator checks visibility, enabled/clickability, label/target geometry | button evidence |
| Forms/fields | Partial | UI-only FormValidator; no submit, semantic completeness or business validation | form evidence |
| Search/filter | Partial | SearchFilterAudit exists but site-specific inference can miss custom controls | findings |
| Modals/popups/cookie consent | Partial | PopupValidator detects common patterns; third-party widgets vary | popup evidence |
| Footer/social/copyright | Partial | FooterValidator/DOM checks existence and links; content correctness not verified | footer shot |
| Chat/floating/third-party widgets | Partial | detectors intentionally ignore or classify several widget-like elements | layout evidence |
| Keyboard navigation | Partial | Axe/DOM signals; no complete tab-order and keyboard task suite | no universal evidence |
