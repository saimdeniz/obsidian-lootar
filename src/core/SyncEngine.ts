import { Notice, type App } from 'obsidian';
import type { GamePriceRecord, GameSubscriptionEntry, SteamRadarPluginSettings } from '../types';
import type { ITADPriceData, ITADPriceFetcher } from './ITADPriceFetcher';
import type { SteamAppResponse, SteamPriceFetcher } from './SteamPriceFetcher';
import type { PriceCacheManager } from './PriceCacheManager';
import type { ScannedGameNote, VaultGameScanner } from './VaultGameScanner';
import { evaluateFilterRules } from '../utils/filterUtils';
import { getItadApiSecret } from '../utils/securityUtils';
import {
	fetchUsdTryExchangeRate,
	formatPrice,
	REGION_CURRENCY_MAP,
	snapSteamBasePrice,
	snapSteamDiscountPrice,
} from '../utils/currencyUtils';
import { isUnownedAtHistoricLow } from './GameMetrics';
import { t } from '../i18n';

export interface SyncCallbacks {
	onSyncState: (syncing: boolean, progressMsg?: string) => void;
	onFinished: () => void;
	saveSettings: () => Promise<void>;
	savePriceCache: () => Promise<void>;
}

/**
 * Orchestrates ITAD batch price sync, granular Steam API fallback,
 * MENA-USD/TRY Steam tier snapping, and cancellation cleanly outside `main.ts`.
 */
export class SyncEngine {
	private isSyncing = false;
	private isCancelled = false;

	constructor(
		private app: App,
		private getSettings: () => SteamRadarPluginSettings,
		private scanner: VaultGameScanner,
		private priceCache: PriceCacheManager,
		private itadFetcher: ITADPriceFetcher,
		private steamFetcher: SteamPriceFetcher,
		private cb: SyncCallbacks,
	) {}

	isRunning(): boolean {
		return this.isSyncing;
	}

	cancel(): void {
		if (!this.isSyncing) return;
		this.isCancelled = true;
		new Notice(t('notice_sync_stopping'));
		this.cb.onSyncState(false, '');
	}

