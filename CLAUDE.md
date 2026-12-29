This project reached Finnish speaking kids to use phone responsibly and also tests their knowledge.
It is a web-hosted interactive "presentation" which holds:
Text, images, clicks to change screen or add element.
Links which open on other tabs.
Questionaries and text inputs.
Summary page of all the answers.

## Structure

- Content is data, not code: `content/deck.json` (title, main-page intro, section order), `content/sections/<id>/_section.json` (section title, icon, description, slide order) and `content/sections/<id>/<slide>.json` (one slide each, file name = slide id). Pictures live in `public/images/`. Schema: `src/content/types.ts`; rules: `src/content/validate.ts`.
- The app opens on a main page listing the sections grouped by `kind`: study sections numbered under "Opiskelu", then a line and the exam, then a line and the contract example. A section is walked slide by slide; finishing it marks it done (localStorage, `src/state/ProgressContext.tsx`) and returns to the main page. Routes: `#/` and `#/<section>/<n>` (`src/routes.ts`).
- Each slide has one of four layouts (`text`, `title-image`, `image-left`, `image-top`), text options (size, bold, align), an optional logo and `extras` (questions, links, reveals, summary).
- The slide editor (`editor.html` → `src/editor/`) runs on the dev server only and saves through `tools/editor-plugin.ts`, which writes the files above. Production build contains only `index.html`.
- `npm test` validates the content, the editor and the plugin; keep it green after content changes. The end-to-end test reads the deck, so content edits should not break it.
