# Design system

One look for the battle screen, the garage and every dialog. The rules live in `client/index.html` (the `:root` variables and the rules above `#hud`); this page says what they are and how to use them. A new element is built from what is here: no new colours, corner styles, fonts or shadows.

## Principles

- **Dark and quiet.** Dark slate panels over the scene, light text, one accent. The game is the picture; the interface stays out of its way.
- **One accent.** Khaki yellow marks what matters now: the selected item, keys, the clock, titles, the main button. Never a second accent.
- **Team colours mean teams.** Red is always the USSR, blue always Germany. They are not used for anything else (not for "danger", not for decoration).
- **Short text.** A name and, where needed, one line. Details go into a hint, a tooltip or another screen.
- **Capitals for labels.** Titles, names, buttons and captions are uppercase with wide letter spacing; running text is not.

## Tokens

### Colour

| Variable                  | Value                           | Use                                                                                                                 |
| ------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `--hud-bg`                | `rgba(20, 24, 29, 0.86)`        | Panels over the scene                                                                                               |
| `rgb(20, 24, 29)`         |                                 | A modal's sheet: the same slate, opaque                                                                             |
| `--hud-tile`              | `rgba(255, 255, 255, 0.07)`     | Tiles and buttons inside a panel or sheet; hover: `0.12`                                                            |
| `--hud-edge`              | `rgba(255, 255, 255, 0.1)`      | The hairline edge of a panel, sheet or secondary button                                                             |
| `--line`                  | `rgba(236, 230, 210, 0.16)`     | Dividers: table rows, under a group heading                                                                         |
| `--ink`                   | `#ece6d2`                       | Text                                                                                                                |
| `--dim`                   | `#a9a494`                       | Secondary text: captions, notes, inactive items                                                                     |
| `--khaki`                 | `#d8c27a`                       | The accent                                                                                                          |
| `--khaki-dim`             | `rgba(216, 194, 122, 0.35)`     | Outline of an accent badge                                                                                          |
| `--on-accent`             | `#16190f`                       | Text on a khaki fill                                                                                                |
| `--team-red`              | `#f0392f`                       | USSR                                                                                                                |
| `--team-blue`             | `#2d8cf6`                       | Germany                                                                                                             |
| `--ok`, `--warn`, `--bad` | `#8fd36b`, `#e0a04a`, `#ff5a5a` | States in battle: will penetrate / may / will not, a kill, the killer, damage; `--bad` also for a form's error line |
| Backdrop                  | `rgba(6, 8, 7, 0.6)`            | Behind a modal                                                                                                      |

`--panel` and `--radius` are older values still used by a few battle elements; new work uses the `--hud-*` ones.

### Type

- Typeface: Roboto (the bundled `@fontsource-variable/roboto`, `--hud-font`), narrowed to `--hud-stretch` (87.5%). The only font.
- Sizes in use, px: 10 to 11 (captions), 12 to 13 (body, notes, tables), 14 to 16 (names, buttons), 18 (modal title), 22 to 26 (big numbers, the main button).

| Style                           | Size     | Weight | Case and spacing           | Colour |
| ------------------------------- | -------- | ------ | -------------------------- | ------ |
| Modal title                     | 18       | bold   | caps, `0.16em`             | khaki  |
| Panel heading                   | 13       | bold   | caps, `0.14em`             | khaki  |
| Name (card, tile, button)       | 12 to 15 | bold   | caps, `0.04em` to `0.06em` | ink    |
| Caption (`.cap`, group heading) | 10 to 11 | normal | caps, `0.08em` to `0.1em`  | dim    |
| Body                            | 13       | normal | as written                 | ink    |
| Note                            | 12 to 13 | normal | as written                 | dim    |

### Shape

- `--hud-radius` (6px): panels, sheets, the main buttons.
- `--hud-radius-s` (4px): tiles, cards, small buttons and badges inside them.
- Edges are 1px hairlines (`--hud-edge`). The only shadow is the glow of the main button.
- Spacing is in steps of 2: 8 to 12px between tiles, 12 to 14px panel padding, 22 to 28px sheet padding.

## States

