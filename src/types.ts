export type LocaleCode = 'en' | 'tr';
export type DealScope = 'all' | 'on_sale' | 'major_deals' | 'historic_low' | 'target_hit';

export interface GameSubscriptionEntry {
	id: number;
	name: string;
	leaving?: string | null;
}

export interface SteamPriceOverview {
	currency: string;
	initial: number;
	final: number;
	discount_percent: number;
	initial_formatted: string;
	final_formatted: string;
}

export interface GamePriceRecord {
	steamId: number;
	title: string;
	filePath: string;
	image?: string;
	steamUrl?: string;
	currency: string;
	initialPrice: number;
	finalPrice: number;
	discountPercent: number;
	initialFormatted: string;
	finalFormatted: string;
	isFree: boolean;
	isUnreleased: boolean;
	lastUpdated: number;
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
	customMetadata: Record<string, unknown>;
}

export interface TabFilterRule {
	id: string;
	field: string;
	operator: 'is' | 'is_not' | 'contains' | 'does_not_contain' | 'is_empty' | 'is_not_empty' | '=' | '!=' | '>' | '<' | '>=' | '<=';
	value: string;
}

/**
 * 100% backward-compatible with v1/v2 `data.json` & `price-cache.json`.
 * Pure Beacon Addon settings: zero duplicated theme/UI chrome settings.
 */
export interface SteamRadarPluginSettings {
	currency: string;
	autoRefreshIntervalHours: number;
	itadApiKeySecretId?: string;
	itadApiKey?: string;
	priceSource?: 'steam' | 'itad';
	syncFilterRules: TabFilterRule[];
	folderPath: string;
	lastScanTime: number;
	activeFilter: DealScope;
	hltbTimeUnit?: 'minutes' | 'hours';
	timeDisplayFormat?: 'decimal' | 'human';
	locale: LocaleCode;
	drilldownConfig?: { imageField?: string };

	// Lootar v3 addon state (persisted Beacon SavedBaseViews for Deals + target/drop alerts)
	dealsSavedViews?: unknown[];
	dealsGlobalFilters?: { logic: 'and' | 'or'; rules: unknown[]; groups?: unknown[] };
	activeDealsViewId?: string;
	dealsSortId?: string;
	targetPrices?: Record<number, number>;
	previousPrices?: Record<number, number>;
	/** Optional user-chosen Curio Stats Dashboard Tab ID linked directly inside Lootar's Addon Shell. */
	linkedStatsTabId?: string;
}

export const DEFAULT_SETTINGS: SteamRadarPluginSettings = {
	currency: 'TR',
	autoRefreshIntervalHours: 6,
	syncFilterRules: [],
	folderPath: '',
	lastScanTime: 0,
	activeFilter: 'all',
	hltbTimeUnit: 'minutes',
	timeDisplayFormat: 'decimal',
	locale: 'en',
	dealsSavedViews: [],
	dealsGlobalFilters: { logic: 'and', rules: [] },
	activeDealsViewId: '',
	dealsSortId: 'discount',
	targetPrices: {},
	previousPrices: {},
};
