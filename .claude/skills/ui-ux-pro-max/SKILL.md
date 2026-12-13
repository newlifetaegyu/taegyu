---
name: ui-ux-pro-max
description: "UI/UX quality checklist for reviewing or polishing this app's screens: accessibility, touch targets, contrast in light and dark mode, layout on small phones, typography, motion, forms, navigation. Use when building or changing UI, or when asked to review how a screen looks or feels."
---

# UI/UX Pro Max (checklist edition)

This is a trimmed copy of the `ui-ux-pro-max` skill by Next Level Builder
(https://github.com/nextlevelbuilder/ui-ux-pro-max-skill, MIT License, see `LICENSE`).
Only the two reference files are kept, unchanged, from upstream commit `a1f412b`. The searchable
database and its Python scripts (`scripts/search.py`, `data/*.csv`) are **not included**, so do
not try to run them. Any `--domain` or `--design-system` mention inside the references refers to
that missing tool and can be ignored.

## How to use it in this project

- `DESIGN.md` is the design brief and always wins. This skill does not choose styles, palettes
  or fonts for this app. Use it to **check and polish** what `DESIGN.md` already defines.
- Before finishing any UI change, go through the checklist below, then read
  `references/quick-reference.md` §1–§3 (CRITICAL and HIGH) as a final pass.
- For a full review, read `references/quick-reference.md` (all 10 categories) and the
  Pre-Delivery Checklist in `references/pro-rules.md`. The pro-rules file is written for native
  apps. Apply it to this mobile web app by meaning: pt and dp become CSS px, and safe areas
  become `env(safe-area-inset-*)`.
- Report findings first. Change the app only after the user agrees.

## Priority checklist (from the upstream skill)

| Priority | Category | Must have | Avoid |
|---|---|---|---|
| 1 | Accessibility | Text contrast 4.5:1, labels on icon-only buttons, visible focus | Removing focus rings |
| 2 | Touch & Interaction | Tap targets 44×44px, 8px+ between targets, press feedback | Hover-only actions, tiny targets |
| 3 | Performance | No layout shift, light main thread | Re-rendering on every keystroke |
| 4 | Style | One consistent style, SVG icons | Emoji as icons, mixed icon styles |
| 5 | Layout & Responsive | Works at 375px, no horizontal scroll, zoom allowed | Fixed widths, disabled zoom |
| 6 | Typography & Color | 16px inputs, semantic color tokens, tabular numbers | Gray-on-gray, raw hex in components |
| 7 | Animation | Motion explains a change, respects reduced motion | Decorative motion everywhere |
| 8 | Forms & Feedback | Visible labels, errors near the field, confirm destructive actions | Placeholder-only labels |
| 9 | Navigation | Current tab highlighted, predictable back, at most 5 bottom tabs | Hidden primary navigation |
| 10 | Charts & Data | Legends or labels, not color alone | Color-only meaning |

## How to check on this project

- Take screenshots at 375px and 430px wide, in dark and light theme. The test harness in
  `tests/run.js` shows how to open the app with Playwright.
- Compute contrast from the CSS variables in `DESIGN.md` against `--surface` and `--bg`.
- Do not use emoji anywhere in the UI.
