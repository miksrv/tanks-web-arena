# Design system

One look for the battle screen, the garage and every dialog. The variables (`:root`) are in `client/index.html`, with the loading screen; the rules are in `client/src/styles/`, a file per screen, joined in order by `index.css` (a later file may refine an earlier one); this page says what they are and how to use them. A new element is built from what is here: no new colours, corner styles, fonts or shadows.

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
- The game's name alone (`.wordmark`: the loading screen, the garage's top bar) is Roboto at its narrowest (75%), bold, in `--khaki-brass` (khaki as brass, lit from above) with a drop shadow. Nothing else uses it.
- Sizes in use, px: 10 to 11 (captions), 12 to 13 (body, notes, tables), 14 to 16 (names, buttons), 18 (modal title), 22 to 26 (big numbers, the main button).

| Style                           | Size     | Weight | Case and spacing           | Colour |
| ------------------------------- | -------- | ------ | -------------------------- | ------ |
| The game's name (`.wordmark`)   | 34 to 56 | bold   | caps, `0.06em`, width 75%  | brass  |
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

Every dialog of the garage and the battle (controls, sign-in, season, mode, weather, settings) is one modal. Do not build another.

```html
<div id="help" class="modal" role="dialog" aria-modal="true" aria-labelledby="helpTitle">
  <div class="sheet">
    <button class="modal-x" data-i18n-aria-label="…">&times;</button>
    <h2 id="helpTitle" data-i18n="…"></h2>
    <div id="helpBody"></div>
  </div>
</div>
```

```ts
const modal = new Modal('help') // client/src/hud/modal.ts
modal.open()
```

- Backdrop over the whole screen, the sheet in the middle: opaque slate, hairline edge, `--hud-radius`, 22 × 28px padding, 940px wide by default.
- Closed by the cross (`.modal-x`, top right), a click on the backdrop and Esc. Esc closes only the top modal. The focus goes into the sheet and back to the button that opened it; a battle starting closes every modal (`Modal.closeAll()`). `Modal.anyOpen()` tells the garage and the statistics page not to take keys.
- A dialog's own rules only size its sheet and lay out its body (`#choice .sheet { width: auto }`); the frame, title and cross are never restyled.

### Picker (cards)

The season, mode and weather dialogs (`client/src/hud/choiceDialog.ts`, items in `client/src/hud/battleChoices.ts`): one row of cards, a picture (4:3) and a name. The picked card has the selected frame. One line under the row says what the card under the pointer is (or the picked one); a card without a note has none. Five cards are 176px wide; six or more are 156px with a smaller name; two or three are 220px. A random pick's picture is the other pictures side by side as vertical strips.

### Settings

«Настройки» (Settings), the gear in the garage's top bar and a button on a battle's pause (`#prefs`, `client/src/hud/settingsDialog.ts`; in a battle the graphics are shown but disabled, since a change reloads the page): a row for each setting between hairlines, its name on the left and its value on the right.

- **Either-or** (`.pseg`): tiles side by side, the chosen one with a khaki edge and text; a dim line under them says what the one pointed at means.
- **Slider** (`.pslide`): a 4px track filled with khaki up to a khaki thumb, the value in khaki on the right.

### Buttons

