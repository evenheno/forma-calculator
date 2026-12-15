# Forma · Desk calculator

[Public GitHub repository](https://github.com/evenheno/forma-calculator) · [Commit history](https://github.com/evenheno/forma-calculator/commits/main/)

A four-function calculator built in TypeScript for the [AI course entrance exercise](https://ai-course-premium-exam.vercel.app/). The submission includes a self-contained, offline HTML file. No backend, CDN, account or API key is required.

## Run it

**From the submission ZIP**, extract the archive and open `dist/index.html` in a recent browser. The page includes its JavaScript, CSS, icon paths and license notices.

**From GitHub**, use Git, Node.js 24 or newer and npm. Clone the public repository and enter the project directory.

```sh
git clone https://github.com/evenheno/forma-calculator.git
cd forma-calculator
```

**From the project root**, run the tests and build the page.

```sh
npm test
npm run build
```

Both commands run offline without an install. Open the generated `dist/index.html`. Node may print an experimental warning for its TypeScript stripping API. Type stripping does not check types.

For a strict source check, install the locked compiler and run the full suite.

```sh
npm ci
npm run check
```

The first command needs npm registry access or a populated cache. The second runs `npm run typecheck`, `npm test` and `npm run build`. The compiler checks the application under `src/`. Node runs the tests directly. The production build writes one HTML file, without a separate source map.

## How it works

Use the keypad, keyboard or touch. Calculations proceed from left to right like a desk calculator. For example, `2 + 3 × 4 =` gives **20**. Pressing another operator before entering the second operand replaces the previous operator. Pressing equals with no second operand reuses the first. Another equals repeats the last operation. Starting a new number after equals replaces the result.

| Action | Keyboard |
| --- | --- |
| Enter a number | 0–9, period or comma |
| Add, subtract, multiply, divide | +, −, *, / (X also multiplies) |
| Evaluate or repeat | Enter or = |
| Toggle sign, percent | F9, % |
| Erase last digit or cancel a pending operator | Backspace |
| Clear current calculation | Escape or Delete |
| View history, view shortcuts | H, ? |
| Focus and activate a button | Tab, then Space or Enter |

The copy icon copies the displayed number. If clipboard access is unavailable, the page offers a manual copy field. The history button recalls the last 30 successful calculations, including intermediate results. Select a row to reuse its exact value as a new starting point. AC leaves history intact. Clearing history or reloading removes it. Only the theme preference uses local storage, when available.

## Numerical decisions

- Decimal input becomes a reduced fraction of two BigInts. For instance, 0.1 + 0.2 is exactly 3/10. No expression strings are executed.
- The display accepts 12 digits including a leading zero. The sign and decimal point do not count. Further digits are ignored with a notice. Input preserves trailing zeros and a trailing decimal point during editing.
- A displayed ≈ indicates rounding to the available digits, with ties rounded away from zero. The engine retains the exact fraction for chaining and recall. Thus 1 ÷ 3 × 3 returns 1. Copying takes the displayed decimal.
- Division by zero, results too large to display, and nonzero values that would round to zero show an error. AC or a new number starts again.
- For addition and subtraction a percentage is relative to the left operand. For multiplication and division it is a fraction of 100. Try 200 − 10% = 180 and 80 × 25% = 20. History shows the effective operands.

## Project map

| File | Responsibility |
| --- | --- |
| `src/calculator.ts` | Pure state transitions, fraction arithmetic, formatting, history and errors |
| `src/main.ts` | Input, accessible output, segment rendering, clipboard and dialogs |
| `src/index.html`, `src/style.css` | Semantic controls and responsive light and dark themes using Pico CSS |
| `scripts/build.mjs` | Type stripping, joining the two modules, Terser compression and mangling, CSS and icon inlining |
| `tests/calculator.test.ts` | Table-driven arithmetic, 2,500 integer comparisons and state regressions |
| `tests/bundle.test.ts` | Build assertions and minified script checks with a small DOM adapter |
| `vendor/` | Pinned offline dependencies and license notices. See [vendor notes](vendor/README.md). |

The build handles one named import from the calculator engine. It checks that contract to avoid silently dropping dependencies. If the module graph grows, replace this small build step with a general-purpose bundler.

## Verification and AI use

The candidate selected a TypeScript web app, a UI library, a single optimized npm build, unit tests and a documented Git history. OpenAI Codex reviewed the brief, proposed the interface and arithmetic model, wrote the implementation and tests, ran checks, and prepared the documentation and archive. The initial prompt covered the calculator and tests. Follow-up requests covered publishing the source on GitHub, verifying the commit history and preparing the submission ZIP.

Feedback from the tools led to several changes. When registry access returned HTTP 403, the build was made independent of npm downloads. A failed CommonJS named import was replaced with a default import. An early test counted a CSS selector as a keypad button and was narrowed to button tags. The keyboard handler distinguishes Tab activation from mixed pointer and keyboard use.

The development run used Node 24 and TypeScript 5.9.3 from upstream compiler files. All 45 tests passed. The DOM adapter covers application behavior but cannot verify visual layout, platform clipboard permissions, touch behavior or screen reader output. A live browser preview was unavailable during development.

### Quick manual review

1. Open the built file offline. Check all four operations, including 7 ÷ 2 = 3.5.
2. Try 1 ÷ 0 and then enter 6 × 7. Confirm recovery to 42.
3. Click 2, type + 3 and press Enter. Check that the display reads 5.
4. Recall a result, copy it, switch themes, then close the shortcuts dialog with Escape.
5. Check a narrow phone viewport, Tab navigation, a 12-digit negative number and screen reader announcements.

The submission ZIP includes `Transcript.txt` and `COMMITS.md`. The personal transcript and generated files are excluded from Git. To review the development history in the repository, run `git log --reverse --format=fuller`.