| State                             | Look                                                                                    |
| --------------------------------- | --------------------------------------------------------------------------------------- |
| Hover, tile or card               | Background `0.12` white instead of `0.07`                                               |
| Hover, tile button or icon button | Khaki edge                                                                              |
| Selected                          | Khaki 1px edge plus a 1px inset khaki ring                                              |
| Disabled                          | Dim text on `--hud-bg` with the hairline edge (main button), or `0.25` opacity (arrows) |
| Nation tab, selected              | The team colour: its bottom bar, a tinted gradient, the emblem at full opacity          |

## Components

### Panel

`.panel` (battle) or `.gpanel` (garage): `--hud-bg`, a hairline edge, `--hud-radius`, 8 to 14px padding. A panel heading in khaki capitals.

### Modal

Every dialog of the garage and the battle (controls, statistics, sign-in, season, mode, weather, last battle report) is one modal. Do not build another.

```html
<div id="stats" class="modal" role="dialog" aria-modal="true" aria-labelledby="statsTitle">
  <div class="sheet">
    <button class="modal-x" aria-label="Закрыть">&times;</button>
    <h2 id="statsTitle">Статистика</h2>
    <div id="statsBody"></div>
  </div>
</div>
```

```ts
const modal = new Modal('stats') // client/src/hud/modal.ts
modal.open()
```

- Backdrop over the whole screen, the sheet in the middle: opaque slate, hairline edge, `--hud-radius`, 22 × 28px padding, 940px wide by default.
- Closed by the cross (`.modal-x`, top right), a click on the backdrop and Esc. Esc closes only the top modal. The focus goes into the sheet and back to the button that opened it; a battle starting closes every modal (`Modal.closeAll()`). `Modal.anyOpen()` tells the garage and the profile page not to take keys.
- A dialog's own rules only size its sheet and lay out its body (`#choice .sheet { width: auto }`); the frame, title and cross are never restyled.

### Picker (cards)

The season, mode and weather dialogs (`client/src/hud/choiceDialog.ts`, items in `client/src/hud/battleChoices.ts`): one row of cards, a picture (4:3) and a name. The picked card has the selected frame. One line under the row says what the card under the pointer is (or the picked one); a card without a note has none. Five cards are 176px wide; six or more are 156px with a smaller name. A random pick's picture is the other pictures side by side as vertical strips.

### Buttons

| Kind                     | Where                                                                                      | Look                                                                                                                                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Main (`.go`)             | «Сетевая игра» (Network game), «Локальная игра» (Local game)                               | An icon, a caps name (21px) over a 12px line, a chevron. Khaki fill, `--on-accent` text, a soft khaki glow; `.local` is the second one: lower, outlined, khaki text, and takes the fill when the first is disabled |
| Tile button (`.pick`)    | Battle choices, «Разбор последнего боя» (Last battle report)                               | `--hud-tile`, a caption over a caps name; hover: khaki edge                                                                                                                                                        |
| Icon button (`.helpbtn`) | Statistics, controls                                                                       | Square, `--hud-bg`, hairline edge, khaki icon                                                                                                                                                                      |
| Bar button (`.barbtn`)   | «Профиль» (Profile) in the garage's top bar, «В ангар» (To the hangar) on the profile page | The icon button's look with a caps label: a khaki icon or chevron; a guest's «Войти» (Sign in) in khaki                                                                                                            |
| Dialog button (`.btn`)   | Inside a modal: submit a form                                                              | Khaki fill, `--on-accent` 14px caps, `--hud-radius-s`; `.ghost`: `--hud-tile` with a hairline edge, khaki edge on hover                                                                                            |
| Tab (`.nation`)          | USSR, Germany                                                                              | Panel look, the emblem and the name only; selected in the team colour                                                                                                                                              |
| Arrow (`.arrow`)         | The vehicle row                                                                            | Narrow tile with a khaki chevron                                                                                                                                                                                   |
| Cross (`.modal-x`)       | Modal                                                                                      | 32px square, hairline edge, dim; hover: ink                                                                                                                                                                        |

### Page