	async syncPrices(forceFullRefresh = false): Promise<void> {
		if (this.isSyncing) {
			new Notice(t('notice_sync_busy'));
			return;
		}

		const settings = this.getSettings();
		this.isSyncing = true;
		this.isCancelled = false;

		const scanned = this.scanner.scanGameNotes(
			settings.drilldownConfig?.imageField || 'image',
			settings.folderPath || '',
		);

		const now = Date.now();
		const refreshHours = settings.autoRefreshIntervalHours ?? 6;
		const refreshMs = refreshHours > 0 ? refreshHours * 60 * 60 * 1000 : 0;
		const syncRules = settings.syncFilterRules || [];

		const scannedMap = new Map<number, ScannedGameNote>();
		for (const g of scanned.games) {
			if (g.steamId !== null) scannedMap.set(g.steamId, g);
		}

		const targetIds: number[] = [];
		for (const game of scannedMap.values()) {
			if (game.steamId === null) continue;
			if (!evaluateFilterRules(game.customMetadata, syncRules)) continue;
			const cached = this.priceCache.get(game.steamId);
			if (forceFullRefresh || !cached || (refreshMs > 0 && now - cached.lastUpdated > refreshMs)) {
				targetIds.push(game.steamId);
			}
		}

		if (targetIds.length === 0) {
			new Notice(t('notice_sync_uptodate'));
			this.isSyncing = false;
			this.cb.onFinished();
			return;
		}

		this.cb.onSyncState(true, `0 / ${targetIds.length}`);
		const apiKey = getItadApiSecret(this.app, settings);
		const useITAD = settings.priceSource !== 'steam' && Boolean(apiKey && apiKey.trim());

		try {
			let itadDataMap = new Map<number, ITADPriceData>();
			let steamData = new Map<number, SteamAppResponse['data']>();
			const regionInfo = REGION_CURRENCY_MAP[settings.currency || 'TR'] ?? REGION_CURRENCY_MAP['TR'];

			if (useITAD) {
				this.cb.onSyncState(true, `ITAD: 0 / ${targetIds.length}`);
				itadDataMap = await this.itadFetcher.fetchBatchPrices(
					targetIds,
					apiKey,
					regionInfo.itadCountry || 'TR',
					(p, tot) => this.cb.onSyncState(true, `ITAD: ${p} / ${tot}`),
					() => this.isCancelled,
				);

				const missingIds = targetIds.filter(id => {
					const d = itadDataMap.get(id);
					return !d || (d.finalPrice === 0 && !d.isFree && !d.isUnreleased);
				});

				if (missingIds.length > 0 && !this.isCancelled) {
					this.cb.onSyncState(true, `Steam: 0 / ${missingIds.length}`);
					const fallback = await this.steamFetcher.fetchBatchPrices(
						missingIds,
						settings.currency || 'TR',
						(p, tot) => this.cb.onSyncState(true, `Steam: ${p} / ${tot}`),
						() => this.isCancelled,
					);
					for (const [id, s] of fallback.entries()) steamData.set(id, s);
				}
			} else {
				this.cb.onSyncState(true, `Steam: 0 / ${targetIds.length}`);
				steamData = await this.steamFetcher.fetchBatchPrices(
					targetIds,
					settings.currency || 'TR',
					(p, tot) => this.cb.onSyncState(true, `Steam: ${p} / ${tot}`),
					() => this.isCancelled,
				);
			}

			if (this.isCancelled) return;

			const shouldConvertTry = Boolean(regionInfo.convertFromTry);
			const expectedCurrency = regionInfo.currency || 'USD';
			const fxRate = shouldConvertTry ? await fetchUsdTryExchangeRate() : 1;
			let syncedCount = 0;

			// Snapshot previous finalPrices before overwriting so "New Price Drops" can compare delta
			const prevSnapshot: Record<number, number> = { ...(settings.previousPrices ?? {}) };
			for (const id of targetIds) {
				const old = this.priceCache.get(id);
				if (old && old.finalPrice > 0) prevSnapshot[id] = old.finalPrice;
			}
			settings.previousPrices = prevSnapshot;

			for (const steamId of targetIds) {
				const matchingGame = scannedMap.get(steamId);
				const itadData = itadDataMap.get(steamId);
				const sData = steamData.get(steamId);
				if (!itadData && !sData) continue;

				let currency = expectedCurrency;
				let initialPrice = 0;
				let finalPrice = 0;
				let discountPercent = 0;
				let isFree = false;
				let isUnreleased = false;

				if (itadData) {
					discountPercent = itadData.discountPercent;
					isFree = Boolean(itadData.isFree);
					isUnreleased = Boolean(itadData.isUnreleased);

					if (shouldConvertTry && !isFree && !isUnreleased) {
						const rawBaseTry = itadData.initialPrice > 0 ? itadData.initialPrice / 100 : itadData.finalPrice / 100;
						initialPrice = snapSteamBasePrice(rawBaseTry / fxRate);
						finalPrice = discountPercent > 0 ? snapSteamDiscountPrice(initialPrice, discountPercent) : initialPrice;
					} else {
						currency = itadData.currency || expectedCurrency;
						initialPrice = itadData.initialPrice;
						finalPrice = itadData.finalPrice;
					}
				} else if (sData) {
					const ov = sData.price_overview;
					currency = ov?.currency || expectedCurrency;
					initialPrice = ov ? ov.initial : 0;
					finalPrice = ov ? ov.final : 0;
					discountPercent = ov ? ov.discount_percent : 0;
					isFree = Boolean(sData.is_free);
					isUnreleased = Boolean(sData.release_date?.coming_soon);
				}

				const finalFormatted = isFree ? 'Free' : (finalPrice > 0 ? formatPrice(finalPrice, currency) : (isUnreleased ? 'Coming Soon' : 'N/A'));
				const initialFormatted = initialPrice > finalPrice ? formatPrice(initialPrice, currency) : '';
				const baseForCalc = initialPrice > 0 ? initialPrice : finalPrice;

				const calcLow = (cut: number | undefined, direct: number | undefined): number | undefined => {
					if (cut !== undefined && cut > 0 && baseForCalc > 0) {
						return shouldConvertTry ? snapSteamDiscountPrice(baseForCalc, cut) : Math.round(baseForCalc * (1 - cut / 100));
					}
					if (direct !== undefined && direct > 0) {
						if (shouldConvertTry) {
							const usdCents = snapSteamBasePrice((direct / 100) / fxRate);
							return baseForCalc > 0 ? Math.min(usdCents, baseForCalc) : usdCents;
						}
						return direct;
					}
					return finalPrice > 0 ? finalPrice : undefined;
				};

				const histLow = calcLow(itadData?.historicalLowCut, itadData?.historicalLowPrice);
				const yearLow = calcLow(itadData?.oneYearLowCut, itadData?.oneYearLowPrice);
				const qtrLow = calcLow(itadData?.threeMonthLowCut, itadData?.threeMonthLowPrice);

				this.priceCache.set(steamId, this.buildRecord({
					steamId,
					matchingGame,
					sData,
					existing: this.priceCache.get(steamId),
					currency,
					initialPrice,
					finalPrice,
					discountPercent,
					initialFormatted,
					finalFormatted,
					historicalLowPrice: histLow,
					historicalLowFormatted: histLow !== undefined ? formatPrice(histLow, currency) : undefined,
					historicalLowDate: itadData?.historicalLowDate,
					historicalLowDateStr: itadData?.historicalLowDateStr,
					historicalLowCut: itadData?.historicalLowCut,
					oneYearLowPrice: yearLow,
					oneYearLowFormatted: yearLow !== undefined ? formatPrice(yearLow, currency) : undefined,
					oneYearLowCut: itadData?.oneYearLowCut,
					threeMonthLowPrice: qtrLow,
					threeMonthLowFormatted: qtrLow !== undefined ? formatPrice(qtrLow, currency) : undefined,
					threeMonthLowCut: itadData?.threeMonthLowCut,
					discountExpiry: itadData?.discountExpiry,
					discountExpiryDateStr: itadData?.discountExpiryDateStr,
					subscriptions: itadData?.subscriptions,
					isFree,
					isUnreleased,
					now,
				}));
				syncedCount++;
			}

			settings.lastScanTime = now;
			await this.cb.saveSettings();
			await this.cb.savePriceCache();

			if (!this.isCancelled) {
				new Notice(t('notice_sync_done', { count: syncedCount, source: useITAD ? 'ITAD' : 'Steam' }));
				const atlCount = this.priceCache.getAll().filter(isUnownedAtHistoricLow).length;
				if (atlCount > 0) new Notice(t('notice_sync_atl', { count: atlCount }), 6500);
			}
		} catch (err) {
			console.error('Lootar | Sync error:', err);
			new Notice(t('notice_sync_err'));
		} finally {
			const cancelled = this.isCancelled;
			this.isSyncing = false;
			this.isCancelled = false;
			this.cb.onSyncState(false, '');
			this.cb.onFinished();
			if (cancelled) new Notice(t('notice_sync_cancelled'));
		}
	}

