# The Night Cage — Digital Multiplayer Edition

An online multiplayer web adaptation of the cooperative horror tile-laying board game **The Night Cage** (1–5 players, room codes, standard + advanced & boss monsters).

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/aryabhuptani/the-night-cage)

## Features

- **Dual Multiplayer Transport (Zero-Config)**:
  - **GitHub Pages / Static Hosting**: Runs the exact same authoritative rules engine in the host's browser with **WebRTC PeerJS 4-letter Room Codes** — 100% free, always-on, zero backend needed!
  - **Node / Render / Docker Hosting**: Auto-detects the Node.js + WebSocket server (`/ws`) for dedicated server-authoritative multiplayer.
- **1–5 Player Official Rules**:
  - 6×6 wrap-around labyrinth for 1–4 players (4 Prisoners, including rotating shared 4th Prisoner marker for 3-player games) and 7×7 wrap-around labyrinth for 5 players (5 Prisoners).
  - Flickering candlelight illumination, vanishing unlit tiles, Crumbling tiles & Pits, Falling & Edge Landing, Keys & free Pass Key, Wax Eaters, Chain Reactions, Lights Out & Relighting, Nerve tokens (*Move Again*, *Block*, *Charge*, *Stay*, *Sustain*), Discard Ledger, and Final Flickers.
- **Optional Advanced & Boss Monsters** (toggleable in the lobby):
  - **Keepers**: Persist in darkness and guard Keys — slip safely behind their rear, or Charge at great cost.
  - **Pit Fiends**: Immediately shatter all four non-wrapping diagonal lines into Pits.
  - **The Pathless**: Strikes its entire row and column through walls and Pits for 5 unblockable discards.
  - **The Dirge & Omens**: 2-Omen countdown summoning a rotatable 9-space monolith that leaves a persistent chasm.

## Free Hosting Options

### Option 1: GitHub Pages (100% Free, Always On)
1. Push this repository to GitHub (`main` branch).
2. Go to **Settings → Pages → Source** and select **GitHub Actions**.
3. The included `.github/workflows/deploy-pages.yml` automatically tests, builds, and publishes to `https://<your-username>.github.io/the-night-cage/`.

### Option 2: Render Free Tier (1-Click WebSocket Server)
Click the **Deploy to Render** button above (powered by `render.yaml`) to host the Node + WebSocket server on Render's free tier with no credit card required.

## Quick Start (Local Development)

```bash
npm install
npm test            # Run rules engine unit tests
npm run build       # Build frontend bundle into dist/
npm start           # Start unified HTTP + WebSocket server on http://localhost:3000
```