| Kind                     | Where                                                                      | Look                                                                                                                                                                                                               |
| ------------------------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Main (`.go`)             | «Сетевая игра» (Network game), «Локальная игра» (Local game)               | An icon, a caps name (21px) over a 12px line, a chevron. Khaki fill, `--on-accent` text, a soft khaki glow; `.local` is the second one: lower, outlined, khaki text, and takes the fill when the first is disabled |
| Tile button (`.pick`)    | Battle choices                                                             | `--hud-tile`, a caption over a caps name; hover: khaki edge                                                                                                                                                        |
| Icon button (`.helpbtn`) | Statistics, controls                                                       | Square, `--hud-bg`, hairline edge, khaki icon                                                                                                                                                                      |
| Bar button (`.barbtn`)   | The account in the garage's top bar, «В меню» (To menu) on a player's page | The icon button's look with a caps label: a khaki icon or chevron; a guest's «Войти» (Sign in) in khaki                                                                                                            |
| Dialog button (`.btn`)   | Inside a modal: submit a form                                              | Khaki fill, `--on-accent` 14px caps, `--hud-radius-s`; `.ghost`: `--hud-tile` with a hairline edge, khaki edge on hover                                                                                            |
| Tab (`.nation`)          | USSR, Germany                                                              | Panel look, the emblem and the name only; selected in the team colour                                                                                                                                              |
| Arrow (`.arrow`)         | The vehicle row                                                            | Narrow tile with a khaki chevron                                                                                                                                                                                   |
| Cross (`.modal-x`)       | Modal                                                                      | 32px square, hairline edge, dim; hover: ink                                                                                                                                                                        |

### Page

