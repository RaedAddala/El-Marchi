# Design

How the store looks and why, for whoever builds the next screen. The values themselves live in one place, `apps/web/src/styles.css`; this page says what they are for. Every component can be seen in both themes and both directions at <http://localhost:4200/en/gallery> while `pnpm dev` runs.

## The idea

A medina: white walls, doors painted blue, an arch over each door. The store is an arcade, and each department is a door in it. So:

- **The arch** is the one ornament. It frames what one enters: the departments on the home page, a product's picture, the card for signing in, an empty shelf. It is not put on buttons, cards in a list or anything else.
- **The door blue** means "this can be pressed". Text and lines are never blue for decoration.
- **Pictures stand on plates**, four pale colours. The product photographs have white backgrounds; `mix-blend-mode: multiply` (`on-plate`) lets the plate show through. A product always gets the same plate, chosen from its id.
- Nothing has a shadow. Things are told apart by space first, then by a line.

## Colour

| Name            | Light     | Dark      | For                                                     |
| --------------- | --------- | --------- | ------------------------------------------------------- |
| `ground`        | `#FBFCFC` | `#101829` | The page                                                |
| `surface`       | `#FFFFFF` | `#18223A` | Fields, menus, the arch around a form                   |
| `line`          | `#D5DDE8` | `#2E3B58` | Dividers                                                |
| `edge`          | `#7A879E` | `#7A8AA8` | Borders of fields: 3:1 against the page, as WCAG asks   |
| `ink`           | `#17233F` | `#EAF0F8` | Text                                                    |
| `quiet`         | `#53607A` | `#A9B6CB` | Text that matters less                                  |
| `action`        | `#1B4B91` | `#9CC0F0` | What can be pressed                                     |
| `action-strong` | `#12356B` | `#C4DBF8` | The same under the pointer                              |
| `on-action`     | `#FFFFFF` | `#101829` | Text on `action`                                        |
| `tint`          | `#E4ECF5` | `#22304F` | A quiet background: hover, a neutral notice, a skeleton |
| `danger`        | `#A81C5B` | `#F39ABF` | Errors, sold out, what cannot be undone                 |
| `success`       | `#2F6146` | `#96CFB0` | In stock, done                                          |
| `band`          | `#1B4B91` | the same  | The home page's opening; `band-deep` is the footer      |
| `plate-*`       | four      | the same  | Under pictures; text on them is `on-plate`              |

A colour is named for its purpose and has both values side by side with `light-dark()`. Tailwind's own palette is switched off, so a colour that is not in this list cannot be used. The theme follows the device; `data-theme="light"` or `"dark"` on an element overrides it below that element.

## Type

- **Reem Kufi** for headings, weight 500. It draws Arabic and Latin with the same geometric hand. Sizes 22, 28, 34, 46, 54 and 80 pixels. Its spaces are narrow for Latin, so headings add a little `word-spacing`.
- **IBM Plex Sans Arabic** for everything else, weights 400, 500 and 600. Sizes 14, 16 and 18. Prices use figures of equal width (`tabular-nums`).

Both are served by the store itself, from npm packages under the SIL Open Font License, split by script: a French page does not load Arabic letters. A language with another script (Chinese, Russian) needs a font added to `--font-display` and `--font-sans`.

## Measures

- Everything that is pressed is at least 44 pixels high; buttons and fields are 48.
- Corners are 6 pixels (`rounded-control`), or the arch (`rounded-t-arch`).
- The page is at most 1280 pixels wide (`page`). Layouts change at 640, 832 and 1120 pixels (`sm`, `md`, `lg`).
- Movement is a change of colour and nothing more, and stops for people who ask their device for less.
- A name or an address from a person is a `<bdi>` within a line of the page, never a block itself: a Latin name in an Arabic page would start on the other side.
- `choice` (in `styles.css`) is a radio button with its text, all of it to be pressed.
- Sides are those of the text, never of the screen: `ms-`, `pe-`, `start-`. Lint refuses the others.

## Components

In `apps/web/src/app/ui`. They know no language and no API: every word is given to them.

