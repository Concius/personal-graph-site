# personal-graph-site

The source of [arthurandreazzamarinho.com](https://www.arthurandreazzamarinho.com): a personal site drawn as a 3D graph. Each page is a node, `[[links]]` between pages are edges, and nodes are coloured by cluster. Content is written in Notion and turned into static files when the site builds.

## How it works

```
Notion "Graph Nodes" database
        │  npm run build (on Vercel)
        ▼
scripts/build-content.mjs ──► public/data/graph.json        nodes, links, cluster colours
                          ──► public/data/pages/<slug>.json  each page as safe HTML
                          ──► public/media/*                 images uploaded to Notion
vite build ──────────────► dist/                             the app
scripts/prerender.mjs ───► dist/<slug>/index.html            one real page per node, plus
                                                             sitemap.xml, robots.txt, 404.html
```

The site has no server code: visitors never talk to Notion, and the Notion key is only used during the build. Edits in Notion appear after the next build (every night, or when you trigger one; see "Publishing an edit").

## Writing content in Notion

Each row of the **Graph Nodes** database is one page:

| Property | Type | What it does |
| --- | --- | --- |
| Name | Title | Page title |
| Slug | Text | Its URL: `papers` becomes `/papers`. Lowercase letters, digits and `-`. Defaults to the name. |
| Group | Select | Cluster (Core, Research, LLM…). Nodes in a group are pulled together and share a colour. |
| Weight | Number | Node size (default 3) |
| Description | Text | One sentence: shown in search, the page list, link previews and on empty pages |
| Published | Checkbox | Only ticked rows are built. Untick drafts and private notes. |
| Color, BgLight, BgDark | Text | Optional `#hex` colours for the row's whole group. Defaults live in `content/clusters.json`. |

Links between pages, which also become graph edges:

- `[[papers]]` shows the page's name; `[[papers|my publications]]` shows your own words.
- An @-mention of another Graph Nodes page, or a Notion link to one, works too.
- Links to Notion pages that are not published keep their text but lose the link.

Supported blocks: paragraphs, headings (also toggle headings), bulleted, numbered and to-do lists with nesting, toggles, quotes, callouts, code, equations, dividers, images, videos (YouTube embeds), audio, files and PDFs, bookmarks and embeds (as link cards), tables, columns, synced blocks, table of contents, and links to pages.

## Publishing an edit

Vercel rebuilds the site:

- on every push to `main`,
- every night at 06:17 UTC (`.github/workflows/rebuild.yml`),
- when you press **Run workflow** on the repository's Actions tab → "Rebuild from Notion" (works from the GitHub mobile app).

The nightly and manual rebuilds call a Vercel deploy hook stored in the `VERCEL_DEPLOY_HOOK` repository secret.

## Local development

```bash
npm install
npm run dev        # http://localhost:5173
```

Without Notion credentials, `npm run dev` uses `content/sample.js`, an offline copy of the database. To use your real content, copy `.env.example` to `.env` and fill in `NOTION_API_KEY` and `NOTION_DATABASE_ID`; `npm run dev` then pulls a fresh snapshot each time it starts. `npm run content` refreshes the snapshot without restarting.

| Command | What it does |
| --- | --- |
| `npm run dev` | Snapshot (Notion or sample) + dev server |
| `npm run build` | Production build; fails if Notion cannot be read |
| `npm run build:sample` | Full build from the sample (what CI runs) |
| `npm run preview` | Serve `dist/` locally |
| `npm test` | Unit tests for the Notion client, renderer and graph model |
| `npm run lint` | ESLint |

## Configuration

- `site.config.js`: name, title, description, profile links for search engines, the page that opens on `/`, and the music playlist.
- `content/clusters.json`: default cluster colours.
- `vercel.json`: security headers (including the Content Security Policy) and caching.

### Music

The music panel plays YouTube videos in YouTube's own embedded player. Add a playlist ID or a list of videos in `site.config.js`:

```js
music: {
  playlistId: '',                          // e.g. 'PLxxxxxxxx'
  tracks: [{ id: 'VIDEO_ID', title: 'Track name' }],
},
```

YouTube's rules apply: the player stays visible with its own controls, and closing the panel pauses it. With nothing configured the music button is hidden. Never put audio files in `public/`: everything there is published.

## Deployment (Vercel)

Project settings: framework **Vite**, Node.js **24.x**, build command and output directory come from `vercel.json`. Environment variables for Production and Preview:

- `NOTION_API_KEY`: the integration secret. Share only the Graph Nodes database (or its parent page) with the integration.
- `NOTION_DATABASE_ID`: the database ID.

## Project layout

```
index.html            page shell: landmarks, head tags, slots for prerendered content
site.config.js        site-wide settings
content/              cluster colours and the offline sample
lib/                  build-time code: Notion client, HTML renderer, graph model (tested)
scripts/              build-content.mjs and prerender.mjs
src/                  the app, one module per part: graph, windows, search, page list,
                      minimap, music, settings, background, router
test/                 node:test unit tests
```

## Licence

MIT, see [LICENSE](LICENSE).
