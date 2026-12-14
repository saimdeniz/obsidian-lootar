# Lootar — Steam & ITAD Companion Addon for Obsidian Beacon

**Lootar** is a pure companion addon for [**Beacon Studio**](https://github.com/saimdeniz/obsidian-beacon) (`v1.0.2+`) built on Beacon's **Extension API (`v2`)**. It brings batch **Steam & IsThereAnyDeal (ITAD)** price tracking, historic lows (ATL / 1Y / 3M), **ITAD Subscription monitoring** (Game Pass, EA Play, Ubisoft+, Prime Gaming, etc.), HLTB $/hour value analytics, target price alerts, and a **Budget Optimizer** directly into Beacon's native editorial UI — with **zero standalone chrome duplication**.

---

## Requirements

- **Obsidian** `v1.5.0+`
- [**Beacon Studio**](https://github.com/saimdeniz/obsidian-beacon) (`beacon-studio` `v1.0.2+`) enabled in your Vault
- Markdown game notes containing a `steamId` or `steamUrl` frontmatter property
- *(Optional, recommended)* A free [IsThereAnyDeal API Key](https://isthereanydeal.com/apps/my/) for fast 200-game batch syncing, historic lows, price history charts, and subscription tracking (falls back automatically to the public Steam Store API when unset)

---

## Features

### 1. `Addons → Lootar → Deals` (Beacon Library Parity)
- Runs directly on Beacon's shared **`CollectionViewHost`** engine inside the **Addon Shell**: Saved Views, isolated `All views` + `This view` filters, Cards & Table layouts, inline Display sliders (Card Size / Aspect Ratio / Cover Fit), Sort, Group, Properties, and instant Search.
- **Cover Overlays:** Discount / `ATL` / `TARGET` stamps in the top-right corner and compact, vertically stacked **Subscription Service SVG Badges** (with red leaving-soon corner dot + hover tooltip) in the top-left corner.
- **Budget Optimizer:** Collapsible single-row budget slider that highlights the best-value wishlist picks fitting your target spend (with 1-click **Picks only** filter).
- **Minimal Top-Bar Sync:** One-click spinning **`↻`** Sync button next to Beacon's Profile Avatar showing the live countdown to the next major Steam Seasonal Sale on hover.

### 2. 14 Virtual Read-Only Record Fields (`lootar.*`)
Injected dynamically into Beacon's `SpaceIndex` (never written to your YAML frontmatter), unlocking **all 14 native Beacon Stats widgets** and Library/Deals filtering & sorting:

| Field | Type | Description |
| :--- | :--- | :--- |
| `lootar.price` | `number` | Current Steam price in your configured region currency |
| `lootar.discount` | `number` | Current discount percentage (`0–100`) |
| `lootar.discountTier` | `text` | Discount bracket (`70%+`, `50–69%`, `1–49%`, `Full Price`) |
| `lootar.onSale` | `boolean` | Whether the game is currently discounted |
| `lootar.isAtl` | `boolean` | Unowned game matching its ITAD All-Time Low |
| `lootar.costPerHour` | `number` | Price per HLTB hour (respects Beacon's duration format) |
| `lootar.savings` | `number` | Retail price minus current sale price |
| `lootar.endingSoon` | `boolean` | Active sale expiring within 48 hours |
| `lootar.targetHit` | `boolean` | Current price at or below your custom target alert |
| `lootar.priceDropped` | `boolean` | Price dropped compared to the previous sync |
| `lootar.subs` | `list` | Active ITAD subscription services (e.g. `Game Pass`, `EA Play`) |
| `lootar.inSub` | `boolean` | Included in at least one active subscription service |
| `lootar.subLeaving` | `boolean` | Scheduled to leave a subscription service soon |
| `lootar.subLeavingDate` | `date` | Earliest scheduled subscription departure date (`YYYY-MM-DD`) |

### 3. Side Inspector Integration
- **Hero Corner Badges (`slot: 'hero'`):** Minimal brand-tinted inline SVG icons in the bottom-right corner of Beacon's Side Inspector Hero whenever a game is included in an active subscription (with red indicator dot + hover date tooltip when leaving soon).
- **Price & ITAD History Block (`slot: 'body'`):** 2×2 pricing matrix (Current Price, All-Time Low, 1-Year / 3-Month Low, $/Hour HLTB), sale expiry countdown banner, interactive ITAD SVG price history chart, quick Steam/ITAD store links, and inline **Target Alert Price** editor.

### 4. 8 Stats Index Strip Metrics
Add any Lootar metric to your Stats tabs via **+ Metric → Addons** (every card drills straight into a pre-filtered `Deals` view):
- **Next Steam Sale** · **On Sale Now** · **Sale Cost** · **Potential Savings** · **ATL Deals** · **Target** · **New Drops** · **In Subscriptions**

### 5. Native Configuration in `Beacon → Settings → Addons → Lootar`
- **Linked Spaces:** Choose exactly which Beacon Spaces activate Lootar.
- **Provider & SecretStorage:** Store your ITAD API key securely via Obsidian `SecretStorage` with a built-in **Test Key** button.
- **Region & MENA-USD Support:** Supports Steam pricing regions including `TR` MENA-USD tier snapping.
- **Sync Filter Rules:** Restrict API syncing (e.g. `ownership is Wishlist`) with live Vault value autocomplete so owned games never consume ITAD quota.

---

## Installation (Manual)

1. Ensure [**Beacon Studio**](https://github.com/saimdeniz/obsidian-beacon) (`v1.0.2+`) is installed and enabled.
2. Download `main.js`, `styles.css`, and `manifest.json` from the latest GitHub Release (or build locally).
3. Copy all three files into your Vault at:
   ```text
   <YourVault>/.obsidian/plugins/obsidian-lootar/
   ```
4. Reload Obsidian, enable **Lootar** in **Settings → Community Plugins**, and configure your Linked Space & ITAD API Key inside **Beacon → Settings → Addons → Lootar**.

---

## Development

```bash
# Install dependencies
npm install

# Run TypeScript type check
npm run typecheck

# Build production bundle into dist/
npm run build
```

---

## License

[MIT](LICENSE)
