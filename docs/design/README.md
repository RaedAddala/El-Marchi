# Design

How the store looks and why, for whoever builds the next screen. The values are in `apps/web/src/styles.css`. While `pnpm dev` runs, every component is shown at <http://localhost:4200/en/gallery>.

## The idea

A medina: white walls, doors painted blue, an arch over each door. The store is an arcade, and each department is a door in it.

- **The arch** is the one ornament. It frames what one enters: departments, a product's picture, the sign-in card, an empty shelf. Nothing else has it.
- **The door blue** means "this can be pressed". Text and lines are never blue for decoration.
- **Pictures stand on plates**, four pale colours. `mix-blend-mode: multiply` (`on-plate`) lets the plate show through white backgrounds. A product always gets the same plate.
- Nothing has a shadow. Space separates things first, then a line.

## Colour

| Name            | For                                                     |
| --------------- | ------------------------------------------------------- |
| `ground`        | The page                                                |
| `surface`       | Fields, menus, the arch around a form                   |
| `line`          | Dividers                                                |
| `edge`          | Borders of fields: 3:1 against the page, as WCAG asks   |
| `ink`           | Text                                                    |
| `quiet`         | Text that matters less                                  |
| `action`        | What can be pressed                                     |
| `action-strong` | The same under the pointer                              |
| `on-action`     | Text on `action`                                        |
| `tint`          | A quiet background: hover, a neutral notice, a skeleton |
| `danger`        | Errors, sold out, what cannot be undone                 |
| `success`       | In stock, done                                          |
| `band`          | The home page's opening; `band-deep` is the footer      |
| `plate-*`       | Under pictures; text on them is `on-plate`              |

Each has a light and a dark value (`light-dark()`). Tailwind's own palette is switched off. The theme follows the device; `data-theme` on an element overrides it below that element.

## Type

- **Reem Kufi** for headings, weight 500, with a little `word-spacing` for Latin.
- **IBM Plex Sans Arabic** for everything else, weights 400, 500 and 600. Prices use figures of equal width (`tabular-nums`).

The store serves both itself, split by script. A language with another script needs a font added to `--font-display` and `--font-sans`.

## Measures

- Everything that is pressed is at least 44 pixels high; buttons and fields are 48.
- Corners are 6 pixels (`rounded-control`), or the arch (`rounded-t-arch`).
- The page is at most 1280 pixels wide (`page`). Layouts change at 640, 832 and 1120 pixels (`sm`, `md`, `lg`).
- Movement is a change of colour and nothing more, and stops for people who ask their device for less.
- A name or an address from a person is a `<bdi>` within a line, never a block itself, or a Latin name in an Arabic page would start on the other side.
- `choice` (in `styles.css`) is a radio button with its text, all of it to be pressed; `icon-button` a square button with only an icon.
- Sides are those of the text, never of the screen: `ms-`, `pe-`, `start-`. Lint refuses the others.

## Components

In `apps/web/src/app/ui`. They know no language and no API; what needs either is in `core`.

| Component                            | Use it for                                                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `appButton`                          | On a `<button>` that does something or a link that is the main way on. One primary button to a screen. `busy` keeps its place and its focus |
| `link` (class)                       | A link in a text or on a line of its own                                                                                                    |
| `app-field`                          | One value. Label above, hint and error below; an error appears once the field was left                                                      |
| `role="switch"`                      | On a checkbox: something that changes at once, without a button to save                                                                     |
| `app-dialog`                         | A question that has to be answered first. The browser's own dialog keeps the focus                                                          |
| `app-menu`                           | A few links or actions behind a button                                                                                                      |
| `Toasts.show`                        | What has just happened and needs no answer. Gone after 7 seconds                                                                            |
| `app-notice`                         | A message that stays: what went wrong with a form                                                                                           |
| `app-state-message`                  | Instead of a list or a page with nothing in it: why, and what to do. `isPage` when it is all there is                                       |
| `skeleton` (class)                   | On an empty `div`: the place of something on its way, in its final size, so that nothing jumps                                              |
| `app-breadcrumb`, `app-pagination`   | Moving around                                                                                                                               |
| `app-side-nav`                       | The pages of a part of the site                                                                                                             |
| `appScroller`                        | Around a `<table>` that may be wider than a phone. The keyboard scrolls it too                                                              |
| `app-badge`, `app-icon`, `app-price` | Small things                                                                                                                                |
| `app-gallery`, `app-picture`         | A product's pictures, any stored picture                                                                                                    |
| `app-thumb`                          | A small picture on its plate                                                                                                                |

## Screens

- The language is the first part of every address. Changing it keeps the page.
- Filters, sorting and pages of a list are kept in the address.
- Signing in leads back to where one was going, and asks one question at a time.
- Checkout is one page, and an order's page is also its confirmation.
- A page or list with nothing in it: the empty arch, one sentence, one way on.
- The back office uses the same parts, with tables instead of pictures and no arch. What cannot be undone is outlined in `danger`.
- When two people change the same product or department, the second keeps everything they typed, and sees what the other wrote where both changed the same field.

## Words

Plain and short, in the words of the person reading. A button says what happens ("Send me a link"). An error says what to do about it, never who is to blame. They are in [`libs/i18n`](../../libs/i18n/README.md); lint refuses a text written into a template.

## Mail

One layout, `apps/api/src/platform/mail/mail-layout.ts`: the store's name in the door blue, one column, one button, and the address of the link below it in full. It uses the reader's own fonts.