| Component                                    | Use it for                                                                                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `appButton`                                  | On a `<button>` that does something or a link that is the main way on. One primary button to a screen. `busy` keeps its place and its focus |
| `appLink`                                    | A link in a text or on a line of its own                                                                                                    |
| `app-text-field`, `app-select-field`         | One value. Label above, hint and error below; an error appears once the field was left                                                      |
| `app-radio-group`                            | Choosing among a few things in view                                                                                                         |
| `app-switch`                                 | Something that changes at once, without a button to save                                                                                    |
| `app-dialog`                                 | A question that has to be answered first. The browser's own dialog keeps the focus                                                          |
| `app-menu`                                   | A few links or actions behind a button                                                                                                      |
| `Toasts.show`                                | What has just happened and needs no answer. Gone after 7 seconds                                                                            |
| `app-notice`                                 | A message that stays: what went wrong with a form                                                                                           |
| `app-state-message`                          | Instead of a list or a page with nothing in it: why, and what to do. `isPage` when it is all there is                                       |
| `app-skeleton`                               | The place of something on its way, in its final size, so that nothing jumps                                                                 |
| `app-breadcrumb`, `app-pagination`           | Moving around                                                                                                                               |
| `app-side-nav`                               | The pages of a part of the site                                                                                                             |
| `app-table`                                  | Around a `<table>`; scrolls sideways on its own on a phone                                                                                  |
| `app-badge`, `app-icon`, `app-price`         | Small things                                                                                                                                |
| `app-gallery`, `app-picture`, `app-quantity` | A product's pictures, any stored picture, how many of something                                                                             |

## Finding one's way

- **Everybody:** the name (home), search, language, departments. The footer repeats the departments and the languages.
- **Signed out:** "Sign in", with a way to register and to a forgotten password. After signing in, back to where one was going.
- **Signed in:** a menu under one's name with the account (profile, email and password, devices, activity) and signing out.
- **Sellers and staff:** an entry in the same menu leads to the back office. There, search, departments and footer make room; its own pages are at the side, on a phone in a row above.

The language is the first part of every address. Changing it keeps the page, and is remembered.

## Screens

| Screen                | What it is made of                                                                                                                             |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Home                  | The blue opening with the arcade of departments, what is new, what the store puts forward                                                      |
| List                  | Breadcrumb, name, categories and price at the side (behind a button on a phone), sorting, products, pages. All of it in the address            |
| Product               | The picture under its arch, name, seller, price, stock, description, more from the same shelf                                                  |
| Signing in            | One question at a time under an arch                                                                                                           |
| Cart                  | What each shop sends, under its name; the sum and the way on at the side                                                                       |
| Checkout              | One page: where, how to pay, and at the side what each shop asks for sending and the sum. The button names no amount: it stands right above it |
| Order                 | Also the confirmation. One part for each shop, with how far it is; the sum; where it goes; how it is paid                                      |
| Account               | A list of pages at the side; sections divided by a line                                                                                        |
| Nothing there, failed | The empty arch, one sentence, one way on                                                                                                       |

The back office is made for work, with the same parts: tables instead of pictures, no arch.

| Screen                      | What it is made of                                                                                                          |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Overview                    | What waits for somebody, orders by state (each number leads to its list), 30 days of sales, what is running out             |
| Lists                       | A row of fields that filter, kept in the address; a table; its pages                                                        |
| An order, a product, a shop | The way back, the name and its state, what can be done next, then the facts. What cannot be undone is outlined in `danger`  |
| Sales                       | One column a day, a month each from 93 days on. One hue; the sum above changes with the column pointed at; a table below it |
| Settings                    | What can be changed first, then what the server decides, as a list to read                                                  |

When two people change the same product or department, the second is told, keeps everything they typed, and sees what the other wrote where both changed the same field.

## Words

Plain and short, in the words of the person reading. A button says what happens ("Send me a link"). An error says what to do about it, never who is to blame. All of them are in `libs/i18n/messages/web`, those only the back office needs in `messages/manage`, and lint refuses a text written into a template.

## Mail

One layout, `apps/api/src/platform/mail/mail-layout.ts`: the store's name in the door blue, one column, one button, and the address of the link below it in full. It uses the reader's own fonts, since mail programs load none.
