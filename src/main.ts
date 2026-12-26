import './styles.css';
import { debounce, Notice, Plugin, PluginSettingTab, Setting, type App, type TAbstractFile } from 'obsidian';
import { DEFAULT_CARD_BADGES, DEFAULT_SETTINGS, type SteamRadarPluginSettings } from './types';
import { PriceCacheManager } from './core/PriceCacheManager';
import { SteamPriceFetcher } from './core/SteamPriceFetcher';
import { ITADPriceFetcher } from './core/ITADPriceFetcher';
import { VaultGameScanner } from './core/VaultGameScanner';
import { SyncEngine } from './core/SyncEngine';
import { CurioBridge } from './core/CurioBridge';
import { setLocale, t } from './i18n';

/**
 * Minimal Obsidian Settings Tab for Lootar:
 * All real configuration lives inside Curio's `Settings -> Addons -> Lootar` panel.
 */
class LootarSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: LootarPlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		if (this.plugin.curioBridge?.isConnected()) {
			new Setting(containerEl)
				.setName(t('app_name'))
				.setDesc(t('set_native_hint'))
				.addButton(btn => btn
					.setButtonText(t('open_in_curio_settings'))
					.setCta()
					.onClick(() => {
						this.plugin.curioBridge.openSettingsInCurio();
					}));
		} else {
			new Setting(containerEl)
				.setName(t('curio_required_title'))
				.setDesc(t('curio_required_desc'));
		}
	}
}

/**
 * Lootar — Pure Curio Addon (zero standalone tab, zero ribbon clutter, zero duplicated UI).
 * Preserves 100% of existing `data.json`, `price-cache.json`, and ITAD SecretStorage compatibility.
 */
export default class LootarPlugin extends Plugin {
	settings: SteamRadarPluginSettings = { ...DEFAULT_SETTINGS, cardBadges: { ...DEFAULT_CARD_BADGES } };
	priceCache!: PriceCacheManager;
	priceFetcher!: SteamPriceFetcher;
	itadFetcher!: ITADPriceFetcher;
	scanner!: VaultGameScanner;
	syncEngine!: SyncEngine;
	curioBridge!: CurioBridge;
	private backgroundTimer: number | null = null;
	private startupSyncTimer: number | null = null;
	private priceCacheReady: Promise<void> = Promise.resolve();
	private priceCacheLoaded = false;
	private legacyPriceCacheRaw: Record<string, unknown> | undefined;

	async onload(): Promise<void> {
		this.priceCache = new PriceCacheManager(this.app);
		this.priceFetcher = new SteamPriceFetcher();
		this.itadFetcher = new ITADPriceFetcher();
		this.scanner = new VaultGameScanner(this.app);

		this.syncEngine = new SyncEngine(
			this.app,
			() => this.settings,
			this.scanner,
			this.priceCache,
			this.itadFetcher,
			this.priceFetcher,
			{
				onSyncState: (syncing, msg) => this.curioBridge?.setSyncState(syncing, msg),
				onFinished: () => this.notifyCurio(),
				saveSettings: () => this.saveSettings(),
				savePriceCache: () => this.savePriceCache(),
			},
		);

		await this.loadSettings();
		setLocale(this.settings.locale || 'en');

		this.addCommand({
			id: 'sync-steam-prices-now',
			name: t('cmd_sync'),
			callback: () => { void this.syncPrices(true); },
		});
		this.addCommand({
			id: 'sync-missing-prices-steam',
			name: t('cmd_sync_missing'),
			callback: () => { void this.syncMissingPricesViaSteam(); },
		});

		this.addSettingTab(new LootarSettingTab(this.app, this));

		// Connect immediately so Curio registers Lootar on frame 0 (regardless of plugin load order)
		this.curioBridge = new CurioBridge(this);
		this.curioBridge.start();

		const matchesFolder = (p?: string): boolean => {
			if (!p || !this.settings.folderPath?.trim()) return true;
			const clean = this.settings.folderPath.trim().replace(/\\/g, '/');
			const prefix = clean.endsWith('/') ? clean : `${clean}/`;
			return p.startsWith(prefix) || p === clean;
		};

		const debouncedRefresh = debounce((file?: TAbstractFile, oldPath?: string) => {
			if (!matchesFolder(file?.path) && !matchesFolder(oldPath)) return;
			this.scanner.invalidateCache();
			this.notifyCurio();
		}, 400, true);

		this.registerEvent(this.app.vault.on('modify', (f) => debouncedRefresh(f)));
		this.registerEvent(this.app.vault.on('create', (f) => debouncedRefresh(f)));
		this.registerEvent(this.app.vault.on('delete', (f) => debouncedRefresh(f)));
		this.registerEvent(this.app.vault.on('rename', (f, oldPath) => debouncedRefresh(f, oldPath)));
		this.registerEvent(this.app.metadataCache.on('changed', (f) => debouncedRefresh(f)));

		this.app.workspace.onLayoutReady(() => {
			// Load multi-MB price-cache.json asynchronously AFTER Obsidian finishes plugin startup
			// so Lootar never blocks "Loading plugins..." on cold boot!
			if (!this.priceCacheLoaded) {
				this.priceCacheLoaded = true;
				const legacyRaw = this.legacyPriceCacheRaw;
				this.legacyPriceCacheRaw = undefined;
				this.priceCacheReady = this.priceCache.load(legacyRaw).then(() => {
					if (this.priceCache.getAll().length > 0) {
						this.notifyCurio();
					}
				}).catch((err) => {
					console.warn('Lootar | Failed to load price-cache.json:', err);
				});
			}

			// Re-check once layout is ready in case Curio initialized after Lootar without firing earlier
			if (!this.curioBridge.isConnected()) {
				this.curioBridge.start();
			}

			// Defer auto-sync check slightly so cold startup UI & covers paint smoothly first
			this.startupSyncTimer = window.setTimeout(() => {
				this.startupSyncTimer = null;
				void this.priceCacheReady.then(() => this.rescheduleAutoSync());
			}, 4000);
		});
	}

