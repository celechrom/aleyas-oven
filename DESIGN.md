# Design guide for Aleya's Oven

How the app should look and behave, so new screens match the old ones. Written in the [DESIGN.md](https://github.com/VoltAgent/awesome-design-md) format. The structure borrows from that collection's café guide (warm cream page, pill buttons, floating order button, − 0 + steppers). The colours, name and logo are the shop's own.

## Look

- **Warm, not white.** Cream page, white cards, cocoa-brown text. Dark mode uses warm near-blacks, never pure black.
- **One accent.** Berry pink marks what can be tapped or is selected. Green, amber and red only report a state (paid, deposit, unpaid or late) and always come with words.
- **One loud moment per page.** The pink summary panel on Orders. Everything else stays quiet.

| Token | Light | Dark | Used for |
|---|---|---|---|
| `--bg` | `#f7f1ea` | `#160f12` | page |
| `--card` | `#ffffff` | `#241a1e` | cards, sheets |
| `--field` | `#f4ece5` | `#33272c` | inputs |
| `--ink` | `#2b1b20` | `#f8efec` | text |
| `--muted` | `#6f5d62` | `#b9a5aa` | labels, details |
| `--accent` | `#b02870` | `#ff7ab9` | buttons, links, selected |

Use the tokens in `style.css`, never a raw colour. Text needs a contrast of at least 4.5:1.

## Type

The phone's own system font. Script is only for the shop name in the header. Page titles 1.85rem bold, card titles and day headings about 1rem semibold, labels .82rem. Money lines up with tabular numbers and always reads `RM 0.00`.

## Shapes

- Buttons are full pills and shrink to 95% when pressed. One filled button per card or sheet, the rest tinted or plain text.
- Cards have 16px corners and a whisper of shadow. Only the add button really floats.
- Everything tappable is at least 44px tall.

## Behaviour

- **Phones first.** Five tabs at the bottom and the add button above them, within reach of a thumb. From 700px wide, the tabs move to the top and the add button sits beside the title.
- **Tap, don't type.** Steppers for quantities, one-tap choices instead of dropdowns with two or three options, day buttons beside a date.
- **Sheets** slide up for forms. Their buttons, and any running total, stay in view at the bottom.
- **Undo over "are you sure".** Marking paid or done happens at once and offers Undo. Ask first only when something is erased for good.
- **Dates in words:** Today, Tomorrow, Sat, 2 Jan.
- **Empty pages** say what belongs there and how to start.
- Motion is short and switches off when the device asks for less.

## Words

Plain and short. "Orders", not "reservations". Customer invoices live on an order; what the shop buys lives under Supplies.
