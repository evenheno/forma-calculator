# Offline dependencies

- [Pico CSS 2.0.6](https://github.com/picocss/pico/blob/v2.0.6/css/pico.min.css) provides the base components, dialogs, buttons, typography and focus states.
- [Lucide 1.8.0](https://github.com/lucide-icons/lucide) supplies the paths in icons.json. Only the selected icons ship.
- [Terser, bundled by Next.js v15.4.2](https://github.com/vercel/next.js/tree/v15.4.2/packages/next/src/compiled/terser) is the standalone CommonJS minifier, renamed from bundle.min.js. It runs at build time only.

Keep each upstream license alongside its dependency. Runtime notices are also embedded in the generated page. The offline build uses Node's TypeScript stripping. Installing the locked TypeScript compiler adds strict checking.
