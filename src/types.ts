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

export type LootarCornerPosition = 'top_left' | 'top_right' | 'bottom_left' | 'bottom_right';
export type LootarCornerDirection = 'column' | 'row';
export type LootarBadgeSize = 'auto' | 'xs' | 'sm' | 'md' | 'lg';
export type LootarOverlayBadgeId = 'discount' | 'subscription' | 'atl' | 'targetHit';

export interface LootarVisualStyle {
	icon?: string;
	image?: string;
	color?: string;
	hidden?: boolean;
}

export interface LootarCardBadgeSlot {
	id: LootarOverlayBadgeId;
	position: LootarCornerPosition;
}

export interface LootarCardBadgesConfig {
	/** `-65%` discount stamp (kept in sync with `slots` for backward compatibility). */
	discount: boolean;
	/** Game Pass / Prime / EA Play icon badge (kept in sync with `slots`). */
	subscription: boolean;
	/** Historic All-Time Low (`ATL`) badge (kept in sync with `slots`). */
	atl?: boolean;
	/** Target Price Hit (`TARGET`) badge (kept in sync with `slots`). */
	targetHit?: boolean;
	/** Current + strikethrough original price row in card footer. */
	price: boolean;
	/** Compact sale countdown (`9d`) in card footer. */
	saleTimer: boolean;
	/** HLTB `$0.46/h` value metric in card footer. */
	valuePerHour: boolean;
	/** Also render the Space's native Curio Cover Studio badges onto Lootar cards. */
	showCurioCoverBadges: boolean;
	/** Cover badge size scale matching Curio Cover & Shelf (`auto | xs | sm | md | lg`). */
	badgeSize?: LootarBadgeSize;
	/** Ordered list of active Lootar cover overlay badges and their assigned corners. */
	slots?: LootarCardBadgeSlot[];
	/** Per-corner stacking direction (`column` Stack vs `row` Row). */
	cornerLayouts?: Partial<Record<LootarCornerPosition, LootarCornerDirection>>;
	/** Optional custom logos, icons, and accent colors keyed by service/badge ID (`gp`, `prime`, `ea`, `ubi`, `ps`, `humble`, `discount`, `atl`, `targetHit`). */
	badgeVisuals?: Record<string, LootarVisualStyle>;
}

export const DEFAULT_CARD_BADGE_SLOTS: LootarCardBadgeSlot[] = [
	{ id: 'subscription', position: 'top_left' },
	{ id: 'discount', position: 'top_right' },
	{ id: 'atl', position: 'bottom_left' },
	{ id: 'targetHit', position: 'bottom_right' },
];

export const DEFAULT_CARD_BADGES: LootarCardBadgesConfig = {
	discount: true,
	subscription: true,
	atl: true,
	targetHit: true,
	price: true,
	saleTimer: true,
	valuePerHour: true,
	showCurioCoverBadges: false,
	badgeSize: 'auto',
	cornerLayouts: {
		top_left: 'column',
		top_right: 'column',
		bottom_left: 'row',
		bottom_right: 'row',
	},
};

/**
 * 100% backward-compatible with v1/v2 `data.json` & `price-cache.json`.
 * Pure Curio Addon settings: zero duplicated theme/UI chrome settings.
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

	// Lootar v3 addon state (persisted Curio SavedBaseViews for Deals + target/drop alerts)
	dealsSavedViews?: unknown[];
	dealsGlobalFilters?: { logic: 'and' | 'or'; rules: unknown[]; groups?: unknown[] };
	activeDealsViewId?: string;
	dealsSortId?: string;
	targetPrices?: Record<number, number>;
	previousPrices?: Record<number, number>;
	/** Optional user-chosen Curio Stats Dashboard Tab ID linked directly inside Lootar's Addon Shell. */
	linkedStatsTabId?: string;
	/** Card overlay & footer visibility toggles (100% backward-compatible with older data.json). */
	cardBadges: LootarCardBadgesConfig;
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
	cardBadges: { ...DEFAULT_CARD_BADGES },
};
