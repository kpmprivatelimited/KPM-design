# KPM Android and iOS UI system

The three independently buildable Expo apps share the KPM forest-green, gold and ivory palette, clearer typography, 48-point primary touch targets and safe-area aware layout. No service credentials or paid SDKs are introduced.

| App | Screen and interaction updates |
|---|---|
| Customer | Marketplace hero with bundled Naturals photography, larger product cards and detail imagery for matching coconut products, category icons, readable cart and account controls, accessible bottom tabs |
| Admin | Readable operations dashboard, quick access to every management area, larger partner review controls, distinctly labelled preview sign-in |
| Business partner | Readable stock and fulfilment overview, working filters for sample orders, improved touch targets and account menu |

## Platform behavior

Both platforms share the same React Native UI source. Safe-area insets are handled by react-native-safe-area-context, preventing overlap with notches and system navigation. Selected tabs expose accessibility state. The product artwork is bundled locally within the customer app and uses existing KPM illustrative product imagery; unrelated products retain their placeholder icon. No actual inventory, payment, admin or partner operations are activated by this UI-only change.

## Verification

CI runs TypeScript checks and Expo exports for both Android and iOS. Signed device builds and visual device testing are still required before publication. Inspect each app on narrow Android screens, notched iPhones and enlarged text settings before release.
