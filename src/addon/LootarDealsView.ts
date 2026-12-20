import type LootarPlugin from '../main';
import type { GamePriceRecord } from '../types';
import type {
	BeaconDrilldownFilter,
	BeaconPropertyDescriptor,
	BeaconRecordShape,
	BeaconSharedUI,
	BeaconSpaceShape,
} from './beaconApiTypes';
import {
	computePortfolioSummary,
	formatMoneySum,
	formatRecordPrice,
	getCostPerHourCents,
	isTargetPriceHit,
	isUnownedAtHistoricLow,
	pickBudgetDeals,
} from '../core/GameMetrics';
import { formatDiscountExpiry, formatPrice, REGION_CURRENCY_MAP } from '../utils/currencyUtils';
import { getSteamSaleCountdown } from '../utils/steamSaleCalendar';
import { renderSubscriptionBadges } from './SubscriptionIcons';
import { t } from '../i18n';

export interface LootarDealsHeaderActionsParams {
	container: HTMLElement;
	plugin: LootarPlugin;
	ui: BeaconSharedUI;
	onBindSyncBtn: (btn: HTMLButtonElement | null) => void;
}

/**
 * Renders a minimal icon-only Sync Prices button in Beacon's Top Bar right next to the Profile Avatar.
 * Hover tooltip displays both Sync action and upcoming Steam Sale countdown; icon spins while syncing.
 */
export function renderLootarDealsHeaderActions(opts: LootarDealsHeaderActionsParams): () => void {
	const { container, plugin, ui, onBindSyncBtn } = opts;
	const sale = getSteamSaleCountdown();
	const idleTip = `${t('sync_prices')} · ${sale.event.shortName} (${sale.formattedCountdown})`;
	const syncing = plugin.syncEngine.isRunning();
	const curTip = syncing ? t('sync_stop') : idleTip;

	const syncBtn = container.createEl('button', {
		type: 'button',
		cls: 'bc-btn bc-btn-ghost bc-btn-icon lr-sync-icon-btn',
		attr: { 'aria-label': curTip },
	});
	syncBtn.dataset.idleTitle = idleTip;
	syncBtn.dataset.syncing = String(syncing);
	syncBtn.dataset.signal = String(syncing);
	ui.createIcon(syncBtn, 'refresh-cw', 15, 'lr-sync-ico');
	syncBtn.onclick = () => {
		if (plugin.syncEngine.isRunning()) plugin.cancelSync();
		else void plugin.syncPrices(true);
	};
	onBindSyncBtn(syncBtn);

	return () => {
		onBindSyncBtn(null);
	};
}

export interface LootarDealsViewParams {
	container: HTMLElement;
	studioRoot: HTMLElement;
	plugin: LootarPlugin;
	space: BeaconSpaceShape;
	spaceRecords: BeaconRecordShape[];
	schema: BeaconPropertyDescriptor[];
	ui: BeaconSharedUI;
	priceMap: Map<string, GamePriceRecord>;
	drilldownFilter?: BeaconDrilldownFilter | null;
	onClearDrilldown?: () => void;
	onOpenInspector: (filePath: string, poolPaths?: string[]) => void;
}

/**
 * Renders `Lootar · Deals` directly on top of Beacon's shared Library engine (`api.ui.renderCollectionView`):
 * - Zero hardcoded scope tabs: starts clean with `All`, users build/save views via native `lootar.*` filters or Stats drilldown `Save as View`
 * - Exact Beacon Library inline drilldown pill & `Save as View` button
 * - Persistent 60fps draggable Budget Optimizer bar using Beacon's sharp editorial slider
 */
