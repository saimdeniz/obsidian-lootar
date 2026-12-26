import { requestUrl } from 'obsidian';
import type { GameSubscriptionEntry } from '../types';
import { formatPrice, snapSteamDiscountPrice } from '../utils/currencyUtils';

export interface ITADPriceData {
	steamId: number;
	initialPrice: number; // in minor units / cents (e.g. 1499)
	finalPrice: number; // in minor units / cents (e.g. 749)
	discountPercent: number; // e.g. 50
	initialFormatted: string;
	finalFormatted: string;
	currency: string;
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
	isFree: boolean;
	isUnreleased: boolean;
}

export interface ITADHistoryLowSummary {
	price: number;
	cut: number;
	dateStr: string;
	formatted: string;
}

export interface ITADHistoryPoint {
	timestamp: number;
	dateStr: string;
	price: number;
	cut: number;
	formatted: string;
}

export interface ITADHistoryResult {
	allTimeLow?: ITADHistoryLowSummary;
	oneYearLow?: ITADHistoryLowSummary;
	threeMonthLow?: ITADHistoryLowSummary;
	historyPoints: ITADHistoryPoint[];
}

interface RawITADAmount { amount?: number | string; amountInt?: number; currency?: string; cut?: number | string; recorded?: number; timestamp?: number; }
interface RawITADDeal { shop?: { id?: number }; price?: RawITADAmount; regular?: RawITADAmount; cut?: number | string; storeLow?: RawITADAmount; expiry?: string; timestamp?: number | string; }
interface RawITADPriceItem { id?: string; deals?: RawITADDeal[]; historyLow?: { all?: RawITADAmount; y1?: RawITADAmount; m3?: RawITADAmount }; }
interface RawITADSubEntry { id?: number; name?: string; leaving?: string | null; }
interface RawITADGameSubsItem { id?: string; subs?: RawITADSubEntry[]; }
interface RawITADHistoryEntry {
	price?: RawITADAmount;
	deal?: RawITADDeal;
	shop?: { id?: number; name?: string };
	cut?: number | string;
	timestamp?: number | string;
	time?: string;
}

export class ITADPriceFetcher {
	private readonly STEAM_SHOP_ID = 61; // ITAD Steam Shop ID
	private readonly MAX_HISTORY_CACHE_SIZE = 200;
	private historyCache = new Map<string, { timestamp: number; data: ITADHistoryResult }>();

	private sanitizeApiKey(apiKey: string): string {
		return apiKey.trim().replace(/[\r\n]+/g, '');
	}

	private async sleep(ms: number): Promise<void> {
		return new Promise(resolve => setTimeout(resolve, ms));
	}

	/** Helper to execute requestUrl with exponential backoff on 429 rate limits */
	private async requestWithRetry(options: Parameters<typeof requestUrl>[0], maxRetries: number = 3): Promise<ReturnType<typeof requestUrl>> {
		let attempt = 0;
		while (attempt <= maxRetries) {
			try {
				const res = await requestUrl(options);
				if (res.status === 429 || res.status >= 500) {
					if (attempt >= maxRetries) return res;
					attempt++;
					const retryAfterHeader = res.headers?.['retry-after'];
					const parsedSeconds = retryAfterHeader ? parseInt(retryAfterHeader, 10) : NaN;
					const waitSeconds = Number.isFinite(parsedSeconds) && parsedSeconds > 0 ? parsedSeconds : Math.pow(2, attempt);
					console.warn(`Lootar | ITAD HTTP ${res.status}. Backing off for ${waitSeconds}s (attempt ${attempt}/${maxRetries})...`);
					await this.sleep(waitSeconds * 1000);
					continue;
				}
				return res;
			} catch (e: unknown) {
				if (attempt >= maxRetries) throw e;
				const err = e as { status?: number };
				if (err?.status === 429 || (err?.status !== undefined && err.status >= 500) || err?.status === undefined) {
					attempt++;
					const waitSeconds = Math.pow(2, attempt) + 1;
					console.warn(`Lootar | ITAD Network/Server Error (${err?.status || 'transient'}). Backing off for ${waitSeconds}s (attempt ${attempt}/${maxRetries})...`);
					await this.sleep(waitSeconds * 1000);
					continue;
				}
				throw e;
			}
		}
		throw new Error("Unreachable");
	}

