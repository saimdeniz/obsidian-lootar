import type LootarPlugin from '../main';
import type { GamePriceRecord } from '../types';
import type {
	BeaconPublicAPI,
	BeaconRecordShape,
	BeaconSpaceShape,
	BeaconThemeSnapshot,
} from '../addon/beaconApiTypes';
import {
	extractSteamIdFromFields,
	isGameOwned,
	mergeScannedGamesWithCache,
} from './GameMetrics';
import { renderLootarDealsHeaderActions, renderLootarDealsView } from '../addon/LootarDealsView';
import { renderLootarSettingsPanel } from '../addon/LootarSettingsPanel';
import { createLootarIndexMetrics } from '../addon/LootarMetrics';
import { createLootarRecordFieldsExtension } from '../addon/LootarFields';
import { renderBeaconPriceBlock } from '../addon/BeaconPriceBlock';
import { renderSubscriptionBadges } from '../addon/SubscriptionIcons';
import { setLocale, t } from '../i18n';

function normalizeFolder(raw: string | undefined): string {
	return (raw ?? '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase();
}

/**
 * Pure Beacon Addon Bridge for Lootar.
 * Handles both plugin load orders (Beacon first or Lootar first via `beacon:api-ready`),
 * delegates Space linking & enable/disable to Beacon's Settings -> Addons tab, and cleans up cleanly on unload.
 */
export class BeaconBridge {
	private api: BeaconPublicAPI | null = null;
	private disposers: (() => void)[] = [];
	private apiReadyListener: ((ev: Event) => void) | null = null;
	private activeSyncBtn: HTMLButtonElement | null = null;

	constructor(private plugin: LootarPlugin) {}

	isConnected(): boolean {
		return Boolean(this.api);
	}

	openSettingsInBeacon(): boolean {
		if (!this.api) return false;
		this.api.openAddonSettings('lootar');
		return true;
	}

	start(): void {
		// Always keep the listener active so toggling Beacon OFF -> ON reconnects Lootar automatically!
		if (!this.apiReadyListener) {
			this.apiReadyListener = (ev: Event) => {
				const detail = (ev as CustomEvent<BeaconPublicAPI>).detail;
				if (detail && typeof detail.registerAddon === 'function') {
					this.connect(detail);
				}
			};
			window.addEventListener('curio:api-ready', this.apiReadyListener);
			window.addEventListener('beacon:api-ready', this.apiReadyListener);
		}
		const existing = this.findBeaconApi();
		if (existing) {
			this.connect(existing);
		}
	}

	private disconnectCurrent(): void {
		for (const fn of this.disposers) {
			try { fn(); } catch { /* ignore cleanup error */ }
		}
		this.disposers = [];
		this.api = null;
		this.activeSyncBtn = null;
	}

	dispose(): void {
		if (this.apiReadyListener) {
			window.removeEventListener('curio:api-ready', this.apiReadyListener);
			window.removeEventListener('beacon:api-ready', this.apiReadyListener);
			this.apiReadyListener = null;
		}
		this.disconnectCurrent();
	}

	notifyDataChanged(): void {
		this.api?.notifyDataChanged();
	}

	setSyncState(syncing: boolean, msg = ''): void {
		if (!this.activeSyncBtn || !this.activeSyncBtn.isConnected) return;
		this.activeSyncBtn.dataset.syncing = String(syncing);
		this.activeSyncBtn.dataset.signal = String(syncing);
		const tip = syncing ? (msg || t('sync_stop')) : (this.activeSyncBtn.dataset.idleTitle || t('sync_prices'));
		this.activeSyncBtn.setAttribute('aria-label', tip);
	}

	private findBeaconApi(): BeaconPublicAPI | null {
		const plugins = (this.plugin.app as unknown as {
			plugins?: { plugins?: Record<string, { api?: BeaconPublicAPI }> };
		}).plugins?.plugins;
		if (!plugins) return null;
		const direct = plugins['curio']?.api ?? plugins['beacon-studio']?.api ?? plugins['obsidian-beacon']?.api;
		if (direct && typeof direct.registerAddon === 'function') return direct;
		for (const inst of Object.values(plugins)) {
			if (inst?.api && typeof inst.api.registerAddon === 'function') return inst.api;
		}
		return null;
	}

	private getMergedRecordsForSpace = (space: BeaconSpaceShape, spaceRecords: BeaconRecordShape[]): GamePriceRecord[] => {
		const s = this.plugin.settings;
		const folder = space.source?.mode === 'folder' && space.source.value
			? space.source.value
			: (s.folderPath || '');
		const scanned = this.plugin.scanner.scanGameNotes(
			space.roles?.coverImage || s.drilldownConfig?.imageField || 'image',
			folder,
		);
		const merged = mergeScannedGamesWithCache(scanned.games, this.plugin.priceCache, s.currency || 'TR');
		if (spaceRecords.length) {
			const allowedPaths = new Set(spaceRecords.map(r => r.filePath));
			const filtered = merged.filter(m => allowedPaths.has(m.filePath));
			if (filtered.length > 0) return filtered;
		}
		return merged;
	};

	private buildPriceMap(space: BeaconSpaceShape, spaceRecords: BeaconRecordShape[]): Map<string, GamePriceRecord> {
		const map = new Map<string, GamePriceRecord>();
		for (const rec of this.getMergedRecordsForSpace(space, spaceRecords)) {
			if (rec.filePath) map.set(rec.filePath, rec);
		}
		return map;
	}

	private defaultMatchesSpace = (space: BeaconSpaceShape, records: BeaconRecordShape[]): boolean => {
		const lootarFolder = normalizeFolder(this.plugin.settings.folderPath);
		if (lootarFolder && space.source?.mode === 'folder') {
			const spFolder = normalizeFolder(space.source.value);
			if (spFolder && (spFolder === lootarFolder || spFolder.startsWith(`${lootarFolder}/`) || lootarFolder.startsWith(`${spFolder}/`))) {
				return true;
			}
			if (spFolder) return false;
		}
		const limit = Math.min(records.length, 120);
		for (let i = 0; i < limit; i++) {
			if (extractSteamIdFromFields(records[i]?.fields) !== null) return true;
		}
		return false;
	};

	private connect(api: BeaconPublicAPI): void {
		if (this.api === api) return;
		this.disconnectCurrent();
		this.api = api;

		const applyTheme = (snap: BeaconThemeSnapshot) => {
			if (snap.locale) setLocale(snap.locale);
		};
		applyTheme(api.getTheme());
		this.disposers.push(api.onThemeChange(applyTheme));

		// 1. Register Addon Manifest + Native Settings Panel (Beacon Settings -> Addons -> Lootar)
		this.disposers.push(api.registerAddon({
			id: 'lootar',
			name: t('app_name'),
			version: this.plugin.manifest.version || '1.0.0',
			description: t('addon_desc'),
			icon: 'tag',
			defaultMatchesSpace: this.defaultMatchesSpace,
			getStatusText: () => {
				const count = this.plugin.priceCache.getAll().length;
				return count > 0 ? `${count} cached` : '';
			},
			renderSettings: ({ container, ui, spaces, linkedSpaceIds }) => {
				renderLootarSettingsPanel({ container, plugin: this.plugin, ui, spaces, linkedSpaceIds });
			},
		}));

		// 2. Register `Addons -> Lootar -> Deals` Space View powered by Beacon's shared Addon Shell & Library engine
		this.disposers.push(api.registerSpaceView({
			id: 'lootar:deals',
			addonId: 'lootar',
			addonName: t('app_name'),
			label: t('nav_deals'),
			icon: 'tag',
			subtitle: t('addon_deals_sub'),
			matchesSpace: this.defaultMatchesSpace,
			getBadge: (space, spaceRecords) => {
				const merged = this.getMergedRecordsForSpace(space, spaceRecords);
				const onSale = merged.filter(r => !isGameOwned(r.customMetadata) && r.discountPercent > 0).length;
				return onSale > 0 ? String(onSale) : null;
			},
			renderTopBarActions: (utilsContainer, ctx) => renderLootarDealsHeaderActions({
				container: utilsContainer,
				plugin: this.plugin,
				ui: ctx.ui,
				onBindSyncBtn: (btn) => { this.activeSyncBtn = btn; },
			}),
			render: (ctx) => {
				// Auto-sync Linked Space folder for background sync
				if (ctx.space.source?.mode === 'folder' && ctx.space.source.value && this.plugin.settings.folderPath !== ctx.space.source.value) {
					this.plugin.settings.folderPath = ctx.space.source.value;
					void this.plugin.saveSettings();
				}
				const priceMap = this.buildPriceMap(ctx.space, ctx.records);
				return renderLootarDealsView({
					container: ctx.container,
					studioRoot: ctx.studioRoot,
					plugin: this.plugin,
					space: ctx.space,
					spaceRecords: ctx.records,
					schema: ctx.schema,
					ui: ctx.ui,
					priceMap,
					drilldownFilter: ctx.drilldownFilter,
					onClearDrilldown: ctx.onClearDrilldown,
					onOpenInspector: ctx.onOpenInspector,
				});
			},
		}));

		// 3. Register Virtual Read-Only Record Fields (unlocks ALL native Beacon Widgets & Library/Deals Filters!)
		this.disposers.push(api.registerRecordFields(createLootarRecordFieldsExtension(this.plugin)));

		// 4. Register 7 Stats Index Strip Metrics (including Next Steam Sale countdown)
		for (const m of createLootarIndexMetrics(this.plugin, this.getMergedRecordsForSpace)) {
			this.disposers.push(api.registerIndexMetric(m));
		}

		// 5. Register Beacon Side Inspector Hero Subscription Badges (minimal brand icons, bottom-right of Hero)
		this.disposers.push(api.registerInspectorSection({
			id: 'lootar:sub-badges',
			addonId: 'lootar',
			addonName: t('app_name'),
			slot: 'hero',
			matchesRecord: (record) => {
				const steamId = extractSteamIdFromFields(record.fields);
				if (steamId === null) return false;
				const cached = this.plugin.priceCache.get(steamId);
				return Boolean(cached?.subscriptions && cached.subscriptions.length > 0);
			},
			render: (ctx) => {
				const steamId = extractSteamIdFromFields(ctx.record.fields);
				if (steamId === null) return;
				const cached = this.plugin.priceCache.get(steamId);
				if (!cached?.subscriptions?.length) return;
				renderSubscriptionBadges(ctx.container, cached.subscriptions, { size: 'hero' });
			},
		}));

		// 6. Register Beacon Side Inspector Price & ITAD Block
		this.disposers.push(api.registerInspectorSection({
			id: 'lootar:price-block',
			addonId: 'lootar',
			addonName: t('app_name'),
			matchesRecord: (record) => extractSteamIdFromFields(record.fields) !== null,
			render: (ctx) => {
				const steamId = extractSteamIdFromFields(ctx.record.fields);
				if (steamId === null) return;
				const cached = this.plugin.priceCache.get(steamId);
				const rec: GamePriceRecord = cached
					? {
						...cached,
						title: ctx.record.title || cached.title,
						filePath: ctx.record.filePath,
						customMetadata: ctx.record.fields,
					}
					: {
						steamId,
						title: ctx.record.title,
						filePath: ctx.record.filePath,
						steamUrl: `https://store.steampowered.com/app/${steamId}`,
						currency: 'USD',
						initialPrice: 0,
						finalPrice: 0,
						discountPercent: 0,
						initialFormatted: '',
						finalFormatted: '—',
						isFree: false,
						isUnreleased: false,
						lastUpdated: 0,
						customMetadata: ctx.record.fields,
					};

				return renderBeaconPriceBlock({
					container: ctx.container,
					plugin: this.plugin,
					record: rec,
					ui: ctx.ui,
					onTargetPriceChanged: () => this.notifyDataChanged(),
				});
			},
		}));
	}
}
