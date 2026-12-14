import type { GamePriceRecord, SteamRadarPluginSettings } from '../types';
import type { ScannedGameNote } from './VaultGameScanner';
import type { PriceCacheManager } from './PriceCacheManager';
import { parsePlaytimeHours } from '../utils/timeUtils';
import { formatPrice, REGION_CURRENCY_MAP } from '../utils/currencyUtils';

export interface PortfolioSummary {
	totalGames: number;
	wishlistCount: number;
	ownedCount: number;
	onSaleCount: number;
	maxDiscount: number;
	atlCount: number;
	originalCents: number;
	saleCostCents: number;
	savingsCents: number;
	ownedValueCents: number;
	isOnlyOwned: boolean;
	currencySymbol: string;
}

/** Case-insensitive ownership check handling both scalar and array frontmatter. */
export function isGameOwned(metadata: Record<string, unknown> | undefined): boolean {
	if (!metadata) return false;
	const raw = metadata['ownership'] ?? metadata['Ownership'];
	if (!raw) return false;
	if (Array.isArray(raw)) {
		return raw.some(item => item != null && String(item).trim().toLowerCase() === 'owned');
	}
	return String(raw).trim().toLowerCase() === 'owned';
}

/** Extracts a Steam AppID from generic frontmatter fields (used by Beacon space/record matching). */
export function extractSteamIdFromFields(fields: Record<string, unknown> | undefined): number | null {
	if (!fields) return null;
	const rawId = fields['steamId'] ?? fields['steam_appid'] ?? fields['steamAppId'] ?? fields['appId'] ?? fields['steam_id'];
	if (rawId !== undefined && rawId !== null && typeof rawId !== 'boolean') {
		const parsed = Number(rawId);
		if (Number.isFinite(parsed) && parsed > 0) return parsed;
	}
	for (const key of ['steamUrl', 'steam', 'url']) {
		const rawUrl = fields[key];
		if (typeof rawUrl === 'string' && rawUrl.includes('steampowered.com')) {
			const match = rawUrl.match(/\/app\/(\d+)/);
			if (match) {
				const parsed = parseInt(match[1], 10);
				if (Number.isFinite(parsed) && parsed > 0) return parsed;
			}
		}
	}
	return null;
}

/** True when an unowned game is currently priced at or below the user's configured Target Alert Price. */
export function isTargetPriceHit(
	record: GamePriceRecord,
	targetPrices: Record<number, number> | undefined,
): boolean {
	if (isGameOwned(record.customMetadata)) return false;
	const target = targetPrices?.[record.steamId];
	if (!target || target <= 0 || record.finalPrice <= 0) return false;
	return record.finalPrice <= target;
}

/** True when an unowned game dropped in price compared to the previous sync snapshot. */
export function isNewPriceDrop(
	record: GamePriceRecord,
	previousPrices: Record<number, number> | undefined,
): boolean {
	if (isGameOwned(record.customMetadata)) return false;
	const prev = previousPrices?.[record.steamId];
	if (!prev || prev <= 0 || record.finalPrice <= 0) return false;
	return record.finalPrice < prev;
}

/** Greedy value-first budget picker prioritizing Target Hits, ATL, high discounts, and low $/Hour. */
export function pickBudgetDeals(
	records: GamePriceRecord[],
	budgetCents: number,
	targetPrices: Record<number, number> | undefined,
	unit: 'minutes' | 'hours' = 'minutes',
): { picks: GamePriceRecord[]; totalCents: number } {
	if (budgetCents <= 0) return { picks: [], totalCents: 0 };
	const eligible = records.filter(r =>
		!isGameOwned(r.customMetadata) &&
		!r.isFree &&
		!r.isUnreleased &&
		r.finalPrice > 0 &&
		r.finalPrice <= budgetCents &&
		(r.discountPercent > 0 || isUnownedAtHistoricLow(r) || isTargetPriceHit(r, targetPrices)),
	);

	const scoreOf = (r: GamePriceRecord): number => {
		let score = r.discountPercent * 1.4;
		if (isTargetPriceHit(r, targetPrices)) score += 65;
		if (isUnownedAtHistoricLow(r)) score += 45;
		const cph = getCostPerHourCents(r, unit);
		if (cph && cph.centsPerHour > 0) {
			score += Math.max(0, 35 - (cph.centsPerHour / 100) * 8);
		}
		return score;
	};

	eligible.sort((a, b) => scoreOf(b) - scoreOf(a) || a.finalPrice - b.finalPrice);

	const picks: GamePriceRecord[] = [];
	let spent = 0;
	for (const r of eligible) {
		if (spent + r.finalPrice <= budgetCents) {
			picks.push(r);
			spent += r.finalPrice;
		}
	}
	return { picks, totalCents: spent };
}

