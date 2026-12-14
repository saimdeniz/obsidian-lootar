import type LootarPlugin from '../main';
import type { BeaconRecordShape, BeaconSpaceShape } from './beaconApiTypes';
import {
	extractSteamIdFromFields,
	getCostPerHourCents,
	isGameOwned,
	isNewPriceDrop,
	isTargetPriceHit,
	isUnownedAtHistoricLow,
} from '../core/GameMetrics';
import { formatLeavingDateISO, isSubscriptionLeaving, normalizeSubscriptions } from './SubscriptionIcons';
import { t } from '../i18n';

function resolveHltbUnit(space: BeaconSpaceShape, fallback: 'minutes' | 'hours'): 'minutes' | 'hours' {
	const fmt = space.propertyFormats?.['hltbMain'] ?? space.propertyFormats?.['hltbMainExtra'];
	if (fmt?.mode === 'duration_min') return 'minutes';
	return fallback;
}

/**
 * Registers 10 virtual read-only Lootar fields into Beacon's SpaceIndex (NEVER written to YAML).
 * Unlocks ALL native Beacon Widgets (Histogram, Distribution, Donut, Treemap, Progress, Ranking,
 * Cross-Tab, KPI Metric) and Library Filter/Sort/Group/Properties with 100% click-to-filter!
 */
export function createLootarRecordFieldsExtension(plugin: LootarPlugin) {
	return {
		id: 'lootar:fields',
		addonId: 'lootar',
		addonName: t('app_name'),
		fields: [
			{ key: 'lootar.price',        type: 'number' as const },
			{ key: 'lootar.discount',     type: 'number' as const },
			{ key: 'lootar.discountTier', type: 'text' as const },
			{ key: 'lootar.onSale',       type: 'boolean' as const },
			{ key: 'lootar.isAtl',        type: 'boolean' as const },
			{ key: 'lootar.costPerHour',  type: 'number' as const },
			{ key: 'lootar.savings',      type: 'number' as const },
			{ key: 'lootar.endingSoon',   type: 'boolean' as const },
			{ key: 'lootar.targetHit',    type: 'boolean' as const },
			{ key: 'lootar.priceDropped', type: 'boolean' as const },
			{ key: 'lootar.subs',           type: 'list' as const },
			{ key: 'lootar.inSub',          type: 'boolean' as const },
			{ key: 'lootar.subLeaving',     type: 'boolean' as const },
			{ key: 'lootar.subLeavingDate', type: 'date' as const },
		],
		resolve: (rec: BeaconRecordShape, space: BeaconSpaceShape): Record<string, unknown> | null => {
			const steamId = extractSteamIdFromFields(rec.fields);
			if (steamId === null) return null;
			const cached = plugin.priceCache.get(steamId);
			if (!cached) return null;

			const merged = { ...cached, customMetadata: rec.fields };
			const owned = isGameOwned(rec.fields);
			const now = Date.now();
			const endingCutoff = now + 48 * 60 * 60 * 1000;
			const unit = resolveHltbUnit(space, plugin.settings.hltbTimeUnit || 'minutes');
			const cph = getCostPerHourCents(merged, unit);

			const cut = cached.discountPercent || 0;
			const tier = cut >= 70
				? '70%+'
				: cut >= 50
				? '50–69%'
				: cut > 0
				? '1–49%'
				: t('an_tier_full');

			const savingsCents = cached.initialPrice > cached.finalPrice
				? cached.initialPrice - cached.finalPrice
				: 0;

			const subs = cached.subscriptions?.length ? normalizeSubscriptions(cached.subscriptions) : [];
			const subNames = subs.map(s => s.name);
			const leavingSubs = subs.filter(s => isSubscriptionLeaving(s, now));
			const leavingDates = leavingSubs
				.map(s => formatLeavingDateISO(s.leaving))
				.filter((d): d is string => Boolean(d))
				.sort();

			return {
				'lootar.price': cached.finalPrice > 0 ? Math.round(cached.finalPrice) / 100 : undefined,
				'lootar.discount': cut,
				'lootar.discountTier': cached.isFree || cached.isUnreleased ? undefined : tier,
				'lootar.onSale': cut > 0,
				'lootar.isAtl': isUnownedAtHistoricLow(merged),
				'lootar.costPerHour': cph ? Math.round(cph.centsPerHour) / 100 : undefined,
				'lootar.savings': savingsCents > 0 ? Math.round(savingsCents) / 100 : 0,
				'lootar.endingSoon': Boolean(!owned && cut > 0 && cached.discountExpiry && cached.discountExpiry > now && cached.discountExpiry <= endingCutoff),
				'lootar.targetHit': isTargetPriceHit(merged, plugin.settings.targetPrices),
				'lootar.priceDropped': isNewPriceDrop(merged, plugin.settings.previousPrices),
				'lootar.subs': subNames.length > 0 ? subNames : undefined,
				'lootar.inSub': subNames.length > 0,
				'lootar.subLeaving': leavingDates.length > 0,
				'lootar.subLeavingDate': leavingDates[0] ?? undefined,
			};
		},
	};
}
