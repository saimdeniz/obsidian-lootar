import { requestUrl } from 'obsidian';
import { getLocale, t } from '../i18n';

export interface RegionCurrencyInfo {
	label: string;
	symbol: string;
	currency: string;
	steamCc: string;
	itadCountry: string;
	convertFromTry?: boolean;
}

export const REGION_CURRENCY_MAP: Record<string, RegionCurrencyInfo> = {
	'TR': { label: 'TR (MENA-USD $)', symbol: '$', currency: 'USD', steamCc: 'tr', itadCountry: 'TR', convertFromTry: true },
	'TR_TRY': { label: 'TR (₺ TRY)', symbol: '₺', currency: 'TRY', steamCc: 'tr', itadCountry: 'TR', convertFromTry: false },
	'US': { label: 'US ($ USD)', symbol: '$', currency: 'USD', steamCc: 'us', itadCountry: 'US', convertFromTry: false },
	'EU': { label: 'EU (€ EUR)', symbol: '€', currency: 'EUR', steamCc: 'de', itadCountry: 'DE', convertFromTry: false },
	'GB': { label: 'GB (£ GBP)', symbol: '£', currency: 'GBP', steamCc: 'uk', itadCountry: 'GB', convertFromTry: false },
	'CA': { label: 'CA (CA$ CAD)', symbol: 'CA$', currency: 'CAD', steamCc: 'ca', itadCountry: 'CA', convertFromTry: false },
	'AU': { label: 'AU (A$ AUD)', symbol: 'A$', currency: 'AUD', steamCc: 'au', itadCountry: 'AU', convertFromTry: false },
	'LATAM_USD': { label: 'LATAM (LATAM-USD $)', symbol: '$', currency: 'USD', steamCc: 'ar', itadCountry: 'AR', convertFromTry: false },
	'CIS_USD': { label: 'CIS (CIS-USD $)', symbol: '$', currency: 'USD', steamCc: 'kz', itadCountry: 'KZ', convertFromTry: false },
	'IN': { label: 'India (₹ INR)', symbol: '₹', currency: 'INR', steamCc: 'in', itadCountry: 'IN', convertFromTry: false },
	'BR': { label: 'Brazil (R$ BRL)', symbol: 'R$', currency: 'BRL', steamCc: 'br', itadCountry: 'BR', convertFromTry: false },
};

let cachedUsdTryRate: { timestamp: number; rate: number } | null = null;
const FX_STORAGE_KEY = 'steam_radar_fx_rate_usd_try';
let pendingFxPromise: Promise<number> | null = null;

/**
 * Fetches live USD/TRY exchange rate with 6-hour memory cache and persistent localStorage fallback
 */
export async function fetchUsdTryExchangeRate(): Promise<number> {
	if (cachedUsdTryRate && Date.now() - cachedUsdTryRate.timestamp < 6 * 60 * 60 * 1000) {
		return cachedUsdTryRate.rate;
	}
	if (pendingFxPromise) return pendingFxPromise;

	pendingFxPromise = (async () => {
		try {
			const res = await requestUrl({
				url: 'https://open.er-api.com/v6/latest/USD',
				method: 'GET',
			});
			if (res.status === 200 && res.json && res.json.rates && res.json.rates.TRY) {
				const rate = Number(res.json.rates.TRY);
				if (Number.isFinite(rate) && rate > 10) {
					cachedUsdTryRate = { timestamp: Date.now(), rate };
					try {
						localStorage.setItem(FX_STORAGE_KEY, JSON.stringify(cachedUsdTryRate));
					} catch { /* ignore */ }
					return rate;
				}
			}
		} catch (e) {
			console.warn('SteamRadar | Primary FX rate fetch failed, trying backup:', e);
		}

		try {
			const res2 = await requestUrl({
				url: 'https://api.exchangerate-api.com/v4/latest/USD',
				method: 'GET',
			});
			if (res2.status === 200 && res2.json && res2.json.rates && res2.json.rates.TRY) {
				const rate = Number(res2.json.rates.TRY);
				if (Number.isFinite(rate) && rate > 10) {
					cachedUsdTryRate = { timestamp: Date.now(), rate };
					try {
						localStorage.setItem(FX_STORAGE_KEY, JSON.stringify(cachedUsdTryRate));
					} catch { /* ignore */ }
					return rate;
				}
			}
		} catch {
			// Fallback
		}

		// Persistent localStorage fallback (uses user's last known real exchange rate)
		try {
			const stored = localStorage.getItem(FX_STORAGE_KEY);
			if (stored) {
				const parsed = JSON.parse(stored);
				if (parsed && typeof parsed.rate === 'number' && parsed.rate > 10) {
					cachedUsdTryRate = parsed;
					return parsed.rate;
				}
			}
		} catch { /* ignore */ }

		return cachedUsdTryRate ? cachedUsdTryRate.rate : 38.35;
	})();

	try {
		return await pendingFxPromise;
	} finally {
		pendingFxPromise = null;
	}
}