	async syncMissingViaSteam(): Promise<void> {
		if (this.isSyncing) {
			new Notice(t('notice_sync_busy'));
			return;
		}
		const settings = this.getSettings();
		const scanned = this.scanner.scanGameNotes(
			settings.drilldownConfig?.imageField || 'image',
			settings.folderPath || '',
		);
		const scannedMap = new Map<number, ScannedGameNote>();
		const missing: number[] = [];

		for (const g of scanned.games) {
			if (g.steamId === null) continue;
			scannedMap.set(g.steamId, g);
			const c = this.priceCache.get(g.steamId);
			if (!c || (c.finalPrice === 0 && !c.isFree && !c.isUnreleased)) missing.push(g.steamId);
		}

		if (missing.length === 0) {
			new Notice(t('notice_sync_uptodate'));
			return;
		}

		this.isSyncing = true;
		this.isCancelled = false;
		this.cb.onSyncState(true, `Steam: 0 / ${missing.length}`);

		try {
			const currency = settings.currency || 'TR';
			const steamData = await this.steamFetcher.fetchBatchPrices(
				missing,
				currency,
				(p, tot) => this.cb.onSyncState(true, `Steam: ${p} / ${tot}`),
				() => this.isCancelled,
			);
			const now = Date.now();
			let count = 0;

			for (const steamId of missing) {
				const sData = steamData.get(steamId);
				if (!sData) continue;
				const ov = sData.price_overview;
				const initialPrice = ov ? ov.initial : 0;
				const finalPrice = ov ? ov.final : 0;
				const discountPercent = ov ? ov.discount_percent : 0;
				const isFree = Boolean(sData.is_free);
				const isUnreleased = Boolean(sData.release_date?.coming_soon);
				const cur = ov?.currency || currency;

				this.priceCache.set(steamId, this.buildRecord({
					steamId,
					matchingGame: scannedMap.get(steamId),
					sData,
					existing: this.priceCache.get(steamId),
					currency: cur,
					initialPrice,
					finalPrice,
					discountPercent,
					initialFormatted: initialPrice > finalPrice ? formatPrice(initialPrice, cur) : '',
					finalFormatted: isFree ? 'Free' : (finalPrice > 0 ? formatPrice(finalPrice, cur) : (isUnreleased ? 'Coming Soon' : 'N/A')),
					isFree,
					isUnreleased,
					now,
				}));
				count++;
			}

			await this.cb.savePriceCache();
			new Notice(t('notice_sync_done', { count, source: 'Steam' }));
		} catch (err) {
			console.error('Lootar | Missing Steam sync error:', err);
			new Notice(t('notice_sync_err'));
		} finally {
			this.isSyncing = false;
			this.isCancelled = false;
			this.cb.onSyncState(false, '');
			this.cb.onFinished();
		}
	}