	/** Tests API connection with a sample lookup */
	async testApiKey(apiKey: string): Promise<{ success: boolean; message: string }> {
		if (!apiKey || !apiKey.trim()) {
			return { success: false, message: 'API key cannot be empty. Please link a Secret or enter a key.' };
		}

		const cleanKey = this.sanitizeApiKey(apiKey);

		try {
			const res = await this.requestWithRetry({
				url: `https://api.isthereanydeal.com/lookup/id/shop/${this.STEAM_SHOP_ID}/v1`,
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'Accept': 'application/json',
					'ITAD-API-Key': cleanKey,
				},
				body: JSON.stringify(['app/250900']),
			});

			if (res.status === 200 && res.json) {
				return { success: true, message: 'Connection successful. ITAD API key is active and working.' };
			}
			return { success: false, message: `ITAD API responded with status ${res.status}: ${res.text || 'Unknown error'}` };
		} catch (e: unknown) {
			console.error('Lootar | ITAD test error:', e);
			const err = e as { status?: number; message?: string };
			const status = err?.status;
			if (status === 401 || status === 403) {
				return { success: false, message: 'Invalid ITAD API key. Please check your key.' };
			}
			if (status === 429) {
				return { success: false, message: 'ITAD rate limit reached. Please wait a moment and try again.' };
			}
			return { success: false, message: `Failed to connect to ITAD: ${err?.message || 'Network error'}` };
		}
	}

	/**
	 * Ultra-fast bulk price and history sync via IsThereAnyDeal API v3 (Steam-only filter: shops=61).
	 * Fetches current deals along with All-Time, 1-Year, and 3-Month low prices in chunks of 200.
	 */
	async fetchBatchPrices(
		steamIds: number[],
		apiKey: string,
		countryCode: string = 'TR',
		onProgress?: (processed: number, total: number) => void,
		isCancelled?: () => boolean,
	): Promise<Map<number, ITADPriceData>> {
		const results = new Map<number, ITADPriceData>();
		if (steamIds.length === 0 || !apiKey || !apiKey.trim()) return results;

		const cleanKey = this.sanitizeApiKey(apiKey);
		if (!cleanKey) return results;
		let country = countryCode.toUpperCase();
		if (country === 'EU') country = 'DE';

		// Step 1: Bulk lookup Steam AppIDs -> ITAD Game UUIDs (Up to 500 per chunk)
		const steamIdToItadUuid = new Map<number, string>();
		const itadUuidToSteamId = new Map<string, number>();

		const LOOKUP_CHUNK_SIZE = 500;
		for (let i = 0; i < steamIds.length; i += LOOKUP_CHUNK_SIZE) {
			if (isCancelled && isCancelled()) break;

			const chunk = steamIds.slice(i, i + LOOKUP_CHUNK_SIZE);
			const chunkStrIds: string[] = [];
			for (const id of chunk) {
				chunkStrIds.push(`app/${id}`);
			}

			try {
				const lookupRes = await this.requestWithRetry({
					url: `https://api.isthereanydeal.com/lookup/id/shop/${this.STEAM_SHOP_ID}/v1`,
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
						'Accept': 'application/json',
						'ITAD-API-Key': cleanKey,
					},
					body: JSON.stringify(chunkStrIds),
				});

				if (lookupRes.status === 200 && lookupRes.json) {
					const mapping = lookupRes.json as Record<string, string | null>;
					for (const [key, itadUuid] of Object.entries(mapping)) {
						if (itadUuid && typeof itadUuid === 'string') {
							const cleanIdStr = key.replace(/^app\//i, '').trim();
							const numId = Number(cleanIdStr);
							if (!isNaN(numId) && numId > 0) {
								steamIdToItadUuid.set(numId, itadUuid);
								itadUuidToSteamId.set(itadUuid, numId);
							}
						}
					}
				} else {
					console.warn('Lootar | ITAD lookup non-200 response:', lookupRes.status, lookupRes.text);
				}
			} catch (e) {
				console.warn('Lootar | ITAD lookup error on chunk:', e);
			}
		}

		if (isCancelled && isCancelled()) {
			return results;
		}

		const itadUuids = Array.from(itadUuidToSteamId.keys());
		if (itadUuids.length === 0) return results;

		// Step 2: Bulk fetch Game Prices & Historical Lows (All-Time, 1-Year, 3-Month) via /games/prices/v3
		const PRICES_CHUNK_SIZE = 200;
		let processed = 0;

		for (let i = 0; i < itadUuids.length; i += PRICES_CHUNK_SIZE) {
			if (isCancelled && isCancelled()) break;
			const chunkUuids = itadUuids.slice(i, i + PRICES_CHUNK_SIZE);

			try {
				let pricesRes: Awaited<ReturnType<typeof requestUrl>>;
				try {
					pricesRes = await this.requestWithRetry({
						url: `https://api.isthereanydeal.com/games/prices/v3?country=${country}&shops=${this.STEAM_SHOP_ID}`,
						method: 'POST',
						headers: {
							'Content-Type': 'application/json',
							'Accept': 'application/json',
							'ITAD-API-Key': cleanKey,
						},
						body: JSON.stringify(chunkUuids),
					});
				} catch (shopErr) {
					console.warn('Lootar | Primary ITAD /games/prices/v3 query failed, retrying with backoff:', shopErr);
					await this.sleep(1500);
					pricesRes = await this.requestWithRetry({
						url: `https://api.isthereanydeal.com/games/prices/v3?country=${country}&shops=${this.STEAM_SHOP_ID}`,
						method: 'POST',
						headers: {
							'Content-Type': 'application/json',
							'Accept': 'application/json',
							'ITAD-API-Key': cleanKey,
						},
						body: JSON.stringify(chunkUuids),
					});
				}

				if (pricesRes && pricesRes.status === 200 && pricesRes.json) {
					const pricesList: RawITADPriceItem[] = Array.isArray(pricesRes.json) ? pricesRes.json : [];

					for (const item of pricesList) {
						const itadUuid = item.id;
						if (!itadUuid) continue;
						const steamId = itadUuidToSteamId.get(itadUuid);
						if (!steamId) continue;

						const steamDeals = Array.isArray(item.deals) ? item.deals.filter(d => d.shop?.id === this.STEAM_SHOP_ID) : [];
						const deal = steamDeals.length > 0 ? steamDeals[0] : null;
						const historyLow = item.historyLow;

						let initialPrice = 0;
						let finalPrice = 0;
						let discountPercent = 0;
						let currency = 'USD';
						let isFree = false;
						const isUnreleased = false;

						if (deal && deal.price && deal.price.amount !== undefined) {
							const rawCurrency = deal.price.currency || (country === 'TR' ? 'TRY' : 'USD');
							currency = (rawCurrency === 'TL') ? 'TRY' : rawCurrency;
							discountPercent = Math.round(Number(deal.cut) || 0);

							const dealPrice = Number(deal.price.amount);
							const regularPrice = deal.regular && deal.regular.amount !== undefined ? Number(deal.regular.amount) : dealPrice;

							finalPrice = Math.round(dealPrice * 100);
							initialPrice = Math.round(regularPrice * 100);

							if (finalPrice === 0 && discountPercent === 0) {
								isFree = true;
							}
						}

						const finalFormatted = isFree ? 'Free' : (finalPrice > 0 ? formatPrice(finalPrice, currency) : (isUnreleased ? 'Coming Soon' : 'N/A'));
						const initialFormatted = initialPrice > finalPrice ? formatPrice(initialPrice, currency) : '';
						const baseForCuts = initialPrice > 0 ? initialPrice : finalPrice;

						const extractHistoryLow = (hlObj?: RawITADAmount): { price: number; cut: number; recorded?: number; dateStr?: string } | undefined => {
							if (!hlObj || hlObj.amount === undefined || hlObj.amount === null) return undefined;
							const amount = Number(hlObj.amount);
							if (isNaN(amount) || amount < 0) return undefined;

							const price = Math.round(amount * 100);
							let cut = hlObj.cut !== undefined && hlObj.cut !== null ? Math.round(Number(hlObj.cut)) : 0;
							if (cut === 0 && baseForCuts > 0 && price < baseForCuts) {
								cut = Math.round((1 - price / baseForCuts) * 100);
							}
							const recorded = hlObj.recorded || hlObj.timestamp;
							let dateStr: string | undefined;
							if (recorded) {
								const timeMs = recorded < 10000000000 ? recorded * 1000 : recorded;
								const d = new Date(timeMs);
								if (!isNaN(d.getTime())) {
									dateStr = d.toISOString().split('T')[0];
								}
							}
							return { price, cut, recorded, dateStr };
						};

						// All-Time Low
						const allTime = extractHistoryLow(historyLow?.all) || extractHistoryLow(deal?.storeLow);
						const historicalLowPrice = allTime ? allTime.price : (finalPrice > 0 ? finalPrice : undefined);
						const historicalLowCut = allTime ? allTime.cut : undefined;
						const historicalLowDate = allTime?.recorded;
						const historicalLowDateStr = allTime?.dateStr;
						const historicalLowFormatted = historicalLowPrice !== undefined ? formatPrice(historicalLowPrice, currency) : undefined;

						// 1-Year Low
						const y1 = extractHistoryLow(historyLow?.y1);
						const oneYearLowPrice = y1 ? y1.price : (finalPrice > 0 ? finalPrice : undefined);
						const oneYearLowCut = y1 ? y1.cut : undefined;
						const oneYearLowFormatted = oneYearLowPrice !== undefined ? formatPrice(oneYearLowPrice, currency) : undefined;

						// 3-Month Low
						const m3 = extractHistoryLow(historyLow?.m3);
						const threeMonthLowPrice = m3 ? m3.price : (finalPrice > 0 ? finalPrice : undefined);
						const threeMonthLowCut = m3 ? m3.cut : undefined;
						const threeMonthLowFormatted = threeMonthLowPrice !== undefined ? formatPrice(threeMonthLowPrice, currency) : undefined;

						// Discount Expiration Date / Time
						let discountExpiry: number | undefined;
						let discountExpiryDateStr: string | undefined;
						if (deal && deal.expiry) {
							const expDate = new Date(deal.expiry);
							const expTime = expDate.getTime();
							if (!isNaN(expTime)) {
								discountExpiry = expTime;
								discountExpiryDateStr = deal.expiry;
							}
						}

						results.set(steamId, {
							steamId,
							initialPrice,
							finalPrice,
							discountPercent,
							initialFormatted,
							finalFormatted,
							currency,
							historicalLowPrice,
							historicalLowFormatted,
							historicalLowDate,
							historicalLowDateStr,
							historicalLowCut,
							oneYearLowPrice,
							oneYearLowFormatted,
							oneYearLowCut,
							threeMonthLowPrice,
							threeMonthLowFormatted,
							threeMonthLowCut,
							discountExpiry,
							discountExpiryDateStr,
							isFree,
							isUnreleased: false,
						});
					}
				} else {
					console.warn('Lootar | ITAD prices non-200 response:', pricesRes?.status, pricesRes?.text);
				}
			} catch (e) {
				console.warn('Lootar | ITAD prices error on chunk:', e);
			}

			// Step 2b: Bulk fetch Subscription availability via official ITAD /games/subs/v1 (same 200-UUID chunk)
			if (!(isCancelled && isCancelled())) {
				try {
					const subsRes = await this.requestWithRetry({
						url: `https://api.isthereanydeal.com/games/subs/v1?country=${country}`,
						method: 'POST',
						headers: {
							'Content-Type': 'application/json',
							'Accept': 'application/json',
							'ITAD-API-Key': cleanKey,
						},
						body: JSON.stringify(chunkUuids),
					}, 2);

					if (subsRes && subsRes.status === 200 && Array.isArray(subsRes.json)) {
						const subsList = subsRes.json as RawITADGameSubsItem[];
						const seenSubsBySteamId = new Set<number>();
						for (const item of subsList) {
							if (!item?.id) continue;
							const steamId = itadUuidToSteamId.get(item.id);
							if (!steamId) continue;
							seenSubsBySteamId.add(steamId);

							const parsed: GameSubscriptionEntry[] = [];
							const seenNames = new Set<string>();
							for (const s of (Array.isArray(item.subs) ? item.subs : [])) {
								const cleanName = typeof s?.name === 'string' ? s.name.trim() : '';
								if (!cleanName) continue;
								const norm = cleanName.toLowerCase();
								if (seenNames.has(norm)) continue;
								seenNames.add(norm);
								parsed.push({
									id: typeof s.id === 'number' ? s.id : 0,
									name: cleanName,
									leaving: typeof s.leaving === 'string' && s.leaving.trim() ? s.leaving.trim() : null,
								});
							}

							const existingEntry = results.get(steamId);
							if (existingEntry) {
								existingEntry.subscriptions = parsed;
							}
						}
						// Mark games returned in chunkUuids that weren't in subsList as having 0 active subscriptions
						for (const uuid of chunkUuids) {
							const sid = itadUuidToSteamId.get(uuid);
							if (sid && !seenSubsBySteamId.has(sid)) {
								const existingEntry = results.get(sid);
								if (existingEntry && existingEntry.subscriptions === undefined) {
									existingEntry.subscriptions = [];
								}
							}
						}
					}
				} catch (subErr) {
					console.warn('Lootar | ITAD /games/subs/v1 error on chunk (prices unaffected):', subErr);
				}
			}

			processed += chunkUuids.length;
			if (onProgress) {
				onProgress(Math.min(processed, itadUuids.length), itadUuids.length);
			}
		}

		return results;
	}

	/** Fetches full historical price timeline (All-Time, 1-Year, 3-Month Lows) for an individual Steam game with since param */
	async fetchGameSteamHistory(
		steamId: number,
		apiKey: string,
		countryCode: string = 'TR',
		basePriceCents?: number,
		targetCurrency?: string,
	): Promise<ITADHistoryResult | null> {
		if (!steamId || !apiKey || !apiKey.trim()) return null;

		const cleanKey = this.sanitizeApiKey(apiKey);
		if (!cleanKey) return null;
		let country = countryCode.toUpperCase();
		if (country === 'EU') country = 'DE';

		const cacheKey = `${steamId}_${country}_${targetCurrency || 'DEF'}`;
		const cached = this.historyCache.get(cacheKey);
		if (cached && Date.now() - cached.timestamp < 2 * 60 * 60 * 1000) {
			return cached.data;
		}

		try {
			// Step 1: Lookup ITAD UUID
			const lookupRes = await this.requestWithRetry({
				url: `https://api.isthereanydeal.com/lookup/id/shop/${this.STEAM_SHOP_ID}/v1`,
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'Accept': 'application/json',
					'ITAD-API-Key': cleanKey,
				},
				body: JSON.stringify([`app/${steamId}`]),
			});

			if (lookupRes.status !== 200 || !lookupRes.json) return null;
			const itadUuid = lookupRes.json[`app/${steamId}`];
			if (!itadUuid || typeof itadUuid !== 'string') return null;

			// Step 2: Fetch full price history for this game using since=2000-01-01T00:00:00Z
			const histRes = await this.requestWithRetry({
				url: `https://api.isthereanydeal.com/games/history/v2?country=${country}&shops=${this.STEAM_SHOP_ID}&id=${encodeURIComponent(itadUuid)}&since=2000-01-01T00:00:00Z`,
				method: 'GET',
				headers: {
					'Accept': 'application/json',
					'ITAD-API-Key': cleanKey,
				},
			});

			if (histRes.status !== 200 || !histRes.json) return null;

			const data = histRes.json as RawITADHistoryEntry[] | { history?: RawITADHistoryEntry[] };
			const rawPoints: RawITADHistoryEntry[] = Array.isArray(data) ? data : (data?.history || []);

			const points: ITADHistoryPoint[] = [];
			const now = Date.now();
			const oneYearAgo = now - 365 * 24 * 60 * 60 * 1000;
			const threeMonthsAgo = now - 90 * 24 * 60 * 60 * 1000;

			let minAllTime = Infinity;
			let minAllTimePt: ITADHistoryLowSummary | null = null;

			let min1Year = Infinity;
			let min1YearPt: ITADHistoryLowSummary | null = null;

			let min3Month = Infinity;
			let min3MonthPt: ITADHistoryLowSummary | null = null;

			for (const pt of rawPoints) {
				const dealObj = pt.deal;
				const priceObj = dealObj?.price ?? pt.price;
				if (!priceObj || (priceObj.amountInt === undefined && priceObj.amount === undefined)) continue;

				let amountCents = typeof priceObj.amountInt === 'number'
					? Math.round(priceObj.amountInt)
					: Math.round(Number(priceObj.amount) * 100);
				if (!Number.isFinite(amountCents)) continue;

				const cut = Math.round(Number(dealObj?.cut ?? pt.cut ?? priceObj.cut ?? 0)) || 0;
				let currency = priceObj.currency || 'USD';

				// Normalize pre-MENA-USD legacy TRY points onto the current USD axis using cut %
				if (targetCurrency === 'USD' && currency !== 'USD' && basePriceCents && basePriceCents > 0) {
					currency = 'USD';
					amountCents = cut === 0 ? basePriceCents : snapSteamDiscountPrice(basePriceCents, cut);
				}

				const rawTs = pt.timestamp ?? dealObj?.timestamp ?? pt.time;
				let time = now;
				if (typeof rawTs === 'number' && Number.isFinite(rawTs) && rawTs > 0) {
					time = rawTs < 10_000_000_000 ? rawTs * 1000 : rawTs;
				} else if (typeof rawTs === 'string' && rawTs.trim()) {
					const numeric = Number(rawTs);
					if (Number.isFinite(numeric) && numeric > 0) {
						time = numeric < 10_000_000_000 ? numeric * 1000 : numeric;
					} else {
						const parsed = Date.parse(rawTs);
						if (Number.isFinite(parsed)) time = parsed;
					}
				}

				const d = new Date(time);
				const dateStr = !isNaN(d.getTime()) ? d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '';
				const formatted = formatPrice(amountCents, currency);

				points.push({
					timestamp: time,
					dateStr,
					price: amountCents,
					cut,
					formatted,
				});

				if (amountCents < minAllTime) {
					minAllTime = amountCents;
					minAllTimePt = { price: amountCents, cut, dateStr, formatted };
				}

				if (time >= oneYearAgo && amountCents < min1Year) {
					min1Year = amountCents;
					min1YearPt = { price: amountCents, cut, dateStr, formatted };
				}

				if (time >= threeMonthsAgo && amountCents < min3Month) {
					min3Month = amountCents;
					min3MonthPt = { price: amountCents, cut, dateStr, formatted };
				}
			}

			const result = {
				allTimeLow: minAllTimePt || undefined,
				oneYearLow: min1YearPt || undefined,
				threeMonthLow: min3MonthPt || undefined,
				historyPoints: points.sort((a, b) => a.timestamp - b.timestamp),
			};

			if (this.historyCache.size >= this.MAX_HISTORY_CACHE_SIZE) {
				const firstKey = this.historyCache.keys().next().value;
				if (firstKey) this.historyCache.delete(firstKey);
			}
			this.historyCache.set(cacheKey, { timestamp: Date.now(), data: result });
			return result;
		} catch (e) {
			console.warn('Lootar | Error fetching detailed Steam history for', steamId, e);
			return null;
		}
	}
}