// Standard Steam USD base price tiers (covering micro DLCs from $0.19 to AAA $199.99)
const STEAM_BASE_TIERS = [
	0.19, 0.29, 0.39, 0.49, 0.59, 0.69, 0.79, 0.89, 0.99,
	1.49, 1.99, 2.49, 2.99, 3.49, 3.99, 4.49, 4.99, 5.49, 5.99,
	6.49, 6.99, 7.49, 7.99, 8.49, 8.99, 9.49, 9.99, 10.49, 10.99, 11.49, 11.99,
	12.49, 12.99, 13.49, 13.99, 14.49, 14.99, 15.49, 15.99, 16.49, 16.99, 17.49, 17.99,
	18.49, 18.99, 19.49, 19.99, 20.99, 21.99, 22.99, 23.99, 24.99, 25.99, 26.99, 27.99,
	28.99, 29.99, 31.99, 32.99, 34.99, 36.99, 39.99, 41.99, 44.99, 49.99, 54.99, 59.99,
	64.99, 69.99, 74.99, 79.99, 84.99, 89.99, 99.99, 119.99, 129.99, 149.99, 199.99,
];

/**
 * Snaps raw converted USD price to Steam's official psychological pricing standards (.99 / .49 and micro-tiers)
 * e.g. 0.20 -> 0.19, 0.30 -> 0.29, 2.00 -> 1.99, 2.50 -> 2.49, 3.00 -> 2.99, 4.00 -> 3.99, etc.
 */
export function snapSteamBasePrice(rawUsdDollars: number): number {
	if (!Number.isFinite(rawUsdDollars) || rawUsdDollars <= 0) return 0;
	if (rawUsdDollars < 0.15) return 19; // Minimum micro tier $0.19

	// Direct check against full Steam matrix
	let closest = STEAM_BASE_TIERS[0];
	let minDiff = Math.abs(rawUsdDollars - closest);

	for (const tier of STEAM_BASE_TIERS) {
		const diff = Math.abs(rawUsdDollars - tier);
		if (diff < minDiff) {
			minDiff = diff;
			closest = tier;
		}
	}

	// For micro-tiers (< $1.00), snap if within 8 cents
	if (rawUsdDollars < 1.00 && minDiff <= 0.08) {
		return Math.round(closest * 100);
	}

	// If raw price is within reasonable distance of a standard Steam tier, snap to it
	if (minDiff <= 0.60 || minDiff / rawUsdDollars <= 0.15) {
		return Math.round(closest * 100);
	}

	// Universal fallback: check if near integer (.99) or near half (.49)
	const frac = rawUsdDollars - Math.floor(rawUsdDollars);
	if (frac >= 0.30 && frac <= 0.70) {
		const candidate = Math.floor(rawUsdDollars) + 0.49;
		return Math.round(candidate * 100);
	}

	const rounded = Math.round(rawUsdDollars);
	const candidate = Math.max(0.19, rounded - 0.01);
	return Math.round(candidate * 100);
}

/**
 * Snaps raw discounted prices so that rounding 50%/70%/80% cuts doesn't round up to flat integers
 * e.g. $11.99 with 50% discount -> $5.99 (not $6.00)
 * e.g. $19.99 with 70% discount -> $5.99 (not $6.00)
 * e.g. $9.99 with 75% discount -> $2.49 (not $2.50)
 */
