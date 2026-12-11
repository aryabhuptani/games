# Games

A collection of online multiplayer tabletop and cooperative web games.

## Games Included

### [The Night Cage](./the-night-cage/)
1–5 player cooperative horror tile-laying labyrinth with 4-letter room codes, flickering candlelight illumination, standard base rules, and optional Advanced & Boss monsters (**Keepers**, **Pit Fiends**, **The Pathless**, **The Dirge**).

- **Play on GitHub Pages (P2P Room Codes):** `https://aryabhuptani.github.io/games/the-night-cage/`
- **Dedicated WebSocket Server (Render Free Tier):**

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/aryabhuptani/games)

## Adding Future Games

Add each new game in its own subfolder (e.g. `my-new-game/`), add a build step in `.github/workflows/deploy-pages.yml` copying its built output into `_site/my-new-game/`, and add a card to the root `index.html`.
