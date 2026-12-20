import type { App } from 'obsidian';
import type { GamePriceRecord } from '../types';

export class PriceCacheManager {
	private app?: App;
	private pluginDir?: string;
	private cache: Map<number, GamePriceRecord> = new Map();

	constructor(app?: App, pluginDir?: string) {
		this.app = app;
		this.pluginDir = pluginDir;
	}

	setContext(app: App, pluginDir?: string): void {
		this.app = app;
		this.pluginDir = pluginDir;
	}

	private getCacheFilePath(): string {
		if (this.pluginDir) {
			return `${this.pluginDir.replace(/\\/g, '/')}/price-cache.json`;
		}
		return '.obsidian/plugins/steam-radar/price-cache.json';
	}

	/**
	 * Loads cache from separate price-cache.json file.
	 * If legacyData contains priceCache (migration from old data.json), imports it and writes to price-cache.json.
	 */
	async load(legacyData?: Record<string, unknown>): Promise<void> {
		const path = this.getCacheFilePath();
		let loadedFromFile = false;

		if (this.app?.vault?.adapter) {
			try {
				const exists = await this.app.vault.adapter.exists(path);
				if (exists) {
					const content = await this.app.vault.adapter.read(path);
					if (content && content.trim()) {
						let parsedData: unknown;
						try {
							parsedData = JSON.parse(content);
						} catch (err) {
							console.warn('SteamRadar | Error parsing price-cache.json:', err);
						}

						if (parsedData && typeof parsedData === 'object' && !Array.isArray(parsedData)) {
							const rawCache = parsedData as Record<string, Partial<GamePriceRecord>>;
							for (const [key, value] of Object.entries(rawCache)) {
								const numKey = Number(key);
								if (Number.isFinite(numKey) && value && typeof value === 'object' && typeof value.steamId === 'number' && typeof value.title === 'string') {
									this.cache.set(numKey, value as GamePriceRecord);
								}
							}
							loadedFromFile = true;
						}
					}
				}
			} catch (e) {
				console.warn('SteamRadar | Error reading price-cache.json:', e);
			}
		}

		// Backward compatibility / Migration from old single data.json
		if (!loadedFromFile && legacyData && typeof legacyData.priceCache === 'object' && legacyData.priceCache !== null) {
			const rawCache = legacyData.priceCache as Record<string, GamePriceRecord>;
			for (const [key, value] of Object.entries(rawCache)) {
				const numKey = Number(key);
				if (Number.isFinite(numKey) && value) {
					this.cache.set(numKey, value);
				}
			}
			await this.save();
		}
	}

	private saveTimeout: number | null = null;

	/** Schedules debounced save to separate price-cache.json to prevent disk thrashing */
	scheduleSave(delayMs: number = 1000): void {
		if (this.saveTimeout !== null) {
			window.clearTimeout(this.saveTimeout);
		}
		this.saveTimeout = window.setTimeout(() => {
			this.saveTimeout = null;
			this.save();
		}, delayMs);
	}

	/** Flushes any pending debounced write on plugin unload. */
	async flushSave(): Promise<void> {
		if (this.saveTimeout !== null) {
			await this.save();
		}
	}

	/** Saves cache immediately to separate price-cache.json */
	async save(): Promise<void> {
		if (this.saveTimeout !== null) {
			window.clearTimeout(this.saveTimeout);
			this.saveTimeout = null;
		}
		if (!this.app?.vault?.adapter) return;
		const path = this.getCacheFilePath();
		const rawCache: Record<string, GamePriceRecord> = {};
		for (const [key, value] of this.cache.entries()) {
			rawCache[key.toString()] = value;
		}

		try {
			await this.app.vault.adapter.write(path, JSON.stringify(rawCache, null, 2));
		} catch (e) {
			console.warn('SteamRadar | Error writing price-cache.json:', e);
		}
	}

	get(steamId: number): GamePriceRecord | undefined {
		return this.cache.get(steamId);
	}

	getAll(): GamePriceRecord[] {
		return Array.from(this.cache.values());
	}

	set(steamId: number, record: GamePriceRecord): void {
		const existing = this.cache.get(steamId);
		if (existing) {
			// If incoming record doesn't have customMetadata or image, preserve existing
			if (record.image === undefined && existing.image) record.image = existing.image;
			if ((!record.customMetadata || Object.keys(record.customMetadata).length === 0) && existing.customMetadata) {
				record.customMetadata = existing.customMetadata;
			}

			// Preserve existing historical lows if incoming is missing
			if (record.historicalLowPrice === undefined && existing.historicalLowPrice !== undefined) {
				record.historicalLowPrice = existing.historicalLowPrice;
				record.historicalLowFormatted = existing.historicalLowFormatted;
				record.historicalLowDate = existing.historicalLowDate;
				record.historicalLowDateStr = existing.historicalLowDateStr;
				record.historicalLowCut = existing.historicalLowCut;
			}

			// If current live price drops below recorded historical low, update historical low
			if (!record.isFree && !record.isUnreleased && record.finalPrice > 0) {
				const isSameCurrency = !existing.currency || existing.currency === record.currency;
				if (record.historicalLowPrice === undefined || (isSameCurrency && record.finalPrice < record.historicalLowPrice)) {
					record.historicalLowPrice = record.finalPrice;
					record.historicalLowFormatted = record.finalFormatted;
					record.historicalLowDate = record.lastUpdated;
					record.historicalLowDateStr = new Date(record.lastUpdated).toISOString().split('T')[0];
					if (record.initialPrice > 0) {
						record.historicalLowCut = Math.round((1 - record.finalPrice / record.initialPrice) * 100);
					}
				}
			}

			if (record.oneYearLowPrice === undefined && existing.oneYearLowPrice !== undefined) {
				record.oneYearLowPrice = existing.oneYearLowPrice;
				record.oneYearLowFormatted = existing.oneYearLowFormatted;
				record.oneYearLowCut = existing.oneYearLowCut;
			}

			if (record.threeMonthLowPrice === undefined && existing.threeMonthLowPrice !== undefined) {
				record.threeMonthLowPrice = existing.threeMonthLowPrice;
				record.threeMonthLowFormatted = existing.threeMonthLowFormatted;
				record.threeMonthLowCut = existing.threeMonthLowCut;
			}
		} else {
			if (!record.isFree && !record.isUnreleased && record.finalPrice > 0 && record.historicalLowPrice === undefined) {
				record.historicalLowPrice = record.finalPrice;
				record.historicalLowFormatted = record.finalFormatted;
				record.historicalLowDate = record.lastUpdated;
				if (record.initialPrice > 0 && record.discountPercent > 0) {
					record.historicalLowCut = record.discountPercent;
				}
			}
		}

		this.cache.set(steamId, record);
	}

	clear(): void {
		this.cache.clear();
	}
}