export function snapSteamDiscountPrice(basePriceCents: number, discountCutPercent: number): number {
	if (!Number.isFinite(basePriceCents) || !Number.isFinite(discountCutPercent)) return 0;
	if (discountCutPercent <= 0 || basePriceCents <= 0) return basePriceCents;
	if (discountCutPercent >= 100) return 0;

	const rawDiscountedCents = basePriceCents * (1 - discountCutPercent / 100);
	const rawDiscountedDollars = rawDiscountedCents / 100;

	// If raw discounted price is within 2 cents of an integer (e.g. 5.995, 6.00, 6.01), snap to .99
	const roundedInt = Math.round(rawDiscountedDollars);
	if (Math.abs(rawDiscountedDollars - roundedInt) <= 0.02 && roundedInt > 0) {
		return Math.round((roundedInt - 0.01) * 100);
	}

	// If raw discounted price is within 2 cents of a half-dollar (e.g. 2.495, 2.50, 2.51), snap to .49
	const halfVal = Math.floor(rawDiscountedDollars) + 0.50;
	if (Math.abs(rawDiscountedDollars - halfVal) <= 0.02 && halfVal > 0) {
		return Math.round((halfVal - 0.01) * 100);
	}

	return Math.round(rawDiscountedCents);
}

export function formatPrice(amountInMinor: number, currencyCode?: string, zeroAsFree: boolean = false): string {
	if (amountInMinor === 0 && zeroAsFree) return 'Free';
	const amount = amountInMinor / 100;
	const code = (currencyCode === 'TL' || currencyCode === 'TRY') ? 'TRY' : (currencyCode || 'USD');

	if (code === 'TRY') {
		return `₺${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
	}

	try {
		return new Intl.NumberFormat('en-US', {
			style: 'currency',
			currency: code,
			minimumFractionDigits: 2,
		}).format(amount);
	} catch {
		const symbol = Object.values(REGION_CURRENCY_MAP).find(r => r.currency === code)?.symbol || code;
		return `${symbol} ${amount.toFixed(2)}`;
	}
}

export interface DiscountExpiryInfo {
	label: string; // e.g. "12d left" or "Ends in 4h!"
	compactLabel: string; // e.g. "12d" or "4h!"
	urgency: 'normal' | 'warning' | 'urgent' | 'expired';
	diffMs: number;
	fullDateStr: string; // Localized date string e.g. "Sep 15, 2026, 8:00 PM"
	isExpiringSoon: boolean; // < 48h
	isUrgent: boolean; // < 24h
}

/**
 * Formats deal expiration timestamp into real-time local countdown metrics.
 * Operates 100% locally using Date.now() with zero network overhead.
 */
export function formatDiscountExpiry(expiryMs?: number | null): DiscountExpiryInfo | null {
	if (!expiryMs || typeof expiryMs !== 'number' || isNaN(expiryMs)) return null;

	const localeTag = getLocale() === 'tr' ? 'tr-TR' : 'en-US';
	const now = Date.now();
	const diffMs = expiryMs - now;
	if (diffMs <= 0) {
		return {
			label: t('exp_expired'),
			compactLabel: t('exp_ended'),
			urgency: 'expired',
			diffMs,
			fullDateStr: new Date(expiryMs).toLocaleString(localeTag, {
				month: 'short', day: 'numeric', year: 'numeric',
				hour: 'numeric', minute: '2-digit',
			}),
			isExpiringSoon: false,
			isUrgent: false,
		};
	}

	const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
	const days = Math.floor(totalHours / 24);
	const remainingHours = totalHours % 24;

	let label = '';
	let compactLabel = '';
	let urgency: 'normal' | 'warning' | 'urgent' = 'normal';

	if (totalHours < 24) {
		urgency = 'urgent';
		label = totalHours <= 1 ? t('exp_ends_under_1h') : t('exp_ends_hours', { h: totalHours });
		compactLabel = t('exp_compact_hours', { h: Math.max(1, totalHours) });
	} else if (days < 2) {
		urgency = 'warning';
		label = t('exp_days_hours_left', { d: days, h: remainingHours });
		compactLabel = t('exp_compact_days_hours', { d: days, h: remainingHours });
	} else if (days < 3) {
		urgency = 'warning';
		label = t('exp_days_left', { d: days });
		compactLabel = t('exp_compact_days', { d: days });
	} else {
		urgency = 'normal';
		label = t('exp_days_left', { d: days });
		compactLabel = t('exp_compact_days', { d: days });
	}

	const dateObj = new Date(expiryMs);
	const fullDateStr = dateObj.toLocaleString(localeTag, {
		month: 'short',
		day: 'numeric',
		year: 'numeric',
		hour: 'numeric',
		minute: '2-digit',
	});

	return {
		label,
		compactLabel,
		urgency,
		diffMs,
		fullDateStr,
		isExpiringSoon: totalHours < 48,
		isUrgent: totalHours < 24,
	};
}
