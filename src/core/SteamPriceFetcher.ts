import { requestUrl } from 'obsidian';
import type { SteamPriceOverview } from '../types';
import { REGION_CURRENCY_MAP } from '../utils/currencyUtils';

export interface SteamAppResponse {
	success: boolean;
	data?: {
		price_overview?: SteamPriceOverview;
		is_free?: boolean;
		release_date?: {
			coming_soon: boolean;
			date: string;
		};
		name?: string;
		header_image?: string;
	};
}

export class SteamPriceFetcher {
	private readonly concurrency: number = 5;
	private readonly throttleMs: number = 50;

	async fetchBatchPrices(
		steamIds: number[],
		regionCode: string = 'TR',
		onProgress?: (processed: number, total: number) => void,
		isCancelled?: () => boolean,
	): Promise<Map<number, SteamAppResponse['data']>> {
		const results = new Map<number, SteamAppResponse['data']>();
		if (steamIds.length === 0) return results;

		const regionInfo = REGION_CURRENCY_MAP[regionCode] || REGION_CURRENCY_MAP['TR'];
		const steamCc = regionInfo.steamCc;

		const queue: number[] = [...steamIds];
		const retryCounts = new Map<number, number>();
		const totalOriginal = steamIds.length;
		let completed = 0;

		const worker = async () => {
			while (queue.length > 0) {
				if (isCancelled && isCancelled()) break;
				const steamId = queue.shift();
				if (steamId === undefined) break;

				const url = `https://store.steampowered.com/api/appdetails?appids=${steamId}&cc=${steamCc}&filters=price_overview,is_free,release_date`;
				let shouldRetry = false;

				try {
					const response = await requestUrl({
						url,
						method: 'GET',
						headers: {
							'Accept-Language': 'en-US,en;q=0.9',
						},
					});

					if (response.status === 200 && response.json) {
						const data = response.json as Record<string, SteamAppResponse>;
						const appData = data[steamId.toString()];
						if (appData && appData.success && appData.data) {
							results.set(steamId, appData.data);
						}
					} else if (response.status === 429) {
						shouldRetry = true;
					}
				} catch (e: unknown) {
					const err = e as { status?: number; message?: string };
					if (err?.status === 429) {
						shouldRetry = true;
					} else {
						console.warn(`SteamRadar | Failed to fetch price for App ID ${steamId}:`, err?.message || e);
					}
				}

				if (shouldRetry) {
					const currentRetries = retryCounts.get(steamId) || 0;
					if (currentRetries < 3) {
						retryCounts.set(steamId, currentRetries + 1);
						await new Promise(r => setTimeout(r, 1000 * Math.pow(2, currentRetries)));
						queue.push(steamId);
					} else {
						completed++;
						console.warn(`SteamRadar | Steam API 429 limit reached for App ID ${steamId} after 3 retries.`);
					}
				} else {
					completed++;
				}

				if (onProgress && (completed % 5 === 0 || completed === totalOriginal)) {
					onProgress(Math.min(completed, totalOriginal), totalOriginal);
				}

				if (this.throttleMs > 0) {
					await new Promise(r => setTimeout(r, this.throttleMs));
				}
			}
		};

		const workers = Array.from(
			{ length: Math.min(this.concurrency, totalOriginal) },
			() => worker(),
		);

		await Promise.all(workers);
		return results;
	}
}
