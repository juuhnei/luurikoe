# Luurikoe 📱

An interactive Finnish-language web "presentation" that teaches kids to use their phone responsibly and tests their knowledge. Pure static site — no backend, no accounts, no data leaves the browser. Answers are kept in `localStorage` and shown on a final summary screen the kid can print or save as a PDF for a teacher or parent.

Everything is code and config files: the slides are JSON under `content/`, pictures live in `public/images/`, and the built-in slide editor writes those same files, so all content changes go through git.

## Development

Step-by-step instructions for running, editing, committing and publishing are in `HOW_TO_RUN.txt`.

```bash
npm install
npm run dev       # dev server at http://localhost:5173
npm run editor    # dev server + opens the slide editor (http://localhost:5173/editor.html)
npm test          # unit tests (answer logic, content rules, editor, dev plugin)
npm run build     # type-check + production build into dist/
npm run preview   # serve the production build locally
```

## Content

```
content/
  deck.json                      # title, main-page intro text, section order
  sections/
    aika/
      _section.json              # section title, icon, description, slide order
      aika-intro.json            # one file per slide — the file name is the slide id
      ruutuaika.json
    aivot/
      …
public/images/                   # pictures, referenced as /images/<file>
```

The app opens on a **main page** that lists the sections: the study sections (`"kind": "study"`) numbered under the heading *Opiskelu*, then a line and the exam (`"kind": "exam"`), then a line and the contract example (`"kind": "contract"`). Opening a section walks through its slides; finishing the last one marks the section **done** on the main page and returns there. Progress is kept in the browser's `localStorage` next to the answers.

A section file (`_section.json`):

```json
{ "title": "Aika", "kind": "study", "description": "Miten puhelin vie aikaasi", "icon": "⏰", "screens": ["aika-intro", "ruutuaika"] }
```

`kind` defaults to `study`. Within a group the order follows `deck.json`.

A slide file:

```json
{
  "layout": "image-left",
  "advance": "button",
  "logo": true,
  "text": {
    "heading": "Ruutuaika",
    "body": "Yksi kappale per rivi.\n- Rivit, jotka alkavat viivalla, ovat luettelo.",
    "size": "m",
    "bold": false,
    "align": "left"
  },
  "image": { "src": "/images/kuva.png", "alt": "Mitä kuvassa näkyy" },
  "extras": []
}
```

### Layouts

| `layout` | What it shows |
| --- | --- |
| `text` | Text only |
| `title-image` | Heading in the top ~20 %, image fills the rest |
| `image-left` | Image on the left half, text on the right half |
| `image-top` | Image fills the top ~80 %, text underneath |

On narrow screens (phones) the image layouts stack vertically.

### Text options

`size` is `s`, `m` or `l`; `bold` makes the body text bold (the heading is always bold); `align` is `left` or `center`. In `body`, every line is a paragraph and lines starting with `- ` become a bullet list. The same formatting applies to the main-page `intro`.

### Other slide fields

| Field | Meaning |
| --- | --- |
| `advance: "button"` | A "Seuraava" button is always available ("Valmis ✓" on a section's last slide) |
| `advance: "tap-anywhere"` | Tapping anywhere on the card advances (not on the last slide) |
| `advance: "auto-after-answer"` | The button unlocks once every question on the slide is answered |
| `logo: true` | Shows the Luurikoe logo in the bottom-right corner |
| `extras` | Interactive content rendered under the layout |

`extras` elements: `text`, `image`, `reveal` (content shown after a button tap), `link` (opens in a new tab), `choice-question` (single or `multi`, optional `correct` indices for scoring), `text-question`, and `summary` (all answers across the deck; put it on the exam section's last slide). The full schema is documented in `src/content/types.ts`.

Section and slide ids must be unique, question ids must be unique, image layouts need an image, links must be `https://` — `npm test` checks all of this (`src/content/validate.ts`) and also that every file under `content/sections/` is listed in an index and that every referenced image exists. Advisory rules (a missing alt text, a summary that is not the last slide of its section) are warnings: the tests print them and the editor shows them, but neither blocks you.

## Slide editor

Run `npm run editor` (or `npm run dev` and click **Muokkaa ✏️** in the header). The editor is a simple PowerPoint-style tool:

- a tree on the left: the main page, then each section with its slides (add, duplicate, reorder, delete, move a slide to another section),
- a live preview in the middle using the real renderer (main page or slide), with a desktop/phone width toggle,
- a properties panel on the right. For the main page: title and intro text. For a section: type (Opiskelu / Koe / Sopimus), icon, name, description, folder name. For a slide: layout, heading, text, size, bold, alignment, image (pick an existing one or upload a new one into `public/images/`), logo, advance mode and slide id.

Questions, links and reveals are kept and can be edited as JSON under **Lisäosat** in the panel.

**Tallenna** (or Ctrl/⌘+S) writes `content/deck.json` and the section folders under `content/sections/` through a small API on the dev server (`tools/editor-plugin.ts`). Nothing is saved anywhere else — review the changes with `git diff` and commit them. Unsaved edits survive a page reload. Saving is blocked while the content has errors; the panel explains what to fix.

The editor exists only on the dev server: `editor.html` is not part of the production build and the API is not registered there.

## Deployment (DigitalOcean)

### App Platform static site (recommended, free tier)

The app is described in `.do/app.yaml`: a static site built with `npm run build` from `dist`, served at `luurikoe.fi` (and `www.luurikoe.fi`). Node version comes from `engines` in `package.json`.

1. Push this repo to GitHub (`github.repo` in `.do/app.yaml` points at `juuhnei/luurikoe`, branch `master`).
2. Create the app: `doctl apps create --spec .do/app.yaml` (or in the control panel: **Create → App**, pick the repo, resource type **Static Site**, build command `npm run build`, output directory `dist`, then add the domain under **Settings → Domains**).
3. Point the domain at the app with the DNS records the **Domains** page shows.
4. Every push to `master` auto-deploys. Static sites fall under App Platform's free starter tier (3 free static sites per account).

### Droplet fallback (nginx)

```bash
npm run build
scp -r dist/* user@your-droplet:/var/www/luurikoe/
```

Point an nginx server block's `root` at that directory — no other configuration is needed (the app uses hash-based navigation, so no rewrite rules are required).
