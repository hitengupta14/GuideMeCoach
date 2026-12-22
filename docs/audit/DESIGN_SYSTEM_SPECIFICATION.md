# Design system specification

Working name: **Chalk & Iron**. A specification for approval; contrast figures are calculated, and the rest must be checked in rendered screens.

## 1. Colour

Components use role names, never raw colours.

### Dark theme (default)

| Role | Value | Contrast on canvas / surface / raised |
|---|---|---|
| `canvas` | `#0E1518` | |
| `surface` | `#162024` | |
| `raised` | `#1F2C31` | |
| `text` | `#EDF2EF` | 16.3 / 14.6 / 12.7 |
| `text-muted` | `#A3B3B1` | 8.5 / 7.6 / 6.6 |
| `action` | `#FFB224` | 10.2 / 9.2 / 8.0 |
| `on-action` | `#1A1200` | 10.3 on `action` |
| `info` | `#6CC5D9` | 9.3 / 8.4 / 7.3 |
| `success` | `#62D49A` | 10.0 / 9.0 / 7.8 |
| `caution` | `#F5D04C` | 12.3 / 11.1 / 9.6 |
| `danger` | `#FF8A7A` | 8.0 / 7.2 / 6.3 |
| `border-strong` | `#6B7F80` | 4.4 / 3.9 / 3.4 |

### Light theme

| Role | Value | Contrast on canvas / surface / raised |
|---|---|---|
| `canvas` | `#F3F6F4` | |
| `surface` | `#FFFFFF` | |
| `raised` | `#E8EDEA` | |
| `text` | `#11201F` | 15.4 / 16.8 / 14.2 |
| `text-muted` | `#4A5C5B` | 6.5 / 7.1 / 6.0 |
| `action` (text, icons) | `#8A5200` | 5.9 / 6.4 / 5.4 |
| `action-fill` | `#FFB224` with `#1A1200` text | 10.3 |
| `info` | `#0B647A` | 6.2 / 6.7 / 5.7 |
| `success` | `#14693F` | 6.2 / 6.7 / 5.7 |
| `caution` | `#735300` | 6.5 / 7.1 / 6.0 |
| `danger` | `#B3261E` | 6.0 / 6.5 / 5.5 |
| `border-strong` | `#6F8180` | 3.8 / 4.1 / 3.5 |

Text needs at least 4.5:1. Control borders and meaningful icons need at least 3:1. All pairs above pass. In the light theme, marigold fills also need a `border-strong` outline.

### Plate colours

Used only to show load, and always with the number.

| Plate | Colour | Note |
|---|---|---|
| 25 kg | `#E5484D` | |
| 20 kg | `#4C8DF6` | |
| 15 kg | `#F5D04C` | Outline needed in light theme |
| 10 kg | `#3FB97A` | Outline needed in light theme |
| 5 kg | `#EDF2EF` | Outline needed in light theme |

Plate red is not an error colour, and plate green does not mean success.

## 2. Typography

| Use | Font | Reason |
|---|---|---|
| Headings and numbers | Archivo | Sturdy at large sizes, several widths |
| Body and controls | Hind | Readable, and supports Devanagari for future Hindi |

Load both through `next/font`, which needs no new dependency. Confirm that numerals line up in tables before final choice.

| Token | Size / line height | Use |
|---|---|---|
| `metric` | 56 / 56 | Current weight or reps |
| `display` | 40 / 44 | Landing heading |
| `title` | 28 / 34 | Page title |
| `heading` | 20 / 28 | Section |
| `body` | 16 / 24 | Default |
| `small` | 14 / 20 | Supporting text; the minimum |

Use sentence case and lines of about 65 characters.

## 3. Spacing and layout

- Scale: 4, 8, 12, 16, 24, 32, 48, 64.
- Page margin: 16 on phones, 24 on tablets, 32 on desktop.
- Content width: 1,120; reading width: 680.
- Breakpoints follow Tailwind defaults.

## 4. Shape and elevation

- Corners: 6 for inputs, 10 for panels, full for status pills.
- Separate areas with surface tone and spacing first. Use a shadow only for things that float.
- Do not put cards inside cards.

## 5. Icons

Use lucide everywhere and remove heroicons gradually. Sizes 16, 20 and 24. An icon without text needs an accessible name. Never use emoji as interface icons.

### The logo

The mark is a marigold (`action-fill`) "G" drawn like the face of a weight plate. Its crossbar leads in to a dot at the centre, the coach guiding you to the goal. It sits on a dark canvas tile, so it looks the same in both themes. Next to the mark, the name "GuideMeCoach" is live text in the display face, not part of the image. The mark is decorative (`alt=""`) wherever the name is beside it.