/** True when an unowned game is currently priced at or below its recorded All-Time Low. */
export function isUnownedAtHistoricLow(record: GamePriceRecord): boolean {
	if (isGameOwned(record.customMetadata)) return false;
	if (record.finalPrice <= 0 || !record.historicalLowPrice) return false;
	return record.finalPrice <= record.historicalLowPrice;
}

/** Computes Cost / Hour in minor units (cents) using HLTB frontmatter duration, or null. */
export function getCostPerHourCents(
	record: GamePriceRecord,
	unit: 'minutes' | 'hours' = 'minutes',
): { centsPerHour: number; hours: number; isGreatValue: boolean } | null {
	const fm = record.customMetadata;
	const rawHltb = fm['hltbMain'] ?? fm['hltbMainExtra'] ?? fm['hltbCompletionist'];
	const hours = parsePlaytimeHours(rawHltb, unit);
	if (hours <= 0 || record.finalPrice <= 0) return null;
	const centsPerHour = Math.round(record.finalPrice / hours);
	const isGreatValue = record.currency === 'TRY' ? centsPerHour < 5000 : centsPerHour < 150;
	return { centsPerHour, hours, isGreatValue };
}

/** Merges live scanned vault game notes with cached ITAD/Steam pricing records. */
export function mergeScannedGamesWithCache(
	scannedGames: ScannedGameNote[],
	priceCache: PriceCacheManager,
	defaultCurrency: string,
): GamePriceRecord[] {
	const region = REGION_CURRENCY_MAP[defaultCurrency] ?? REGION_CURRENCY_MAP['TR'];
	const fallbackCurrency = region.currency || 'USD';

	return scannedGames
		.filter((g): g is ScannedGameNote & { steamId: number } => g.steamId !== null)
		.map(g => {
			const cached = priceCache.get(g.steamId);
			if (cached) {
				return {
					...cached,
					title: g.title,
					filePath: g.filePath,
					image: g.image || cached.image,
					steamUrl: g.steamUrl || cached.steamUrl,
					customMetadata: g.customMetadata,
				};
			}
			return {
				steamId: g.steamId,
				title: g.title,
				filePath: g.filePath,
				image: g.image,
				steamUrl: g.steamUrl || `https://store.steampowered.com/app/${g.steamId}`,
				currency: fallbackCurrency,
				initialPrice: 0,
				finalPrice: 0,
				discountPercent: 0,
				initialFormatted: '',
				finalFormatted: '—',
				isFree: false,
				isUnreleased: false,
				lastUpdated: 0,
				customMetadata: g.customMetadata,
			};
		});
}

/** Computes dynamic Financial & Radar Index Strip totals for the currently visible games. */
export function computePortfolioSummary(
	records: GamePriceRecord[],
	settings: SteamRadarPluginSettings,
): PortfolioSummary {
	const region = REGION_CURRENCY_MAP[settings.currency || 'TR'] ?? REGION_CURRENCY_MAP['TR'];
	let wishlistCount = 0;
	let ownedCount = 0;
	let onSaleCount = 0;
	let maxDiscount = 0;
	let atlCount = 0;
	let toBuyOrig = 0;
	let toBuySale = 0;
	let ownedOrig = 0;

	for (const r of records) {
		if (r.discountPercent > 0) {
			onSaleCount++;
			if (r.discountPercent > maxDiscount) maxDiscount = r.discountPercent;
		}
		if (isUnownedAtHistoricLow(r)) atlCount++;

		const owned = isGameOwned(r.customMetadata);
		if (owned) {
			ownedCount++;
			if (!r.isFree && !r.isUnreleased && r.initialPrice > 0) ownedOrig += r.initialPrice;
		} else {
			wishlistCount++;
			if (!r.isFree && !r.isUnreleased) {
				const base = r.initialPrice > 0 ? r.initialPrice : r.finalPrice;
				toBuyOrig += base;
				toBuySale += r.finalPrice;
			}
		}
	}

	const isOnlyOwned = wishlistCount === 0 && ownedCount > 0;
	const originalCents = isOnlyOwned ? ownedOrig : toBuyOrig;
	const saleCostCents = isOnlyOwned ? ownedOrig : toBuySale;
	const savingsCents = Math.max(0, originalCents - saleCostCents);

	return {
		totalGames: records.length,
		wishlistCount,
		ownedCount,
		onSaleCount,
		maxDiscount,
		atlCount,
		originalCents,
		saleCostCents,
		savingsCents,
		ownedValueCents: ownedOrig,
		isOnlyOwned,
		currencySymbol: region.symbol,
	};
}

export function formatMoneySum(cents: number, symbol: string): string {
	return `${symbol}${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatRecordPrice(record: GamePriceRecord): string {
	if (record.isFree) return 'Free';
	if (record.finalPrice > 0) return record.finalFormatted || formatPrice(record.finalPrice, record.currency);
	if (record.isUnreleased) return 'TBA';
	return '—';
}
