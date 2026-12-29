import type LootarPlugin from '../main';
import type { GamePriceRecord } from '../types';
import type {
	CurioPublicAPI,
	CurioRecordShape,
	CurioSpaceShape,
	CurioThemeSnapshot,
} from '../addon/curioApiTypes';
import {
	extractSteamIdFromFields,
	isGameOwned,
	mergeScannedGamesWithCache,
} from './GameMetrics';
import { renderLootarDealsHeaderActions, renderLootarDealsView } from '../addon/LootarDealsView';
import { renderLootarOverviewView } from '../addon/LootarOverviewView';
import { renderLootarSettingsPanel } from '../addon/LootarSettingsPanel';
import { createLootarIndexMetrics } from '../addon/LootarMetrics';
import { createLootarRecordFieldsExtension } from '../addon/LootarFields';
import { renderCurioPriceBlock } from '../addon/CurioPriceBlock';
import { renderCustomSubscriptionBadges } from '../addon/LootarCoverOverlays';
import { classifySubscription, normalizeSubscriptions } from '../addon/SubscriptionIcons';
import { setLocale, t } from '../i18n';

function normalizeFolder(raw: string | undefined): string {
	return (raw ?? '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase();
}

/**
 * Pure Curio Addon Bridge for Lootar.
 * Handles both plugin load orders (Curio first or Lootar first via `curio:api-ready`),
 * delegates Space linking & enable/disable to Curio's Settings -> Addons tab, and cleans up cleanly on unload.
 */
export class CurioBridge {
	private api: CurioPublicAPI | null = null;
	private disposers: (() => void)[] = [];
	private extDisposers: (() => void)[] = [];
	private currentLocale = '';
	private apiReadyListener: ((ev: Event) => void) | null = null;
	private activeSyncBtn: HTMLButtonElement | null = null;

	constructor(private plugin: LootarPlugin) {}

	isConnected(): boolean {
		return Boolean(this.api);
	}

	openSettingsInCurio(): boolean {
		if (!this.api) return false;
		this.api.openAddonSettings('lootar');
		return true;
	}

	start(): void {
		// Always keep the listener active so toggling Curio OFF -> ON reconnects Lootar automatically!
		if (!this.apiReadyListener) {
			this.apiReadyListener = (ev: Event) => {
				const detail = (ev as CustomEvent<CurioPublicAPI>).detail;
				if (detail && typeof detail.registerAddon === 'function') {
					this.connect(detail);
				}
			};
			window.addEventListener('curio:api-ready', this.apiReadyListener);
		}
		const existing = this.findCurioApi();
		if (existing) {
			this.connect(existing);
		}
	}

	private clearExtensions(): void {
		for (const fn of this.extDisposers) {
			try { fn(); } catch { /* ignore cleanup error */ }
		}
		this.extDisposers = [];
	}

	private disconnectCurrent(): void {
		this.clearExtensions();
		for (const fn of this.disposers) {
			try { fn(); } catch { /* ignore cleanup error */ }
		}
		this.disposers = [];
		this.currentLocale = '';
		this.api = null;
		this.activeSyncBtn = null;
	}

	dispose(): void {
		if (this.apiReadyListener) {
			window.removeEventListener('curio:api-ready', this.apiReadyListener);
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

	private findCurioApi(): CurioPublicAPI | null {
		const plugins = (this.plugin.app as unknown as {
			plugins?: { plugins?: Record<string, { api?: CurioPublicAPI }> };
		}).plugins?.plugins;
		if (!plugins) return null;
		const direct = plugins['curio']?.api;
		if (direct && typeof direct.registerAddon === 'function') return direct;
		for (const inst of Object.values(plugins)) {
			if (inst?.api && typeof inst.api.registerAddon === 'function') return inst.api;
		}
		return null;
	}

	private getMergedRecordsForSpace = (space: CurioSpaceShape, spaceRecords: CurioRecordShape[]): GamePriceRecord[] => {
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

	private buildPriceMap(space: CurioSpaceShape, spaceRecords: CurioRecordShape[]): Map<string, GamePriceRecord> {
		const map = new Map<string, GamePriceRecord>();
		for (const rec of this.getMergedRecordsForSpace(space, spaceRecords)) {
			if (rec.filePath) map.set(rec.filePath, rec);
		}
		return map;
	}

	private defaultMatchesSpace = (space: CurioSpaceShape, records: CurioRecordShape[]): boolean => {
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

	private connect(api: CurioPublicAPI): void {
		if (this.api === api) return;
		this.disconnectCurrent();
		this.api = api;

		const initialTheme = api.getTheme();
		if (initialTheme.locale) {
			setLocale(initialTheme.locale);
			this.currentLocale = initialTheme.locale;
		}
		this.registerExtensions(api);

		this.disposers.push(api.onThemeChange((snap: CurioThemeSnapshot) => {
			if (snap.locale && snap.locale !== this.currentLocale) {
				this.currentLocale = snap.locale;
				setLocale(snap.locale);
				this.registerExtensions(api);
			}
		}));
	}

	private registerExtensions(api: CurioPublicAPI): void {
		this.clearExtensions();

		// 1. Register Addon Manifest + Native Settings Panel (Curio Settings -> Addons -> Lootar)
		this.extDisposers.push(api.registerAddon({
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
			renderSettings: (ctx) => {
				renderLootarSettingsPanel({
					container: ctx.container,
					plugin: this.plugin,
					ui: ctx.ui,
					spaces: ctx.spaces,
					linkedSpaceIds: ctx.linkedSpaceIds,
					mountLinkedSpaces: ctx.mountLinkedSpaces,
				});
			},
		}));

		// 2. Register `Addons -> Lootar -> Deals` Space View powered by Curio's shared Addon Shell & Library engine
		this.extDisposers.push(api.registerSpaceView({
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
				// Auto-sync Linked Space folder in memory (avoid disk saveSettings() inside render!)
				if (ctx.space.source?.mode === 'folder' && ctx.space.source.value && this.plugin.settings.folderPath !== ctx.space.source.value) {
					this.plugin.settings.folderPath = ctx.space.source.value;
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

		// 2b. Register `Addons -> Lootar -> Subscriptions` Space View
		this.extDisposers.push(api.registerSpaceView({
			id: 'lootar:overview',
			addonId: 'lootar',
			addonName: t('app_name'),
			label: t('nav_subscriptions'),
			icon: 'sparkles',
			subtitle: t('ov_subs_catalog'),
			matchesSpace: this.defaultMatchesSpace,
			renderTopBarActions: (utilsContainer, ctx) => renderLootarDealsHeaderActions({
				container: utilsContainer,
				plugin: this.plugin,
				ui: ctx.ui,
				onBindSyncBtn: (btn) => { this.activeSyncBtn = btn; },
			}),
			render: (ctx) => {
				const priceMap = this.buildPriceMap(ctx.space, ctx.records);
				return renderLootarOverviewView({
					container: ctx.container,
					plugin: this.plugin,
					space: ctx.space,
					spaceRecords: ctx.records,
					ui: ctx.ui,
					priceMap,
					onOpenInspector: ctx.onOpenInspector,
					onOpenDeals: (drill) => api.openAddonView('lootar:deals', undefined, drill),
				});
			},
		}));

		// 2c. Optional Non-Hardcoded Stats Tab rendered INLINE inside Lootar Addon Shell!
		this.extDisposers.push(api.registerSpaceView({
			id: 'lootar:stats',
			addonId: 'lootar',
			addonName: t('app_name'),
			label: t('nav_stats'),
			icon: 'bar-chart-2',
			matchesSpace: (space, records) => Boolean(this.plugin.settings.linkedStatsTabId && this.defaultMatchesSpace(space, records)),
			render: (ctx) => {
				const tabId = this.plugin.settings.linkedStatsTabId;
				if (tabId && ctx.renderStatsTab && ctx.renderStatsTab(ctx.container, tabId)) {
					return;
				}
				const box = ctx.container.createDiv('lr-ov-stats-redirect');
				box.createDiv({ text: t('ov_stats_redirect_desc'), cls: 'bc-mono lr-ov-empty' });
				const btn = box.createEl('button', { type: 'button', cls: 'bc-btn bc-btn-accent bc-mono', text: t('ov_open_stats') });
				btn.onclick = () => {
					if (tabId && api.openStatsTab) api.openStatsTab(ctx.space.id, tabId);
				};
			},
		}));

		// 3. Register Virtual Read-Only Record Fields (unlocks ALL native Curio Widgets & Library/Deals Filters!)
		this.extDisposers.push(api.registerRecordFields(createLootarRecordFieldsExtension(this.plugin)));

		// 4. Register 7 Stats Index Strip Metrics (including Next Steam Sale countdown)
		for (const m of createLootarIndexMetrics(this.plugin, this.getMergedRecordsForSpace)) {
			this.extDisposers.push(api.registerIndexMetric(m));
		}

		// 5. Register Curio Side Inspector Hero Subscription Badges (honors custom cardBadges.badgeVisuals)
		this.extDisposers.push(api.registerInspectorSection({
			id: 'lootar:sub-badges',
			addonId: 'lootar',
			addonName: t('app_name'),
			slot: 'hero',
			matchesRecord: (record) => {
				const steamId = extractSteamIdFromFields(record.fields);
				if (steamId === null) return false;
				const cached = this.plugin.priceCache.get(steamId);
				if (!cached?.subscriptions?.length) return false;
				const visuals = this.plugin.settings.cardBadges?.badgeVisuals;
				return normalizeSubscriptions(cached.subscriptions).some(
					s => !visuals?.[classifySubscription(s.name)]?.hidden,
				);
			},
			render: (ctx) => {
				const steamId = extractSteamIdFromFields(ctx.record.fields);
				if (steamId === null) return;
				const cached = this.plugin.priceCache.get(steamId);
				if (!cached?.subscriptions?.length) return;
				renderCustomSubscriptionBadges({
					parent: ctx.container,
					subs: cached.subscriptions,
					size: 'hero',
					badgeVisuals: this.plugin.settings.cardBadges?.badgeVisuals,
					ui: ctx.ui,
				});
			},
		}));

		// 6. Register Curio Side Inspector Price & ITAD Block
		this.extDisposers.push(api.registerInspectorSection({
			id: 'lootar:price-block',
			addonId: 'lootar',
			addonName: t('app_name'),
			subtitle: 'STEAM & ITAD',
			matchesRecord: (record) => extractSteamIdFromFields(record.fields) !== null,
			renderHeaderActions: (container, ctx) => {
				const steamId = extractSteamIdFromFields(ctx.record.fields);
				if (steamId === null) return;
				const ib = container.createEl('button', {
					type: 'button',
					cls: 'bc-btn bc-mono lr-pb-link-btn',
					attr: { 'aria-label': t('insp_itad') },
				});
				ctx.ui.createIcon(ib, 'compass', 11);
				ib.createSpan({ text: t('insp_itad') });
				ib.onclick = (e) => {
					e.stopPropagation();
					const safeId = Math.trunc(steamId);
					if (!Number.isFinite(safeId) || safeId <= 0) return;
					window.open(`https://isthereanydeal.com/app/${safeId}/`, '_blank', 'noopener,noreferrer');
				};
			},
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

				return renderCurioPriceBlock({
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
