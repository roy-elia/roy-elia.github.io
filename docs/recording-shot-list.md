# Recording shot list: Iris, Clipper, Roy Flow

Three short screen recordings of the real Mac apps. They play on the 3D laptop screen in the portfolio and replace the scripted web loops.

## Setup

1. Press ⌘⇧5, choose "Record Selected Portion", and drag a 16:10 region (for example 1440 × 900) around the app window.
2. Turn Focus on so no notification appears.
3. Hide desktop icons (`defaults write com.apple.finder CreateDesktop false; killall Finder`, and set it back to `true` afterwards).
4. Make sure no personal data is visible: no real file names, clipboard history, email addresses, phone numbers, menu bar items or open tabs.
5. Keep each clip 10 to 15 seconds. The encoder keeps the first 10 seconds, so put the main action there.
6. Save each clip as `media-src/<id>-real.mov`, where `<id>` is `iris`, `clipper` or `roy-flow`.
7. Run `npm run media:encode && npm run media:check`. The clip then replaces the scripted loop for that app.

## Iris, `media-src/iris-real.mov`

1. 0 to 2 s: Iris is idle. Drag a sample photo (`beach.heic`) toward the screen edge.
2. 2 to 4 s: The radial wheel opens under the cursor.
3. 4 to 7 s: Drop the file on Convert. The progress ring fills.
4. 7 to 10 s: The converted `beach.jpg` appears. Hold on it.

## Clipper, `media-src/clipper-real.mov`

1. 0 to 2 s: Copy a short sentence of harmless sample text in any app.
2. 2 to 5 s: Open Clipper. The new clip is at the top of the list.
3. 5 to 8 s: Type a few letters into search. The list filters.
4. 8 to 10 s: Paste the chosen clip into a text field.

## Roy Flow, `media-src/roy-flow-real.mov`

1. 0 to 2 s: A blank compose window is open. The flow bar sits at the bottom of the screen.
2. 2 to 4 s: Hold the hotkey. The bar shows the waveform.
3. 4 to 9 s: Say one sentence, for example "Hey team, the new sticky cart is live on every product page." The text types into the body as you speak.
4. 9 to 10 s: Release the hotkey. Hold on the finished sentence.
