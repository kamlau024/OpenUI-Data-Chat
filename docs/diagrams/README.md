# Diagrams

Generated with [Archify](https://github.com/tt-a1i/archify). Every component links to the source lines it was drawn from, at commit `53b01dc`.

| File | What it is |
| --- | --- |
| `architecture.light.svg`, `architecture.dark.svg` | The previews shown in the main README |
| `architecture/architecture.html` | The interactive version, also served at [`/diagrams/architecture.html`](https://openui-data-chat.vercel.app/diagrams/architecture.html) on the live site (copied to `public/diagrams/`) |
| `architecture/candidate.json` | The diagram source |

## Regenerating after a code change

1. Edit `candidate.json`. Set `meta.repository.revision` to the new commit, which must already be pushed or the source links won't open, and fix any `sources` line ranges that moved.
2. From the repository root, run:

   ```bash
   node <archify>/bin/archify.mjs finalize architecture docs/diagrams/architecture/candidate.json docs/diagrams/architecture/architecture.html --repo-root . --quality showcase
   ```

   This checks every source link against that commit and opens the page in headless Chrome.
3. Open the HTML, choose **Export → SVG · Light** and **Export → SVG · Dark**, and save them over the SVGs in this folder.
4. Copy the HTML to `public/diagrams/architecture.html`. The README diagram links to the live site's copy, so the update shows after the next production deploy.

The receipts and screenshots that `finalize` writes are git-ignored because they contain local paths.
