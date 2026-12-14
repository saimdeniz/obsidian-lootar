import type LootarPlugin from '../main';
import type { GamePriceRecord } from '../types';
import type { BeaconDrilldownFilter, BeaconRecordShape, BeaconSpaceShape } from './beaconApiTypes';
import {
	computePortfolioSummary,
	formatMoneySum,
	isNewPriceDrop,
	isTargetPriceHit,
} from '../core/GameMetrics';
import { getSteamSaleCountdown } from '../utils/steamSaleCalendar';
import { isSubscriptionLeaving } from './SubscriptionIcons';
import { t } from '../i18n';

const LOOTAR_DEALS_VIEW_ID = 'lootar:deals';

type MetricClickCtx = {
	openAddonView: (id: string, params?: Record<string, string>, drill?: BeaconDrilldownFilter | null) => void;
};

export function createLootarIndexMetrics(
	plugin: LootarPlugin,
	getRecordsForSpace: (space: BeaconSpaceShape, records: BeaconRecordShape[]) => GamePriceRecord[],
) {
	const addonId = 'lootar';
	const addonName = t('app_name');

	return [
		{
			id: 'addon:lootar:sale-countdown',
			addonId,
			addonName,
			label: t('ix_sale_countdown'),
			description: t('ix_sale_countdown_desc'),
			icon: 'clock',
			compute: () => {
				const sale = getSteamSaleCountdown();
				const compactTime = sale.daysRemaining > 0
					? `${sale.daysRemaining}d ${sale.hoursRemaining}h`
					: `${sale.hoursRemaining}h ${sale.minutesRemaining}m`;
				return {
					display: compactTime,
					sub: sale.isActiveNow
						? `${t('ix_sale_live')} · ${sale.event.shortName}`
						: sale.event.shortName,
					accent: sale.isActiveNow || sale.daysRemaining <= 7,
				};
			},
			onClick: (ctx: MetricClickCtx) => {
				ctx.openAddonView(LOOTAR_DEALS_VIEW_ID, undefined, {
					rules: [{ id: 'lr-sale', property: 'lootar.onSale', operator: 'is', value: 'true' }],
					label: t('scope_on_sale'),
				});
			},
		},
		{
			id: 'addon:lootar:on-sale',
			addonId,
			addonName,
			label: t('ix_on_sale'),
			description: t('w_on_sale_desc'),
			icon: 'tag',
			compute: (ctx: { space: BeaconSpaceShape; records: BeaconRecordShape[] }) => {
				const recs = getRecordsForSpace(ctx.space, ctx.records);
				const sum = computePortfolioSummary(recs, plugin.settings);
				return {
					display: String(sum.onSaleCount),
					sub: sum.maxDiscount > 0 ? t('ix_max_cut', { pct: sum.maxDiscount }) : `${sum.wishlistCount} wishlist`,
					accent: sum.onSaleCount > 0,
				};
			},
			onClick: (ctx: MetricClickCtx) => {
				ctx.openAddonView(LOOTAR_DEALS_VIEW_ID, undefined, {
					rules: [{ id: 'lr-on-sale', property: 'lootar.onSale', operator: 'is', value: 'true' }],
					label: t('scope_on_sale'),
				});
			},
		},
		{
			id: 'addon:lootar:sale-basket',
			addonId,
			addonName,
			label: t('ix_sale_cost'),
			description: t('w_basket_desc'),
			icon: 'shopping-bag',
			compute: (ctx: { space: BeaconSpaceShape; records: BeaconRecordShape[] }) => {
				const recs = getRecordsForSpace(ctx.space, ctx.records);
				const sum = computePortfolioSummary(recs, plugin.settings);
				return {
					display: formatMoneySum(sum.saleCostCents, sum.currencySymbol),
					sub: t('ix_wishlist', { count: sum.wishlistCount }),
				};
			},
			onClick: (ctx: MetricClickCtx) => {
				ctx.openAddonView(LOOTAR_DEALS_VIEW_ID);
			},
		},
		{
			id: 'addon:lootar:savings',
			addonId,
			addonName,
			label: t('ix_savings'),
			description: t('w_savings_desc'),
			icon: 'percent',
			compute: (ctx: { space: BeaconSpaceShape; records: BeaconRecordShape[] }) => {
				const recs = getRecordsForSpace(ctx.space, ctx.records);
				const sum = computePortfolioSummary(recs, plugin.settings);
				return {
					display: sum.savingsCents > 0 ? `-${formatMoneySum(sum.savingsCents, sum.currencySymbol)}` : formatMoneySum(0, sum.currencySymbol),
					sub: sum.originalCents > 0 ? `${Math.round((sum.savingsCents / sum.originalCents) * 100)}% off retail` : addonName,
					accent: sum.savingsCents > 0,
				};
			},
			onClick: (ctx: MetricClickCtx) => {
				ctx.openAddonView(LOOTAR_DEALS_VIEW_ID, undefined, {
					rules: [{ id: 'lr-major', property: 'lootar.discount', operator: 'gte', value: '50' }],
					label: t('scope_major'),
				});
			},
		},
		{
			id: 'addon:lootar:atl-count',
			addonId,
			addonName,
			label: t('w_atl_deals'),
			description: t('w_atl_deals_desc'),
			icon: 'flame',
			compute: (ctx: { space: BeaconSpaceShape; records: BeaconRecordShape[] }) => {
				const recs = getRecordsForSpace(ctx.space, ctx.records);
				const sum = computePortfolioSummary(recs, plugin.settings);
				return {
					display: String(sum.atlCount),
					sub: `${t('atl_badge')} · ${addonName}`,
					accent: sum.atlCount > 0,
				};
			},
			onClick: (ctx: MetricClickCtx) => {
				ctx.openAddonView(LOOTAR_DEALS_VIEW_ID, undefined, {
					rules: [{ id: 'lr-atl', property: 'lootar.isAtl', operator: 'is', value: 'true' }],
					label: t('w_atl_deals'),
				});
			},
		},
		{
			id: 'addon:lootar:target-hits',
			addonId,
			addonName,
			label: t('scope_target'),
			description: t('w_target_desc'),
			icon: 'bell',
			compute: (ctx: { space: BeaconSpaceShape; records: BeaconRecordShape[] }) => {
				const recs = getRecordsForSpace(ctx.space, ctx.records);
				const hits = recs.filter(r => isTargetPriceHit(r, plugin.settings.targetPrices)).length;
				const configured = Object.keys(plugin.settings.targetPrices ?? {}).length;
				return {
					display: String(hits),
					sub: `${configured} alerts`,
					accent: hits > 0,
				};
			},
			onClick: (ctx: MetricClickCtx) => {
				ctx.openAddonView(LOOTAR_DEALS_VIEW_ID, undefined, {
					rules: [{ id: 'lr-target', property: 'lootar.targetHit', operator: 'is', value: 'true' }],
					label: t('scope_target'),
				});
			},
		},
		{
			id: 'addon:lootar:new-drops',
			addonId,
			addonName,
			label: t('w_drops_label'),
			description: t('w_drops_desc'),
			icon: 'trending-down',
			compute: (ctx: { space: BeaconSpaceShape; records: BeaconRecordShape[] }) => {
				const recs = getRecordsForSpace(ctx.space, ctx.records);
				const drops = recs.filter(r => isNewPriceDrop(r, plugin.settings.previousPrices)).length;
				return {
					display: String(drops),
					sub: t('w_price_drops', { count: drops }),
					accent: drops > 0,
				};
			},
			onClick: (ctx: MetricClickCtx) => {
				ctx.openAddonView(LOOTAR_DEALS_VIEW_ID, undefined, {
					rules: [{ id: 'lr-drop', property: 'lootar.priceDropped', operator: 'is', value: 'true' }],
					label: t('w_drops_label'),
				});
			},
		},
		{
			id: 'addon:lootar:subscriptions',
			addonId,
			addonName,
			label: t('ix_in_subs'),
			description: t('ix_in_subs_desc'),
			icon: 'layers',
			compute: (ctx: { space: BeaconSpaceShape; records: BeaconRecordShape[] }) => {
				const recs = getRecordsForSpace(ctx.space, ctx.records);
				const now = Date.now();
				let inSubCount = 0;
				let leavingCount = 0;
				for (const r of recs) {
					if (!r.subscriptions || r.subscriptions.length === 0) continue;
					inSubCount++;
					if (r.subscriptions.some(s => isSubscriptionLeaving(s, now))) leavingCount++;
				}
				return {
					display: String(inSubCount),
					sub: leavingCount > 0 ? t('ix_subs_leaving', { count: leavingCount }) : 'ITAD',
					accent: inSubCount > 0,
				};
			},
			onClick: (ctx: MetricClickCtx) => {
				ctx.openAddonView(LOOTAR_DEALS_VIEW_ID, undefined, {
					rules: [{ id: 'lr-in-sub', property: 'lootar.inSub', operator: 'is', value: 'true' }],
					label: t('ix_in_subs'),
				});
			},
		},
	];
}