A whole screen over the garage, for what is too much for a modal: today only «Профиль» (Profile, a registered player's page: `client/src/hud/profilePage.ts`, `#profile` in index.html). The garage's dark background under the garage's own top bar (the same title, subtitle and buttons on the right; only the statistics button is hidden), a row with «‹ В ангар» (To the hangar) and the page's title in the modal title style, then garage panels (`.gpanel`) in a grid: the account first (380px, on the left), then the battle history: the same view as the statistics dialog (`StatsView` in `client/src/hud/statsDialog.ts`, rules under `.statsview`). Esc and «В ангар» close it; the hangar is not drawn and takes no keys while it is open. Narrower than 1000px the columns stack.

### Forms

The sign-in dialog and the account panel of the profile page (rules under `.account` in index.html).

- **Field** (`label.field`): a caption over the input. The input is `--hud-tile` with a hairline edge, `--hud-radius-s`, 14px ink text; focused, a khaki edge.
- **Tabs**: two tiles side by side; the chosen one has the selected frame.
- Under the fields: a note in dim 12 to 13px, an error line in `--bad` (hidden when empty), then the dialog button. Good news is one khaki line at the top.
- Section headings inside a sheet: a caption with a `--line` under it.

### Touch and small screens

- **Touch buttons** (`#touch .tbtn`, `client/src/touch.ts`): the panel look, khaki caps or a khaki icon; held, a khaki edge and a `rgba(216, 194, 122, 0.16)` fill. The drive stick comes to the left thumb; fire, the sight and «Команды» (Signals) stand on the right; the pause, the scores and full screen in the top-left corner. No key letters on touch (`small.keys`, the shells' and consumables' keys).
- **A finger's size**: a touch target is at least 40px on a phone (the corner buttons), the consumables take a touch a little beyond their edge.
- **A phone on its side** (`max-height: 520px`): the battle's panels and cards and the garage's columns shrink with `zoom` (0.7, the feed 0.8), the minimap is 120px; the shells and the centre card stay in the middle, the trigger and the sight stand above the minimap, the quick commands right above the trigger and as wide; the panels in the bottom corners keep 16px from both edges (an iPhone's rounded corners); the garage's left column scrolls down to the vehicle's card. Insets are `--safe-l` / `--safe-r` (`env(safe-area-inset-*)`; `client/src/orientation.ts` clears the side an iPhone reports without a notch).
- **Layers**: names over the tanks, signal marks and pop-ups lie under every panel, card and button (`#labels`, `z-index: -1` in `#hud`).

### Other parts

- **«Поверните телефон» (Turn your phone)** (`#rotate`): a phone held upright gets this instead of the game, at once (a CSS rule): the loading screen's background, a khaki phone outline turning on its side, a caps khaki title, a line of ink and one of dim text, and a panel with how to install the game for this browser (the browser's own offer as a dialog button). Hidden once installed.
- **Key cap** (`kbd`): a small raised key, 28px high, `--hud-radius-s`, a thicker bottom edge. In the controls dialog and next to consumables.
- **Badge** (`#pickRole`): khaki caps text in a `--khaki-dim` outline, `--hud-radius-s`.
- **Stat bar**: a dim label, a 6px track (`rgba(0, 0, 0, 0.45)`) with a khaki fill, the number on the right.
- **Table**: 12 to 13px, dim header, `--line` between rows; the player's row or the selected row in khaki.
- **Signal ring** (`#radial`, held Q): equal sectors in `--hud-bg` around a hub, 4px apart, each with a khaki line icon over its label; the picked sector fills with khaki and the hub says «Отпустите Q» (Release Q). Sectors come from `SIGNAL_ORDER` (`game/ai/comms.ts`), icons from `SIGNAL_ICON` (`client/src/hud/signalMarks.ts`).
- **Signal mark** (`.tmark` over a tank's name, `.gmark` on the ground with a stem and the distance): the signal's icon in khaki and a short caps word on a `--hud-bg` tile with a `--khaki-dim` edge, `--hud-radius-s`; a call for help pulses.
- **Team markers**: a ring or a bar in the team colour; neutral objects (a neutral base) in khaki.

## Pictures

- Everything is drawn by the game. The only bundled pictures are shots of the game's own maps, made by `scripts/map-previews.mjs`: seasons (`client/src/assets/maps/<season>.webp`), weather (`client/src/assets/weather/<weather>.webp`) and the plan under the mode diagrams (`client/src/assets/maps/plan.webp`).
- WebP, at most twice the displayed size (400 × 300 for a card), about 10 to 15 KB each.
- Diagrams are inline SVG over a dimmed picture, in the team colours and khaki, with 2 to 2.5px strokes.

## Text

- The UI is in Russian; names and labels in capitals by CSS, not by typing them so.
- A dialog says the least it can: a name, and one line where the name is not enough.
