import type LootarPlugin from '../main';
import type { GamePriceRecord } from '../types';
import type { BeaconSharedUI } from './beaconApiTypes';
import {
	formatRecordPrice,
	getCostPerHourCents,
	isTargetPriceHit,
} from '../core/GameMetrics';
import { formatDiscountExpiry, formatPrice, REGION_CURRENCY_MAP } from '../utils/currencyUtils';
import { formatPlaytimeDuration } from '../utils/timeUtils';
import { renderInspectorPriceChart } from './InspectorPriceChart';
import { t } from '../i18n';

export interface BeaconPriceBlockParams {
	container: HTMLElement;
	plugin: LootarPlugin;
	record: GamePriceRecord;
	ui: BeaconSharedUI;
	onTargetPriceChanged?: () => void;
}

/**
 * Renders Lootar's crisp 2x2 Editorial Price Matrix + Deal Expiry + Live ITAD Step-Line Chart
 * + Editable Target Alert Price natively inside Beacon's Side Inspector using 100% `--bc-*` tokens.
 */
export function renderBeaconPriceBlock(params: BeaconPriceBlockParams): () => void {
	const { container, plugin, record, ui, onTargetPriceChanged } = params;
	const { settings } = plugin;
	let disposed = false;

	container.empty();
	const wrap = container.createDiv('lr-price-block');

	// Quiet header bar: LOOTAR · STEAM & ITAD + external Steam / ITAD link buttons
	const head = wrap.createDiv('lr-pb-head');
	const headLeft = head.createDiv('lr-pb-head-l');
	ui.createIcon(headLeft, 'tag', 11);
	headLeft.createSpan({ text: `${t('app_name').toUpperCase()} · STEAM & ITAD`, cls: 'bc-mono' });

	const headLinks = head.createDiv('lr-pb-head-r');
	const steamUrl = record.steamUrl || `https://store.steampowered.com/app/${record.steamId}`;
	if (/^(https?|steam):\/\//i.test(steamUrl)) {
		const sb = headLinks.createEl('button', {
			type: 'button',
			cls: 'bc-btn bc-mono lr-pb-link-btn',
			attr: { title: t('insp_steam') },
		});
		ui.createIcon(sb, 'external-link', 11);
		sb.createSpan({ text: t('insp_steam') });
		sb.onclick = () => window.open(steamUrl, '_blank');
	}
	const ib = headLinks.createEl('button', {
		type: 'button',
		cls: 'bc-btn bc-mono lr-pb-link-btn',
		attr: { title: t('insp_itad') },
	});
	ui.createIcon(ib, 'compass', 11);
	ib.createSpan({ text: t('insp_itad') });
	ib.onclick = () => window.open(`https://isthereanydeal.com/app/${record.steamId}/`, '_blank');

	// Crisp 2x2 Editorial Pricing Matrix
	const matrix = wrap.createDiv('lr-pb-matrix');
	const addCell = (lbl: string, val: string, badge?: string, accent = false) => {
		const cell = matrix.createDiv('lr-pb-cell');
		cell.createDiv({ text: lbl, cls: 'lr-pb-lbl bc-mono' });
		const row = cell.createDiv('lr-pb-val-row');
		const v = row.createSpan({ text: val, cls: 'lr-pb-val bc-display' });
		if (accent) v.addClass('is-accent');
		if (badge) {
			const b = row.createSpan({ text: badge, cls: 'lr-pb-badge bc-mono' });
			if (accent) b.addClass('is-accent');
		}
	};

	const atlMatch = Boolean(record.finalPrice > 0 && record.historicalLowPrice && record.finalPrice <= record.historicalLowPrice);
	addCell(
		t('insp_cur_price'),
		formatRecordPrice(record),
		record.discountPercent > 0 ? `-${record.discountPercent}%` : t('insp_full_price'),
		record.discountPercent > 0,
	);
	addCell(
		t('insp_atl'),
		record.historicalLowFormatted || '—',
		atlMatch ? t('insp_matches_atl') : (record.historicalLowCut ? `-${record.historicalLowCut}%` : undefined),
		atlMatch,
	);
	addCell(
		t('insp_1y_low'),
		record.oneYearLowFormatted || '—',
		record.threeMonthLowFormatted ? `3M ${record.threeMonthLowFormatted}` : undefined,
	);

	const unit = settings.hltbTimeUnit || 'minutes';
	const cph = getCostPerHourCents(record, unit);
	const fm = record.customMetadata || {};
	const rawHltb = fm['hltbMain'] ?? fm['hltbMainExtra'] ?? fm['hltbCompletionist'];
	const hltbStr = rawHltb ? formatPlaytimeDuration(rawHltb, unit, settings.timeDisplayFormat || 'decimal') : '';
	addCell(
		t('insp_value_ratio'),
		cph ? `${formatPrice(cph.centsPerHour, record.currency)}/h` : '—',
		hltbStr || undefined,
		Boolean(cph?.isGreatValue),
	);

	// Active Deal Expiry Strip
	const exp = record.discountPercent > 0 && record.discountExpiry ? formatDiscountExpiry(record.discountExpiry) : null;
	if (exp && exp.urgency !== 'expired') {
		const expRow = wrap.createDiv('lr-pb-expiry bc-mono');
		if (exp.urgency === 'urgent') expRow.dataset.urgent = 'true';
		const l = expRow.createSpan('lr-pb-expiry-l');
		ui.createIcon(l, 'clock', 12);
		l.createSpan({ text: t('insp_deal_ends', { time: exp.label }) });
		expRow.createSpan({ text: exp.fullDateStr }).style.opacity = '0.75';
	}

	// Live ITAD Step-Line History Chart
	const chartBox = wrap.createDiv('lr-pb-chart');
	const chartHead = chartBox.createDiv('lr-pb-chart-head bc-mono');
	chartHead.createSpan({ text: t('insp_history_title') });
	if (record.initialFormatted || record.finalFormatted) {
		chartHead.createSpan({ text: record.initialFormatted || record.finalFormatted });
	}
	void renderInspectorPriceChart({
		app: plugin.app,
		mount: chartBox.createDiv('lr-pb-chart-mount'),
		record,
		settings,
		itadFetcher: plugin.itadFetcher,
		isStale: () => disposed,
	});

	// Editable Target Alert Price Row
	const region = REGION_CURRENCY_MAP[settings.currency || 'TR'] ?? REGION_CURRENCY_MAP['TR'];
	const targetRow = wrap.createDiv('lr-target-row');
	const targetLbl = targetRow.createDiv('lr-target-lbl bc-mono');
	ui.createIcon(targetLbl, 'bell', 12);
	targetLbl.createSpan({ text: t('insp_target_price') });

	const targetCtrl = targetRow.createDiv('lr-target-ctrl');
	const curTargetCents = settings.targetPrices?.[record.steamId];
	targetCtrl.createSpan({ text: region.symbol, cls: 'lr-target-sym bc-mono' });

	const inp = targetCtrl.createEl('input', {
		type: 'number',
		cls: 'bc-input bc-mono lr-target-input',
		placeholder: t('insp_target_ph'),
		value: curTargetCents && curTargetCents > 0 ? (curTargetCents / 100).toFixed(2) : '',
		attr: { step: '0.50', min: '0' },
	});

	const hitPill = targetCtrl.createSpan({ text: t('insp_target_hit'), cls: 'lr-target-hit-pill bc-mono' });
	const syncHitPill = () => {
		hitPill.style.display = isTargetPriceHit(record, settings.targetPrices) ? '' : 'none';
	};
	syncHitPill();

	const commitTarget = async () => {
		const raw = inp.value.trim();
		const nextMap: Record<number, number> = { ...(settings.targetPrices ?? {}) };
		if (!raw) {
			delete nextMap[record.steamId];
		} else {
			const val = parseFloat(raw);
			if (Number.isFinite(val) && val > 0) nextMap[record.steamId] = Math.round(val * 100);
			else delete nextMap[record.steamId];
		}
		settings.targetPrices = nextMap;
		syncHitPill();
		await plugin.saveSettings();
		onTargetPriceChanged?.();
	};

	inp.addEventListener('change', () => { void commitTarget(); });
	inp.addEventListener('keydown', (e) => {
		if (e.key === 'Enter') {
			e.preventDefault();
			inp.blur();
		}
	});

	return () => {
		disposed = true;
	};
}