	private buildRecord(p: {
		steamId: number;
		matchingGame?: ScannedGameNote;
		sData?: SteamAppResponse['data'];
		existing?: GamePriceRecord;
		currency: string;
		initialPrice: number;
		finalPrice: number;
		discountPercent: number;
		initialFormatted: string;
		finalFormatted: string;
		isFree: boolean;
		isUnreleased: boolean;
		historicalLowPrice?: number;
		historicalLowFormatted?: string;
		historicalLowDate?: number;
		historicalLowDateStr?: string;
		historicalLowCut?: number;
		oneYearLowPrice?: number;
		oneYearLowFormatted?: string;
		oneYearLowCut?: number;
		threeMonthLowPrice?: number;
		threeMonthLowFormatted?: string;
		threeMonthLowCut?: number;
		discountExpiry?: number | null;
		discountExpiryDateStr?: string | null;
		subscriptions?: GameSubscriptionEntry[];
		now: number;
	}): GamePriceRecord {
		return {
			steamId: p.steamId,
			title: p.matchingGame?.title || p.sData?.name || p.existing?.title || `App ${p.steamId}`,
			filePath: p.matchingGame?.filePath || p.existing?.filePath || '',
			image: p.matchingGame?.image || p.sData?.header_image || p.existing?.image || `https://cdn.cloudflare.steamstatic.com/steam/apps/${p.steamId}/header.jpg`,
			steamUrl: p.matchingGame?.steamUrl || p.existing?.steamUrl || `https://store.steampowered.com/app/${p.steamId}`,
			currency: p.currency,
			initialPrice: p.initialPrice,
			finalPrice: p.finalPrice,
			discountPercent: p.discountPercent,
			initialFormatted: p.initialFormatted,
			finalFormatted: p.finalFormatted,
			historicalLowPrice: p.historicalLowPrice ?? p.existing?.historicalLowPrice,
			historicalLowFormatted: p.historicalLowFormatted ?? p.existing?.historicalLowFormatted,
			historicalLowDate: p.historicalLowDate ?? p.existing?.historicalLowDate,
			historicalLowDateStr: p.historicalLowDateStr ?? p.existing?.historicalLowDateStr,
			historicalLowCut: p.historicalLowCut ?? p.existing?.historicalLowCut,
			oneYearLowPrice: p.oneYearLowPrice ?? p.existing?.oneYearLowPrice,
			oneYearLowFormatted: p.oneYearLowFormatted ?? p.existing?.oneYearLowFormatted,
			oneYearLowCut: p.oneYearLowCut ?? p.existing?.oneYearLowCut,
			threeMonthLowPrice: p.threeMonthLowPrice ?? p.existing?.threeMonthLowPrice,
			threeMonthLowFormatted: p.threeMonthLowFormatted ?? p.existing?.threeMonthLowFormatted,
			threeMonthLowCut: p.threeMonthLowCut ?? p.existing?.threeMonthLowCut,
			discountExpiry: p.discountPercent > 0 ? (p.discountExpiry ?? p.existing?.discountExpiry) : undefined,
			discountExpiryDateStr: p.discountPercent > 0 ? (p.discountExpiryDateStr ?? p.existing?.discountExpiryDateStr) : undefined,
			subscriptions: p.subscriptions !== undefined ? p.subscriptions : p.existing?.subscriptions,
			isFree: p.isFree,
			isUnreleased: p.isUnreleased,
			lastUpdated: p.now,
			customMetadata: p.matchingGame?.customMetadata || p.existing?.customMetadata || {},
		};
	}
}
