# Website compatibility

No platform-specific adapter, CMS API, or technology detector was found. The only defensible classification is browser-level compatibility based on rendered HTML.

| Website type | Classification | Basis |
|---|---|---|
| Custom HTML/CSS, Bootstrap, responsive corporate, landing, multi-page | Potentially compatible but unverified | generic browser/DOM crawling |
| React, Next.js, Vue, Angular, JavaScript-heavy, SPA | Partially supported | rendered pages can be audited; route/state discovery and hydration timing are not guaranteed |
| WordPress, Elementor, Gutenberg, Drupal, Shopify, WooCommerce | Potentially compatible but unverified | historical URLs include WordPress-like sites, but no platform verification or adapter |
| Healthcare, hospitality, directory/listing | Potentially compatible but unverified | content is generic; no domain-specific assertions |

No type can be called fully supported without a controlled compatibility matrix and manual acceptance results. E-commerce checkout/payment workflows are deliberately not exercised by the UI validators.