export function renderLootarDealsView(opts: LootarDealsViewParams): () => void {
	const {
		container,
		studioRoot,
		plugin,
		space,
		spaceRecords,
		schema,
		ui,
		priceMap,
		drilldownFilter,
		onClearDrilldown,
		onOpenInspector,
	} = opts;
	const { settings } = plugin;

	const steamSpaceRecords = spaceRecords.filter(r => priceMap.has(r.filePath));

	let budgetOpen = false;
	let budgetDollars = 30;
	let budgetOnlyPicks = false;
	let latestBudgetPickIds = new Set<number>();
	let budgetBarEl: HTMLElement | null = null;
	let budgetSummaryEl: HTMLElement | null = null;
	let budgetOnlyBtnEl: HTMLButtonElement | null = null;

	container.empty();
	const root = container.createDiv('lr-deals-view');

	// ── Unified Editorial Hero Band (Matches Curio Library / History / Activity!) ──
	let onSaleCount = 0;
	for (const rec of steamSpaceRecords) {
		const p = priceMap.get(rec.filePath);
		if (p && p.discountPercent > 0) onSaleCount++;
	}
	const heroBand = root.createDiv('bc-page-band lr-deals-hero-band');
	const heroL = heroBand.createDiv('bc-page-band-l');
	heroL.createSpan('bc-page-band-bar');
	const heroText = heroL.createDiv('bc-page-band-text');
	heroText.createEl('h1', { text: t('nav_deals'), cls: 'bc-page-band-title' });
	heroText.createDiv({
		text: `${steamSpaceRecords.length} ${t('ov_games_lbl')} · ${onSaleCount} ${t('ov_on_sale_short')}`,
		cls: 'bc-page-band-sub',
	});
	const heroR = heroBand.createDiv('bc-page-band-r');

	const collectionHost = root.createDiv('lr-deals-collection');
	if (!Array.isArray(settings.dealsSavedViews)) settings.dealsSavedViews = [];
	if (!settings.dealsGlobalFilters || !Array.isArray(settings.dealsGlobalFilters.rules)) {
		settings.dealsGlobalFilters = { logic: 'and', rules: [] };
	}

	const unit = settings.hltbTimeUnit || 'minutes';
	const region = REGION_CURRENCY_MAP[settings.currency || 'TR'] ?? REGION_CURRENCY_MAP['TR'];

	const recomputeBudget = (records: BeaconRecordShape[]) => {
		if (!budgetOpen) {
			latestBudgetPickIds = new Set();
			return { picks: [] as GamePriceRecord[], totalCents: 0 };
		}
		const mapped = records
			.map(r => priceMap.get(r.filePath))
			.filter((x): x is GamePriceRecord => Boolean(x));
		const res = pickBudgetDeals(mapped, budgetDollars * 100, settings.targetPrices, unit);
		latestBudgetPickIds = new Set(res.picks.map(p => p.steamId));
		return res;
	};

	const cleanupCollection = ui.renderCollectionView({
		container: collectionHost,
		studioRoot,
		space,
		records: steamSpaceRecords,
		schema,
		savedViews: settings.dealsSavedViews,
		globalFilters: settings.dealsGlobalFilters,
		activeViewId: settings.activeDealsViewId,
		onSelectViewId: (id) => { settings.activeDealsViewId = id; },
		onSave: () => plugin.saveSettings(),
		onOpenInspector: (fp, pool) => onOpenInspector(fp, pool),
		drilldownFilter,
		onClearDrilldown,
		emptyText: t('empty_filtered'),
		searchHost: heroR,

		filterVisible: (list) => {
			let out = list.filter(rec => priceMap.has(rec.filePath));

			const budgetRes = recomputeBudget(out);
			if (budgetSummaryEl) {
				budgetSummaryEl.setText(
					budgetRes.picks.length > 0
						? t('budget_picks', { count: budgetRes.picks.length, total: formatMoneySum(budgetRes.totalCents, region.symbol) })
						: t('budget_empty'),
				);
			}

			if (budgetOpen && budgetOnlyPicks) {
				const pickSet = new Set(budgetRes.picks.map(p => p.steamId));
				out = out.filter(r => {
					const pr = priceMap.get(r.filePath);
					return Boolean(pr && pickSet.has(pr.steamId));
				});
			}
			return out;
		},

		extraSorts: [
			{
				id: 'discount',
				label: t('sort_discount'),
				compare: (a, b) => {
					const pa = priceMap.get(a.filePath);
					const pb = priceMap.get(b.filePath);
					return (pb?.discountPercent ?? 0) - (pa?.discountPercent ?? 0)
						|| (pa?.finalPrice || 1e9) - (pb?.finalPrice || 1e9);
				},
			},
		],
		activeExtraSortId: 'discount',

		extraMetaText: (visible) => {
			const mapped = visible
				.map(r => priceMap.get(r.filePath))
				.filter((x): x is GamePriceRecord => Boolean(x));
			const s = computePortfolioSummary(mapped, settings);
			return s.saleCostCents > 0 ? ` · ${formatMoneySum(s.saleCostCents, s.currencySymbol)}` : '';
		},

		renderToolbarActions: (rightEl, triggerRefresh) => {
			const budgetBtn = rightEl.createEl('button', {
				type: 'button',
				cls: 'bc-btn bc-btn-ghost bc-tb-signal-btn',
			});
			ui.createIcon(budgetBtn, 'wallet', 14);
			budgetBtn.createSpan({ text: t('budget_btn') });
			budgetBtn.dataset.signal = String(budgetOpen);
			budgetBtn.onclick = () => {
				budgetOpen = !budgetOpen;
				budgetBtn.dataset.signal = String(budgetOpen);
				if (budgetBarEl) budgetBarEl.style.display = budgetOpen ? '' : 'none';
				triggerRefresh();
			};
		},

		// Mounted ONCE so dragging the slider NEVER destroys the DOM mid-drag!
		mountBelowToolbar: (hostEl, triggerRefresh) => {
			const bar = hostEl.createDiv('lr-budget-bar');
			bar.style.display = budgetOpen ? '' : 'none';
			budgetBarEl = bar;

			const bLeft = bar.createDiv('lr-budget-left');
			let sliderRaf: number | null = null;
			const sliderHost = bLeft.createDiv('lr-budget-slider-host');
			ui.createSlider({
				parent: sliderHost,
				label: t('budget_title'),
				min: 5,
				max: 150,
				step: 5,
				value: budgetDollars,
				formatValue: (v) => `${region.symbol}${v}`,
				onInput: (v) => {
					budgetDollars = v;
					if (sliderRaf !== null) return;
					sliderRaf = window.requestAnimationFrame(() => {
						sliderRaf = null;
						triggerRefresh();
					});
				},
				onChange: (v) => {
					if (sliderRaf !== null) {
						window.cancelAnimationFrame(sliderRaf);
						sliderRaf = null;
					}
					budgetDollars = v;
					triggerRefresh();
				},
			});

			const bRight = bar.createDiv('lr-budget-right');
			budgetSummaryEl = bRight.createSpan({ cls: 'lr-budget-summary bc-mono' });

			budgetOnlyBtnEl = bRight.createEl('button', {
				type: 'button',
				text: t('budget_only_picks'),
				cls: 'bc-btn bc-mono lr-budget-only-btn',
			});
			budgetOnlyBtnEl.dataset.active = String(budgetOnlyPicks);
			budgetOnlyBtnEl.onclick = () => {
				budgetOnlyPicks = !budgetOnlyPicks;
				budgetOnlyBtnEl!.dataset.active = String(budgetOnlyPicks);
				triggerRefresh();
			};
		},

		isCardHighlighted: (rec) => {
			if (!budgetOpen) return false;
			const pr = priceMap.get(rec.filePath);
			return Boolean(pr && latestBudgetPickIds.has(pr.steamId));
		},

		renderCardOverlay: (mediaEl, rec) => {
			const pr = priceMap.get(rec.filePath);
			if (!pr) return;

			if (pr.subscriptions && pr.subscriptions.length > 0) {
				const subsEl = mediaEl.createDiv('lr-cover-subs');
				renderSubscriptionBadges(subsEl, pr.subscriptions, { size: 'card' });
			}

			const isTarget = isTargetPriceHit(pr, settings.targetPrices);
			const isAtl = isUnownedAtHistoricLow(pr);
			if (!isTarget && !isAtl && pr.discountPercent <= 0) return;

			const stamps = mediaEl.createDiv('lr-cover-stamps');
			const prefix = isTarget ? t('target_badge') : isAtl ? t('atl_badge') : '';
			const label = prefix && pr.discountPercent > 0
				? `${prefix} -${pr.discountPercent}%`
				: prefix
				? prefix
				: `-${pr.discountPercent}%`;
			const stamp = stamps.createSpan({ text: label, cls: 'lr-stamp bc-mono' });
			if (isTarget || isAtl || pr.discountPercent >= 50) stamp.addClass('is-major');
		},

		renderCardFooter: (bodyEl, rec) => {
			const pr = priceMap.get(rec.filePath);
			if (!pr) return;

			const priceRow = bodyEl.createDiv('lr-card-price-row bc-mono');
			const nowEl = priceRow.createSpan({ text: formatRecordPrice(pr), cls: 'lr-price-now' });
			if (pr.discountPercent > 0) nowEl.addClass('is-sale');
			if (pr.discountPercent > 0 && pr.initialFormatted) {
				priceRow.createSpan({ text: pr.initialFormatted, cls: 'lr-price-old' });
			}

			const exp = pr.discountPercent > 0 && pr.discountExpiry ? formatDiscountExpiry(pr.discountExpiry) : null;
			const activeExp = exp && exp.urgency !== 'expired' ? exp : null;
			const cph = getCostPerHourCents(pr, unit);
			if (activeExp || cph) {
				const metaRow = bodyEl.createDiv('lr-card-meta-row bc-mono');
				const leftSlot = metaRow.createSpan('lr-exp-inline');
				if (activeExp) {
					if (activeExp.urgency === 'urgent') leftSlot.addClass('is-urgent');
					ui.createIcon(leftSlot, 'clock', 11);
					leftSlot.createSpan({ text: activeExp.compactLabel });
				}
				if (cph) {
					metaRow.createSpan({ text: `${formatPrice(cph.centsPerHour, pr.currency)}/h`, cls: 'lr-cph' });
				}
			}
		},

		extraTableColumns: [
			{
				id: 'price',
				label: t('col_price'),
				numeric: true,
				render: (td, rec) => {
					const pr = priceMap.get(rec.filePath);
					if (!pr) { td.setText('—'); return; }
					if (pr.discountPercent > 0 && pr.initialFormatted) {
						td.createSpan({ text: pr.initialFormatted, cls: 'lr-price-old' }).style.marginRight = '6px';
					}
					const cur = td.createSpan({ text: formatRecordPrice(pr) });
					if (pr.discountPercent > 0) cur.style.color = 'var(--bc-accent)';
				},
			},
			{
				id: 'cut',
				label: t('col_discount'),
				numeric: true,
				render: (td, rec) => {
					const pr = priceMap.get(rec.filePath);
					td.setText(pr && pr.discountPercent > 0 ? `-${pr.discountPercent}%` : '—');
					if (pr && pr.discountPercent >= 50) td.style.color = 'var(--bc-accent)';
				},
			},
			{
				id: 'atl',
				label: t('col_atl'),
				numeric: true,
				render: (td, rec) => {
					const pr = priceMap.get(rec.filePath);
					td.setText(pr?.historicalLowFormatted || '—');
				},
			},
			{
				id: 'value',
				label: t('col_value'),
				numeric: true,
				render: (td, rec) => {
					const pr = priceMap.get(rec.filePath);
					const cph = pr ? getCostPerHourCents(pr, unit) : null;
					td.setText(cph && pr ? `${formatPrice(cph.centsPerHour, pr.currency)}/h` : '—');
				},
			},
			{
				id: 'expires',
				label: t('col_expires'),
				render: (td, rec) => {
					const pr = priceMap.get(rec.filePath);
					const exp = pr && pr.discountPercent > 0 && pr.discountExpiry ? formatDiscountExpiry(pr.discountExpiry) : null;
					td.setText(exp && exp.urgency !== 'expired' ? exp.compactLabel : '—');
					if (exp?.urgency === 'urgent') td.style.color = 'var(--bc-danger)';
				},
			},
		],
	});

	return () => {
		cleanupCollection();
	};
}