	onunload(): void {
		this.curioBridge?.dispose();
		void this.priceCache?.flushSave?.();
		if (this.startupSyncTimer !== null) {
			window.clearTimeout(this.startupSyncTimer);
			this.startupSyncTimer = null;
		}
		if (this.backgroundTimer !== null) {
			window.clearInterval(this.backgroundTimer);
			this.backgroundTimer = null;
		}
	}

	async loadSettings(): Promise<void> {
		const raw = (await this.loadData()) as Partial<SteamRadarPluginSettings> | null;
		this.settings = {
			...DEFAULT_SETTINGS,
			...(raw ?? {}),
			syncFilterRules: Array.isArray(raw?.syncFilterRules) ? raw.syncFilterRules : [],
			dealsSavedViews: Array.isArray(raw?.dealsSavedViews) ? raw.dealsSavedViews : [],
			targetPrices: raw?.targetPrices && typeof raw.targetPrices === 'object' ? raw.targetPrices : {},
			previousPrices: raw?.previousPrices && typeof raw.previousPrices === 'object' ? raw.previousPrices : {},
			cardBadges: {
				...DEFAULT_CARD_BADGES,
				...(raw?.cardBadges && typeof raw.cardBadges === 'object' ? raw.cardBadges : {}),
				cornerLayouts: {
					...(DEFAULT_CARD_BADGES.cornerLayouts ?? {}),
					...(raw?.cardBadges?.cornerLayouts && typeof raw.cardBadges.cornerLayouts === 'object'
						? raw.cardBadges.cornerLayouts
						: {}),
				},
				badgeVisuals: raw?.cardBadges?.badgeVisuals && typeof raw.cardBadges.badgeVisuals === 'object'
					? { ...raw.cardBadges.badgeVisuals }
					: undefined,
			},
		};

		const configDir = this.app.vault.configDir || '.obsidian';
		const pluginDir = this.manifest?.dir || `${configDir}/plugins/${this.manifest?.id || 'steam-radar'}`;
		this.priceCache.setContext(this.app, pluginDir);
		if (this.app.workspace.layoutReady) {
			this.priceCacheLoaded = true;
			await this.priceCache.load(raw as Record<string, unknown> | undefined);
		} else {
			this.legacyPriceCacheRaw = raw as Record<string, unknown> | undefined;
		}
	}

	async saveSettings(): Promise<void> {
		const copy: Record<string, unknown> = { ...this.settings };
		delete copy['priceCache'];
		if (this.settings.itadApiKeySecretId && this.settings.itadApiKey) {
			delete copy['itadApiKey'];
		}
		await this.saveData(copy);
	}

	async savePriceCache(): Promise<void> {
		this.priceCache.scheduleSave(800);
	}

	async clearPriceCache(): Promise<void> {
		await this.priceCacheReady;
		this.priceCache.clear();
		await this.priceCache.save();
		new Notice(t('notice_cache_cleared'));
		this.notifyCurio();
	}

	notifyCurio(): void {
		this.curioBridge?.notifyDataChanged();
	}

	async syncPrices(force = false): Promise<void> {
		await this.priceCacheReady;
		return this.syncEngine.syncPrices(force);
	}
	async syncMissingPricesViaSteam(): Promise<void> {
		await this.priceCacheReady;
		return this.syncEngine.syncMissingViaSteam();
	}
	cancelSync(): void { this.syncEngine.cancel(); }

	rescheduleAutoSync(): void {
		if (this.backgroundTimer !== null) {
			window.clearInterval(this.backgroundTimer);
			this.backgroundTimer = null;
		}
		const hours = this.settings.autoRefreshIntervalHours ?? 6;
		if (hours <= 0) return;

		const intervalMs = hours * 60 * 60 * 1000;
		if (Date.now() - (this.settings.lastScanTime || 0) > intervalMs) {
			void this.syncPrices(false);
		}
		this.backgroundTimer = window.setInterval(() => { void this.syncPrices(false); }, intervalMs);
	}
}