Every logo file is made by `node scripts/generate-brand-assets.mjs` from one drawing in that script. To change the logo, edit the drawing there and run the script again. Never edit the files it writes:

- `public/brand/guidemecoach-mark.svg` and `.png`: the mark used in pages and in the Razorpay checkout.
- `public/brand/guidemecoach-logo.svg`: the mark with the name, for use outside the app.
- `src/app/favicon.ico`, `src/app/icon.svg`, `src/app/apple-icon.png`: browser and home-screen icons, which Next.js links from these file names.
- `mobile/assets/icon.png`: the app-store icon, a full opaque square because the stores round the corners.
- `mobile/assets/adaptive-icon.png`: the Android foreground. The app's `backgroundColor` in `mobile/app.json` is the same dark canvas.
- `mobile/assets/brand-mark.png`: the mark shown in the app by `BrandMark`.

## 6. Motion

- 120 ms for feedback, 200 ms for panels, 320 ms at most.
- Motion must explain a change: a set completing, or a panel opening.
- With reduced motion requested, replace movement with an instant change.

## 7. Buttons

| Type | Use |
|---|---|
| Primary | The one main action |
| Secondary | Alternatives |
| Quiet | Low-priority actions |
| Danger | Destructive actions, with confirmation |

Minimum height is 44; 56 in the logger. Loading keeps the width and label. A disabled button has its reason nearby.

## 8. Forms

- Visible label, optional hint, then error, all linked to the field.
- Validate on leaving a field, and again on submit.
- On failure, focus the first error and keep all input.
- Number fields show units and open the decimal keypad.

## 9. Navigation

Bottom bar with five labelled items on phones; side rail on desktop. Mark the current page visually and with `aria-current`. Provide a "skip to content" link.

As built (Stage 4): desktop shows the five destinations in the header instead of a side rail. With only five items and a 70rem content width, a rail would take width from the logger and the charts for no gain, and one header serves both signed-in and signed-out pages. Pages inside a destination appear as a row of section tabs under the header on every screen size. Source: `src/components/nav/`.

## 10. Panels and lists

Use rows for repeated items and panels for distinct topics. If a whole row is clickable, it must contain one link, not nested buttons.

## 11. Tables

Real table markup, sortable headers, right-aligned numbers. On phones show two or three key values and open the rest.

## 12. Charts

- Keep chart.js.
- One message per chart, with that message as its title.
- Label lines directly and never depend on colour alone.
- Include a text summary and a table view.

## 13. Dialogs and sheets

Use headlessui. Trap focus, close on Escape and return focus. Replace all 56 browser `alert` and `confirm` calls.

## 14. Notifications

Mount one toast region per app. Toasts confirm small actions. Errors that need a decision stay on the page. Never hide payment or safety information in a toast.

## 15. Loading

Use skeletons shaped like the content. For AI work over a few seconds, say what is happening and allow leaving the page.

## 16. Empty, error and locked states

| State | Must include |
|---|---|
| Empty | What will appear, and how to start |
| Error | What failed, what is safe, retry |
| Offline | What is saved on the device, when it will sync |
| Locked | What the feature does, the price, what remains free |

One failed panel must not replace the page.

## 17. Training components

| Component | Behaviour |
|---|---|
| Set row | Previous result, weight, reps, effort, save state |
| Load stepper | Plus, minus and typed decimals |
| Plate stack | Plates per side, with text equivalent |
| Rest timer | Survives screen lock; optional sound and vibration |
| Pain control | Always visible during a session |
| Session summary | One highlight and the next session |

## 18. AI components

| Component | Behaviour |
|---|---|
| Reason line | States the data used |
| Proposal card | Before, after, accept, decline |
| Safety notice | Plain advice; cannot be dismissed by accident |
| Failure state | Says no credit was used, once that is true |

## 19. Accessibility

- WCAG 2.2 AA for new and migrated screens.
- Full keyboard use, with a visible 2-pixel focus ring in `text` colour.
- Works at 200% text size and 320 pixels wide.
- Announce saved sets, timers and errors to screen readers.
- Test with VoiceOver and TalkBack before each destination ships.

## 20. Content and governance

Write short, direct text. Name the action on the button: "Save workout", not "Submit". Describe effort and pain without judgement.

Tokens live in one source used by web and mobile. A component enters the system when two screens need it, and needs all states, both themes, keyboard support and a test. New colours or sizes need a documented reason. No separate component library or new styling dependency is proposed.
