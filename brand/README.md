# onrails brand

The mark is a **crossover** from a railway signalling diagram: two parallel
tracks, Ok above and Err below, joined by one 45° switch. The lit route runs
along Ok, through the switch, and onto Err. That is `flatMap` returning an
`Err`, the core move of railway-oriented programming. The docs illustrations
(`apps/docs/public/illustrations/`) use the same schematic style, so the mark
and the diagrams read as one system.

## Assets

| File            | Use                                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `mark.svg`      | Primary mark. Use at **32px and up**.                                                                                                      |
| `mark-sm.svg`   | Small-size mark: tracks farther apart, heavier strokes, so it survives **16–24px**. Shipped as `apps/docs/app/icon.svg` (favicon and nav). |
| `mark-mono.svg` | Single-colour mark that inherits `currentColor`; the tracks drop to 40% opacity. For print, terminals, and anywhere colour can't go.       |
| `preview.html`  | Contact sheet: every size, light and dark, plus the lockup. Open in a browser.                                                             |

## Geometry

Everything sits on a `0 0 32 32` grid, centred on `(16, 16)`.

- Tracks: `y = 9` and `y = 23`, from `x = 5` to `x = 27` (`mark-sm`: `y = 8` and `y = 24`, from `x = 4` to `x = 28`).
- Switch: a true 45° diagonal, from `(9, 9)` to `(23, 23)` (`mark-sm`: `(8, 8)` to `(24, 24)`). The mark is close to square, so it fills an icon slot.
- Strokes: tracks `2.5`, lit route `3` (`mark-sm`: `3.5` and `4`). Round caps and joins.

Keep the switch at 45°. Railway schematics only use horizontal, vertical and
45° lines, and the illustrations follow the same rule.

## Colour

| Role                    | Token                 |
| ----------------------- | --------------------- |
| Tracks                  | `#8b919a`             |
| Lit route (Ok)          | `#10b981` emerald-500 |
| Err, illustrations only | `#ef4444` red-500     |

Both colours are mid-tones, so one file works on light and dark backgrounds.
The mark never uses the Err red: it shows the route, not a failure.

## Lockup

Mark + `onrails` set in Inter, weight 640, letter-spacing `-0.025em`, all
lowercase. The gap is about 25% of the mark's height. There's no baked
wordmark file on purpose: the docs nav composes it from the icon and live text,
so it inherits the page font.

## Clear space

At least 2px on the 32 grid on every side. Don't rotate the mark, and don't
change the switch direction: down-right is the switch from Ok to Err.