A whole screen over the garage, for what is too much for a modal, with its own address (`client/src/router.ts`): a player's page (`/player/<name>`), a guest's statistics (no address of its own), «Страница не найдена» (Page not found) and «Нет подключения» (No connection), all one frame (`client/src/hud/statsPage.ts`, `#statsPage` in index.html). The loading screen's map ground (`--map-ground`) under the garage's own top bar (the same title, subtitle and buttons on the right); below the bar the page scrolls (`#statsScroll`), its content fading out under the bar's edge. A row with «‹ В меню» (To menu) and the page's title in the modal title style, then garage panels (`.gpanel`), edge to edge with the garage's own 20px at the sides: a registered player's column first (`#pside`, 340px, on the left: their card, the name in the game large and the date dim; on one's own page also «Скопировать ссылку» (Copy link), and under it the account: «Настройки» (Settings: the name in the game, email and passwords, one form and one «Сохранить», Save) and «Выход» (Sign out), `#settingsBody`), then the history (`#career`); «Нет подключения» is one centred panel under the page's title (`#notFound`: a dim sign, a heading, a dim line, the khaki «В меню» button). «Страница не найдена» is the whole screen with nothing over it, no top bar and no title, no frame: a big khaki «404», a heading, a dim line and «Вернуться в меню» (Back to menu) in the middle. Esc and «‹ В меню» (To menu) go back to the main screen (the browser's Back when the page was opened from it); the garage's scene is not drawn and takes no keys while a page is open. Narrower than 1000px the columns stack.

### Statistics parts

- **Big number** (`.dtile`, the battle summary's counters): no panel, on the page itself: the number 48px extra bold in ink, an 11px caps caption in `--dim` and a dim note under it.
- **Total** (`.ctile`, the history's top row): a panel of its own, centred: a flat 40px icon in `--dim`, the number 30px extra bold in khaki, an 11px bold caps caption in `--dim`, as the icon. No bars.
- **Outcome** (`.dhead`): a dim caps line (mode and map), the outcome 88px extra bold caps (khaki a victory, `--bad` a defeat, ink a draw), a rule fading out at both ends, the reason in caps and the vehicle with its side in the team colour.
- **Score parts** (`.sparts`, a `.spart` each): columns under the total: a name, what was done and the points in khaki (`+480`); a part worth nothing is dim.
- **Badge «Рекорд!» (New best)** (`.best`): `--on-accent` caps on a khaki fill, `--hud-radius-s`; on a tile it sits on the top edge as a tag.
- **Medal** (`medalIcon`, `client/src/hud/medalIcon.ts`): a painted picture (`client/src/assets/medals/<medal id>.webp`, cut by `scripts/medal-icons.mjs` from painted sources, which are not kept): a small rectangular ribbon bar, a ring and a disc, the same build for all, each with its own metal, emblem and ribbon colours. The set is the game's own and neutral: no real award, no national symbol or colours. The pictures are the one exception to the HUD's palette. Not won yet: grey and faint. A medal whose picture is not painted yet is its outline (`.medalicon.blank`). On the statistics the eighteen medals (twelve of a battle, then six of a career) are three rows of six (rows of three below 1100px), each with its name and one plain sentence of what wins it («Минимум 4 пробития с 250 метров», At least 4 penetrations from 250 metres).
- **Sides** (`.side`): a caps heading in the team colour over a 2px rule of it, then a table; the player's row in khaki on a faint khaki fill.
- **Exchange card** (`.xcard`): a name and the vehicle, the damage large on the right with a 4px bar under it (`--ok` dealt, `--bad` received), the counts in a dim line with the numbers in ink, where the hits landed under them; a kill marks the card's left edge and has an outlined caps tag.
- **Vehicles** (`.vehicles`, `.vcard`): «Машины» (Vehicles) and their count as a heading on the page itself, no panel; under it the table, a panel of its own (`.vscroll`) that scrolls after about eight rows under a header that stays. A click on a column sorts by it (largest first, again for the other way; a khaki arrow on the sorted one); each vehicle has its nation's small flag before its name (`nationFlag`, `client/src/hud/nationFlag.ts`: the colours of the flag over the main screen), the picked row is khaki on a faint khaki fill; with a row in focus, the up and down arrows pick the next one. Then a panel of the picked vehicle: on the left its name (khaki caps) with its nation, class and last battle dim under it, over the top corner of its model turning slowly (`VehicleSpin`, `client/src/hud/vehicleSpin.ts`; lit as the garage's portraits, dragged to turn), on the right nine small tiles three a row (`.vtile`: the number 20px in khaki, a 10px caps caption in `--dim`, a dim note). The model's box is as high as the tiles; the vehicle keeps its size and is cut by the box rather than shrunk. Smaller and plainer than the totals on top: they are one vehicle's. Below 1100px the model goes over the numbers.
- **Bars** (`.split`): a class or a side as a 6px track with its share (a side in its team colour).
- **Motion** (the battle's summary only): every part comes in at its moment (`data-at`), rising 12px and fading in; numbers count up with an ease-out; the outcome closes in from wide letter spacing, medals land with a small turn and a glint. `prefers-reduced-motion` skips it.

### Forms

The sign-in dialog and the account's settings beside the player's own page (`client/src/styles/account.css`). A field that cannot be changed now is disabled, its text dim, and its form has no button.

- **Field** (`label.field`): a caption over the input. The input is `--hud-tile` with a hairline edge, `--hud-radius-s`, 14px ink text; focused, a khaki edge.
- **Tabs**: two tiles side by side; the chosen one has the selected frame.
- Under the fields: a note in dim 12 to 13px, an error line in `--bad` (hidden when empty), then the dialog button. Good news is one khaki line at the top.
- Section headings inside a sheet: a caption with a `--line` under it.

### Touch and small screens

- **Touch buttons** (`#touch .tbtn`, `client/src/touch.ts`): the panel look, khaki caps or a khaki icon; held, a khaki edge and a `rgba(216, 194, 122, 0.16)` fill. The drive stick comes to the left thumb; fire, the sight and «Команды» (Signals) stand on the right; the pause, the scores and full screen in the top-left corner. No key letters on touch (`small.keys`, the shells' and consumables' keys).
- **A finger's size**: a touch target is at least 40px on a phone (the corner buttons), the consumables take a touch a little beyond their edge.
- **A phone on its side** (`max-height: 520px`): the battle's panels and cards and the garage's columns shrink with `zoom` (0.7, the feed 0.8), the minimap is 120px; the shells and the centre card stay in the middle, the trigger and the sight stand above the minimap, the quick commands right above the trigger and as wide; the panels in the bottom corners keep 16px from both edges (an iPhone's rounded corners); the garage's left column scrolls down to the vehicle's card. Insets are `--safe-l` / `--safe-r` (`env(safe-area-inset-*)`; `client/src/orientation.ts` clears the side an iPhone reports without a notch).
- **The gun sight** (`#vignette`, `#sightMarks`): black round a field of 94vmin, the panels stay over it; the marks are dark lines with a pale edge, never coloured (colour belongs to the reticle and the dispersion circle).
- **Layers**: names over the tanks, signal marks and pop-ups lie under every panel, card and button (`#labels`, `z-index: -1` in `#hud`).

### Other parts

- **Loading screen** (`#loader`): the map ground (`--map-ground`: a tactical map's contour lines in faint khaki and a hairline grid over the dark slate, darker at the edges; the lines are an SVG filter in the CSS, of a fixed size so they stay a hairline on any screen), the red star over the game's name (`.wordmark`) and its dim caps line (as in the garage's top bar, larger); under them a thin khaki bar and one dim line.
- **«Поверните телефон» (Turn your phone)** (`#rotate`): a phone held upright gets this instead of the game, at once (a CSS rule): the loading screen's background, a khaki phone outline turning on its side, a caps khaki title, a line of ink and one of dim text, and a panel with how to install the game for this browser (the browser's own offer as a dialog button). Hidden once installed.
- **Key cap** (`kbd`): a small raised key, 28px high, `--hud-radius-s`, a thicker bottom edge. In the controls dialog and next to consumables.
- **Badge** (`#pickRole`): khaki caps text in a `--khaki-dim` outline, `--hud-radius-s`.
- **Stat bar**: a dim label, a 6px track (`rgba(0, 0, 0, 0.45)`) with a khaki fill, the number on the right.
- **Table**: 12 to 13px, dim header, `--line` between rows; the player's row or the selected row in khaki.
- **Signal ring** (`#radial`, held Q): equal sectors in `--hud-bg` around a hub, 4px apart, each with a khaki line icon over its label; the picked sector fills with khaki and the hub says «Отпустите Q» (Release Q). Sectors come from `SIGNAL_ORDER` (`game/ai/comms.ts`), icons from `SIGNAL_ICON` (`client/src/hud/signalMarks.ts`).
- **Signal mark** (`.tmark` over a tank's name, `.gmark` on the ground with a stem and the distance): the signal's icon in khaki and a short caps word on a `--hud-bg` tile with a `--khaki-dim` edge, `--hud-radius-s`; a call for help pulses.
- **Team markers**: a ring or a bar in the team colour; neutral objects (a neutral base) in khaki.

## Pictures

- Everything is drawn by the game, except the medals (painted pictures, see Medal above) and the star. The bundled pictures and what makes them (run the script again when what it draws has changed):

  | Pictures                                                                                                                                                                                    | Script                          | Again after a change to                           |
  | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------- |
  | Seasons and the plan under the mode diagrams (`client/src/assets/maps/`), weather (`client/src/assets/weather/`)                                                                            | `scripts/map-previews.mjs`      | map generation, the world's or the weather's look |
  | The vehicle row's portraits (`client/src/assets/vehicles/<vehicle id>.webp`)                                                                                                                | `scripts/vehicle-portraits.mjs` | a vehicle, its model, paint or markings           |
  | Medals (`client/src/assets/medals/<medal id>.webp`), from painted PNGs put into `scripts/medals/` (git-ignored, not kept): a small ribbon bar over a disc, no real award or national symbol | `scripts/medal-icons.mjs`       | a new medal                                       |
  | The red star of the loading screen (`client/src/assets/brand/star.webp`) and the app's icons                                                                                                | `scripts/app-icons.mjs`         | the star's pictures (`scripts/app-icons/`)        |

- WebP, at most twice the displayed size (400 × 300 for a card), about 10 to 15 KB each.
- Diagrams are inline SVG over a dimmed picture, in the team colours and khaki, with 2 to 2.5px strokes.

## Text

- The UI is in Russian (the source) and English, every text a translation key (`client/src/i18n/`); names and labels in capitals by CSS, not by typing them so.
- A dialog says the least it can: a name, and one line where the name is not enough.
