# Lootar

A Steam and IsThereAnyDeal (ITAD) price tracker addon for [**Curio**](https://github.com/saimdeniz/obsidian-curio). Track wishlist discounts, historic lows, subscription catalogs, and price-per-hour value directly inside Curio without modifying your Markdown notes.

## What it does

- **Deals & Subscriptions views:** Browse discounted games, historic lows (`ATL`), target-price hits, and subscription availability (Game Pass, EA Play, Ubisoft+, Prime Gaming, etc.) with Curio's Cards, Table, Filters, and Search.
- **Budget Optimizer:** Set a target spend to highlight the best-value wishlist picks that fit your budget.
- **Side Inspector pricing:** View current price, All-Time / 1Y / 3M lows, `$/hour` value (using HLTB playtime), price history chart, and set per-game target alert prices right inside Curio's Side Inspector.
- **Cover badges & Card Studio:** Show customizable discount, `ATL`, `TARGET`, and subscription badges on game covers.
- **Virtual fields & Stats metrics:** Exposes read-only `lootar.*` fields (`lootar.price`, `lootar.discount`, `lootar.isAtl`, `lootar.costPerHour`, `lootar.subs`, `lootar.targetHit`, etc.) and Stats summary metrics without writing to your YAML frontmatter.

## Requirements

- **Obsidian** `1.7.0+`
- [**Curio**](https://github.com/saimdeniz/obsidian-curio) `1.1.5+` installed and enabled
- Game notes with a `steamId` or `steamUrl` YAML property
- *(Optional, recommended)* A free [IsThereAnyDeal API key](https://isthereanydeal.com/apps/my/) for fast batch syncing, historic lows, and subscription tracking (falls back to the public Steam Store API when not set)

## Installation

### Option 1 — BRAT (Recommended)
1. Install the **BRAT** community plugin in Obsidian.
2. Open BRAT settings → **Add Beta plugin** and paste:
   ```text
   https://github.com/saimdeniz/obsidian-lootar
   ```
3. Enable **Lootar** in **Settings → Community Plugins**, then configure your Linked Spaces, region, and optional ITAD API key under **Curio → Settings → Addons → Lootar**.

### Option 2 — Manual
1. Download `main.js`, `styles.css`, and `manifest.json` from the latest [GitHub Release](https://github.com/saimdeniz/obsidian-lootar/releases).
2. Copy them into `<YourVault>/.obsidian/plugins/obsidian-lootar/`.
3. Reload Obsidian and enable **Lootar**.

## Development

```bash
npm install
npm run typecheck
npm run build
```

## License

[MIT](LICENSE)
