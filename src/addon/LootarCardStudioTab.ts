import type LootarPlugin from '../main';
import {
	DEFAULT_CARD_BADGE_SLOTS,
	DEFAULT_CARD_BADGES,
	type GamePriceRecord,
	type GameSubscriptionEntry,
	type LootarBadgeSize,
	type LootarCardBadgesConfig,
	type LootarOverlayBadgeId,
} from '../types';
import type { CurioSharedUI } from './curioApiTypes';
import { formatPrice, REGION_CURRENCY_MAP } from '../utils/currencyUtils';
import { renderSubscriptionBadges } from './SubscriptionIcons';
import {
	createLootarGroupBox,
	createLootarSectionHead,
	createLootarSettingRow,
} from './LootarUiHelpers';
import {
	LOOTAR_CORNERS,
	normalizeLootarBadgeSize,
	renderCustomSubscriptionBadges,
	renderLootarCoverOverlays,
	resolveCardBadgeSlots,
	resolveCornerDirection,
	VALID_BADGE_IDS,
	type RenderLootarCoverOverlaysOpts,
} from './LootarCoverOverlays';
import { t } from '../i18n';

export {
	normalizeLootarBadgeSize,
	renderCustomSubscriptionBadges,
	renderLootarCoverOverlays,
	resolveCardBadgeSlots,
	resolveCornerDirection,
	type RenderLootarCoverOverlaysOpts,
};

interface BadgeMetaDef {
	id: LootarOverlayBadgeId;
	icon: string;
	labelKey: 'badge_discount' | 'badge_subscription' | 'badge_atl' | 'badge_target_hit';
	accentCls: string;
}

const BADGE_DEFS: BadgeMetaDef[] = [
	{ id: 'discount', icon: 'percent', labelKey: 'badge_discount', accentCls: 'is-discount' },
	{ id: 'subscription', icon: 'gamepad-2', labelKey: 'badge_subscription', accentCls: 'is-sub' },
	{ id: 'atl', icon: 'trending-down', labelKey: 'badge_atl', accentCls: 'is-atl' },
	{ id: 'targetHit', icon: 'target', labelKey: 'badge_target_hit', accentCls: 'is-target' },
];

const BADGE_DEF_BY_ID = new Map<LootarOverlayBadgeId, BadgeMetaDef>(BADGE_DEFS.map(d => [d.id, d]));

interface BadgeVisualItemDef {
	key: string;
	labelKey:
		| 'sub_brand_gp'
		| 'sub_brand_prime'
		| 'sub_brand_ea'
		| 'sub_brand_ubi'
		| 'sub_brand_ps'
		| 'sub_brand_humble'
		| 'badge_discount'
		| 'badge_atl'
		| 'badge_target_hit';
	defaultColor: string;
	subSampleName?: string;
	fallbackIcon: string;
}

const BADGE_VISUAL_ITEMS: BadgeVisualItemDef[] = [
	{ key: 'gp', labelKey: 'sub_brand_gp', defaultColor: '#4ade80', subSampleName: 'Xbox Game Pass', fallbackIcon: 'gamepad-2' },
	{ key: 'prime', labelKey: 'sub_brand_prime', defaultColor: '#c084fc', subSampleName: 'Prime Gaming', fallbackIcon: 'crown' },
	{ key: 'ea', labelKey: 'sub_brand_ea', defaultColor: '#ff6b6b', subSampleName: 'EA Play', fallbackIcon: 'flame' },
	{ key: 'ubi', labelKey: 'sub_brand_ubi', defaultColor: '#60a5fa', subSampleName: 'Ubisoft+', fallbackIcon: 'orbit' },
	{ key: 'ps', labelKey: 'sub_brand_ps', defaultColor: '#818cf8', subSampleName: 'PlayStation Plus', fallbackIcon: 'plus' },
	{ key: 'humble', labelKey: 'sub_brand_humble', defaultColor: '#fb923c', subSampleName: 'Humble Choice', fallbackIcon: 'gift' },
	{ key: 'discount', labelKey: 'badge_discount', defaultColor: '#627cf4', fallbackIcon: 'percent' },
	{ key: 'atl', labelKey: 'badge_atl', defaultColor: '#52bc88', fallbackIcon: 'trending-down' },
	{ key: 'targetHit', labelKey: 'badge_target_hit', defaultColor: '#f4c05a', fallbackIcon: 'target' },
];

interface PreviewSampleGame {
	title: string;
	subtitle: string;
	monogram: string;
	discountPercent: number;
	saleCents: number;
	retailCents: number;
	expiryLabel: string;
	urgent: boolean;
	hltbHours: number;
	subs: GameSubscriptionEntry[];
	curioPlatform: string;
	curioScore: string;
}

const PREVIEW_SAMPLES: PreviewSampleGame[] = [
	{
		title: 'Resident Evil 4',
		subtitle: 'CAPCOM · Survival Horror',
		monogram: 'RE',
		discountPercent: 75,
		saleCents: 749,
		retailCents: 2999,
		expiryLabel: '9d',
		urgent: false,
		hltbHours: 16,
		subs: [
			{ id: 1, name: 'Xbox Game Pass' },
			{ id: 2, name: 'EA Play' },
		],
		curioPlatform: 'Steam',
		curioScore: '9.4',
	},
	{
		title: 'Hades II',
		subtitle: 'Supergiant · Action Roguelike',
		monogram: 'H2',
		discountPercent: 65,
		saleCents: 1049,
		retailCents: 2999,
		expiryLabel: '18h!',
		urgent: true,
		hltbHours: 28,
		subs: [
			{ id: 1, name: 'Xbox Game Pass', leaving: new Date(Date.now() + 5 * 86400000).toISOString() },
		],
		curioPlatform: 'Steam',
		curioScore: '9.6',
	},
	{
		title: 'Alan Wake 2',
		subtitle: 'Remedy · Psychological Thriller',
		monogram: 'AW',
		discountPercent: 60,
		saleCents: 1599,
		retailCents: 3999,
		expiryLabel: '4d',
		urgent: false,
		hltbHours: 19,
		subs: [
			{ id: 3, name: 'PlayStation Plus' },
			{ id: 1, name: 'Xbox Game Pass' },
		],
		curioPlatform: 'Epic',
		curioScore: '9.2',
	},
];

let previewModeState: 'deals' | 'subscriptions' = 'deals';
let previewSampleIdx = 0;

export interface LootarCardStudioTabParams {
	parent: HTMLElement;
	plugin: LootarPlugin;
	ui: CurioSharedUI;
	onBadgeCountChanged?: (count: number) => void;
}

/**
 * Renders Lootar's `Card Studio` sub-tab matching Curio's `Spaces -> Cover & Shelf` 1:1:
 * - 2-column `.bc-cs-studio-layout` with sticky right-hand `.bc-cs-studio-preview`
 * - Badge Size (`Auto | XS | S | M | L`), Overlay Curio Space Cover Badges toggle
 * - 2x2 Drag-and-Drop Corner Grid (clean grip + icon + label + remove x, NO redundant TL/TR/BL/BR buttons,
 *   per-corner Stack/Row toggle, and `+ Add badge…` dropdown for unassigned badges)
 * - Card Footer Metrics toggles + 0ms Sticky Live Preview (`Deals | Subscriptions`)
 */
export function renderLootarCardStudioTab(params: LootarCardStudioTabParams): void {
	const { parent, plugin, ui, onBadgeCountChanged } = params;
	const { settings } = plugin;

	const ensureConfig = (): LootarCardBadgesConfig => {
		if (!settings.cardBadges) {
			settings.cardBadges = { ...DEFAULT_CARD_BADGES };
		}
		if (!Array.isArray(settings.cardBadges.slots)) {
			settings.cardBadges.slots = resolveCardBadgeSlots(settings.cardBadges);
		}
		if (!settings.cardBadges.cornerLayouts) {
			settings.cardBadges.cornerLayouts = { ...(DEFAULT_CARD_BADGES.cornerLayouts ?? {}) };
		}
		return settings.cardBadges;
	};

	const syncLegacyBooleans = (cfg: LootarCardBadgesConfig) => {
		const slots = resolveCardBadgeSlots(cfg);
		cfg.slots = slots;
		cfg.discount = slots.some(s => s.id === 'discount');
		cfg.subscription = slots.some(s => s.id === 'subscription');
		cfg.atl = slots.some(s => s.id === 'atl');
		cfg.targetHit = slots.some(s => s.id === 'targetHit');
		onBadgeCountChanged?.(slots.length);
	};

	const persistAndNotify = () => {
		const cfg = ensureConfig();
		syncLegacyBooleans(cfg);
		void plugin.saveSettings().then(() => plugin.notifyCurio());
	};

	const cfg = ensureConfig();
	syncLegacyBooleans(cfg);

	const layout = parent.createDiv('bc-cs-studio-layout');
	const controlsCol = layout.createDiv('bc-cs-studio-controls');
	const controlsPane = controlsCol.createDiv('bc-cs-section-pane');
	const previewAside = layout.createDiv('bc-cs-studio-preview');

	// ── Right Sticky Column: 0ms LIVE PREVIEW ────────────────────────────────
	const previewBox = previewAside.createDiv('bc-cs-prev-box');
	const prevHead = previewBox.createDiv('bc-cs-prev-head');
	prevHead.createSpan({ text: t('cs_live_preview').toUpperCase(), cls: 'bc-cs-slot-lbl bc-mono' });
	const prevHeadActs = prevHead.createDiv('bc-cs-prev-head-acts');
	const cycleBtn = prevHeadActs.createEl('button', {
		type: 'button',
		cls: 'bc-btn bc-btn-ghost bc-btn-icon',
		attr: { 'aria-label': t('cs_cycle_sample') },
	});
	ui.createIcon(cycleBtn, 'refresh-cw', 12);

	const prevModeHost = previewBox.createDiv();
	const prevStage = previewBox.createDiv('bc-cs-prev-stage');
	const prevCaption = previewBox.createDiv('bc-cs-prev-caption bc-mono');

	const region = REGION_CURRENCY_MAP[settings.currency || 'TR'] ?? REGION_CURRENCY_MAP['TR'];

	const redrawPreview = () => {
		const liveCfg = ensureConfig();
		const slots = resolveCardBadgeSlots(liveCfg);
		const sample = PREVIEW_SAMPLES[previewSampleIdx % PREVIEW_SAMPLES.length];
		const isSubs = previewModeState === 'subscriptions';
		const size = normalizeLootarBadgeSize(liveCfg.badgeSize);

		prevStage.empty();

		const card = prevStage.createDiv('bc-card bc-cs-prev-card-el lr-prev-card');
		const media = card.createDiv('bc-card-media lr-prev-media');
		const art = media.createDiv('bc-cs-synth-art');
		art.dataset.tone = String(previewSampleIdx % 4);
		art.createDiv({ text: sample.monogram, cls: 'bc-cs-synth-mono bc-display' });
		art.createDiv({ text: sample.title.toUpperCase(), cls: 'bc-cs-synth-sub bc-mono' });

		// Simulate coexisting Curio Space Cover Badges when toggled ON
		if (liveCfg.showCurioCoverBadges) {
			media.classList.add('bc-cs-host');
			media.dataset.csSize = 'auto';

			const curioTl = media.createDiv('bc-cs-corner bc-cs-pos-top_left');
			curioTl.dataset.dir = resolveCornerDirection(liveCfg, 'top_left');
			const platPill = curioTl.createSpan({ cls: 'bc-cs-text-pill bc-cs-ico-txt-pill bc-mono' });
			ui.createIcon(platPill, 'layers', 10, 'bc-cs-inline-ico');
			platPill.createSpan({ text: sample.curioPlatform });

			const curioBr = media.createDiv('bc-cs-corner bc-cs-pos-bottom_right');
			curioBr.dataset.dir = resolveCornerDirection(liveCfg, 'bottom_right');
			const scorePill = curioBr.createSpan({ cls: 'bc-cs-text-pill bc-cs-ico-txt-pill bc-mono' });
			ui.createIcon(scorePill, 'star', 10, 'bc-cs-inline-ico');
			scorePill.createSpan({ text: sample.curioScore });
		}

		const mockRec: GamePriceRecord = {
			steamId: 999001 + previewSampleIdx,
			title: sample.title,
			filePath: '',
			currency: region.currency,
			initialPrice: sample.retailCents,
			finalPrice: sample.saleCents,
			discountPercent: sample.discountPercent,
			initialFormatted: formatPrice(sample.retailCents, region.currency),
			finalFormatted: formatPrice(sample.saleCents, region.currency),
			isFree: false,
			isUnreleased: false,
			lastUpdated: Date.now(),
			historicalLowPrice: sample.saleCents,
			subscriptions: sample.subs,
			customMetadata: {},
		};

		renderLootarCoverOverlays({
			mediaEl: media,
			record: mockRec,
			config: liveCfg,
			mode: previewModeState,
			ui,
			forceDemoAll: true,
		});

		const body = card.createDiv('bc-card-body lr-prev-body');
		body.createDiv({ text: sample.title, cls: 'bc-card-title' });

		if (liveCfg.price) {
			const priceRow = body.createDiv('lr-card-price-row bc-mono');
			if (isSubs) {
				const inc = priceRow.createSpan({ text: t('st_sub_included'), cls: 'lr-price-now lr-price-sub' });
				inc.dataset.sub = 'true';
				priceRow.createSpan({ text: formatPrice(sample.retailCents, region.currency), cls: 'lr-price-old' });
			} else {
				const nowEl = priceRow.createSpan({
					text: formatPrice(sample.saleCents, region.currency),
					cls: 'lr-price-now is-sale',
				});
				nowEl.dataset.sale = 'true';
				priceRow.createSpan({ text: formatPrice(sample.retailCents, region.currency), cls: 'lr-price-old' });
			}
		}

		if (liveCfg.saleTimer || liveCfg.valuePerHour) {
			const metaRow = body.createDiv('lr-card-meta-row bc-mono');
			const leftSlot = metaRow.createSpan('lr-exp-inline');
			if (liveCfg.saleTimer) {
				if (sample.urgent) leftSlot.addClass('is-urgent');
				ui.createIcon(leftSlot, 'clock', 11);
				leftSlot.createSpan({
					text: isSubs
						? (sample.subs.some(s => s.leaving) ? t('st_sub_leaving') : t('st_sub_included'))
						: sample.expiryLabel,
				});
			}
			if (liveCfg.valuePerHour) {
				const cphCents = Math.round(sample.saleCents / sample.hltbHours);
				metaRow.createSpan({
					text: isSubs
						? `${sample.hltbHours}h HLTB`
						: `${formatPrice(cphCents, region.currency)}/h`,
					cls: 'lr-cph',
				});
			}
		}

		const curioCount = liveCfg.showCurioCoverBadges ? 2 : 0;
		const visibleLootarCount = isSubs
			? slots.filter(s => s.id !== 'discount').length
			: slots.length;
		prevCaption.setText(t('cs_preview_caption', {
			lootar: visibleLootarCount,
			curio: curioCount,
			size: size === 'auto' ? t('cs_size_auto').toUpperCase() : size.toUpperCase(),
		}));
	};

	cycleBtn.onclick = () => {
		previewSampleIdx = (previewSampleIdx + 1) % PREVIEW_SAMPLES.length;
		redrawPreview();
	};

	ui.createSegmented<'deals' | 'subscriptions'>({
		parent: prevModeHost,
		fullWidth: true,
		value: previewModeState,
		options: [
			{ value: 'deals', label: t('nav_deals') },
			{ value: 'subscriptions', label: t('nav_subscriptions') },
		],
		onChange: (nextMode) => {
			previewModeState = nextMode;
			redrawPreview();
		},
	});

	// ── Left Column Section 1: Cover Badge Corners ───────────────────────────
	const { right: cornersHeadRight } = createLootarSectionHead(ui, controlsPane, t('cs_heading'), t('cs_heading_desc'));
	const resetBtn = cornersHeadRight.createEl('button', {
		type: 'button',
		text: t('cs_reset_defaults'),
		cls: 'bc-btn bc-btn-ghost',
	});

	const badgesGroup = createLootarGroupBox(ui, controlsPane);

	// Row 1: Badge Size (Auto | XS | S | M | L)
	const sizeRow = createLootarSettingRow({
		parent: badgesGroup,
		ui,
		icon: 'layout-grid',
		activeIcon: true,
		title: t('cs_badge_size'),
		desc: t('cs_badge_size_desc'),
	});
	const sizeCtrlHost = sizeRow.ctrl;
	const renderSizeSeg = () => {
		sizeCtrlHost.empty();
		ui.createSegmented<LootarBadgeSize>({
			parent: sizeCtrlHost,
			value: normalizeLootarBadgeSize(ensureConfig().badgeSize),
			options: [
				{ value: 'auto', label: t('cs_size_auto') },
				{ value: 'xs', label: 'XS' },
				{ value: 'sm', label: 'S' },
				{ value: 'md', label: 'M' },
				{ value: 'lg', label: 'L' },
			],
			onChange: (nextSize) => {
				ensureConfig().badgeSize = nextSize;
				redrawPreview();
				persistAndNotify();
			},
		});
	};
	renderSizeSeg();

	// Row 2: Overlay Curio Space Cover Badges
	const curioRow = createLootarSettingRow({
		parent: badgesGroup,
		ui,
		icon: 'layers',
		activeIcon: Boolean(cfg.showCurioCoverBadges),
		title: t('cs_overlay_curio'),
		desc: t('cs_overlay_curio_desc'),
	});
	const curioToggleHost = curioRow.ctrl;
	const renderCurioToggle = () => {
		curioToggleHost.empty();
		const isOn = Boolean(ensureConfig().showCurioCoverBadges);
		curioRow.iconTile.dataset.active = String(isOn);
		ui.createToggle({
			parent: curioToggleHost,
			checked: isOn,
			ariaLabel: t('cs_overlay_curio'),
			onChange: (checked) => {
				ensureConfig().showCurioCoverBadges = checked;
				curioRow.iconTile.dataset.active = String(checked);
				redrawPreview();
				persistAndNotify();
			},
		});
	};
	renderCurioToggle();

	// 2x2 Drag-and-Drop Corner Grid (ZERO TL/TR/BL/BR corner buttons!)
	const cornersWrap = badgesGroup.createDiv('bc-cs-corners-section');
	const slotGrid = cornersWrap.createDiv('bc-cs-slot-grid');
	let draggedBadgeId: LootarOverlayBadgeId | null = null;

	const renderCorners = () => {
		slotGrid.empty();
		const liveCfg = ensureConfig();
		const slots = resolveCardBadgeSlots(liveCfg);
		const assignedIds = new Set(slots.map(s => s.id));
		const unassigned = BADGE_DEFS.filter(d => !assignedIds.has(d.id));

		for (const cornerDef of LOOTAR_CORNERS) {
			const pos = cornerDef.pos;
			const cornerSlots = slots.filter(s => s.position === pos);
			const curDir = resolveCornerDirection(liveCfg, pos);

			const cell = slotGrid.createDiv('bc-cs-slot-card');
			cell.addEventListener('dragover', (e) => {
				if (!draggedBadgeId) return;
				e.preventDefault();
				cell.classList.add('is-drag-over');
			});
			cell.addEventListener('dragleave', () => {
				cell.classList.remove('is-drag-over');
			});
			cell.addEventListener('drop', (e) => {
				e.preventDefault();
				cell.classList.remove('is-drag-over');
				const movingId = draggedBadgeId;
				draggedBadgeId = null;
				if (!movingId) return;
				const nextSlots = resolveCardBadgeSlots(liveCfg);
				const idx = nextSlots.findIndex(s => s.id === movingId);
				if (idx < 0) return;
				const [moved] = nextSlots.splice(idx, 1);
				moved.position = pos;
				nextSlots.push(moved);
				liveCfg.slots = nextSlots;
				renderCorners();
				redrawPreview();
				persistAndNotify();
			});

			const head = cell.createDiv('bc-cs-slot-head');
			head.createSpan({ text: t(cornerDef.labelKey), cls: 'bc-cs-slot-lbl bc-mono' });

			const dirBtn = head.createEl('button', {
				type: 'button',
				cls: 'bc-btn bc-btn-ghost bc-cs-dir-btn bc-mono',
				attr: { 'aria-label': curDir === 'row' ? t('cs_dir_row') : t('cs_dir_col') },
			});
			ui.createIcon(dirBtn, curDir === 'row' ? 'arrow-right' : 'arrow-down', 11);
			dirBtn.createSpan({ text: curDir === 'row' ? t('cs_dir_row') : t('cs_dir_col') });
			dirBtn.onclick = () => {
				if (!liveCfg.cornerLayouts) liveCfg.cornerLayouts = {};
				liveCfg.cornerLayouts[pos] = curDir === 'row' ? 'column' : 'row';
				renderCorners();
				redrawPreview();
				persistAndNotify();
			};

			const badgeList = cell.createDiv('bc-cs-badge-stack');
			if (!cornerSlots.length) {
				badgeList.createDiv({ text: t('cs_drop_hint'), cls: 'lr-cs-drop-hint bc-mono' });
			}

			for (const slot of cornerSlots) {
				const def = BADGE_DEF_BY_ID.get(slot.id);
				if (!def) continue;

				const item = badgeList.createDiv('bc-cs-badge-item lr-cs-badge-row');
				item.draggable = true;
				item.addEventListener('dragstart', (e) => {
					draggedBadgeId = slot.id;
					item.classList.add('is-dragging');
					if (e.dataTransfer) {
						e.dataTransfer.effectAllowed = 'move';
						e.dataTransfer.setData('text/plain', slot.id);
					}
				});
				item.addEventListener('dragend', () => {
					draggedBadgeId = null;
					item.classList.remove('is-dragging');
					slotGrid.querySelectorAll('.is-drag-over').forEach(el => el.classList.remove('is-drag-over'));
				});
				item.addEventListener('dragover', (e) => {
					if (!draggedBadgeId || draggedBadgeId === slot.id) return;
					e.preventDefault();
					e.stopPropagation();
				});
				item.addEventListener('drop', (e) => {
					e.preventDefault();
					e.stopPropagation();
					cell.classList.remove('is-drag-over');
					const movingId = draggedBadgeId;
					draggedBadgeId = null;
					if (!movingId || movingId === slot.id) return;
					const nextSlots = resolveCardBadgeSlots(liveCfg);
					const fromIdx = nextSlots.findIndex(s => s.id === movingId);
					if (fromIdx < 0) return;
					const [moved] = nextSlots.splice(fromIdx, 1);
					moved.position = pos;
					const targetIdx = nextSlots.findIndex(s => s.id === slot.id);
					nextSlots.splice(targetIdx >= 0 ? targetIdx : nextSlots.length, 0, moved);
					liveCfg.slots = nextSlots;
					renderCorners();
					redrawPreview();
					persistAndNotify();
				});

				const grip = item.createSpan('bc-cs-badge-grip');
				ui.createIcon(grip, 'grip-vertical', 11);

				const icoDot = item.createSpan(`bc-cs-badge-dot lr-cs-badge-dot ${def.accentCls}`);
				ui.createIcon(icoDot, def.icon, 10);

				item.createSpan({ text: t(def.labelKey), cls: 'bc-cs-badge-prop' });

				const rmBtn = item.createEl('button', {
					type: 'button',
					cls: 'bc-cs-badge-rm',
					attr: { 'aria-label': t('cs_remove_badge') },
				});
				ui.createIcon(rmBtn, 'x', 11);
				rmBtn.onclick = (e) => {
					e.stopPropagation();
					liveCfg.slots = resolveCardBadgeSlots(liveCfg).filter(s => s.id !== slot.id);
					renderCorners();
					redrawPreview();
					persistAndNotify();
				};
			}

			if (unassigned.length > 0) {
				ui.createDropdown({
					parent: cell,
					fullWidth: true,
					mono: true,
					value: '',
					placeholder: t('cs_add_badge'),
					options: unassigned.map(d => ({ value: d.id, label: t(d.labelKey) })),
					onChange: (badgeId) => {
						if (!badgeId || !VALID_BADGE_IDS.has(badgeId as LootarOverlayBadgeId)) return;
						const nextSlots = resolveCardBadgeSlots(liveCfg);
						if (nextSlots.some(s => s.id === badgeId)) return;
						nextSlots.push({ id: badgeId as LootarOverlayBadgeId, position: pos });
						liveCfg.slots = nextSlots;
						renderCorners();
						redrawPreview();
						persistAndNotify();
					},
				});
			}
		}
	};

	renderCorners();

	// ── Left Column Section 2: Badge Logos & Colors (Curio API v2) ───────────
	createLootarSectionHead(ui, controlsPane, t('cs_visuals_heading'), t('cs_visuals_desc'));
	const visualsGroup = createLootarGroupBox(ui, controlsPane);
	const visualsHost = visualsGroup.createDiv('lr-cs-visuals-body');

	const renderVisualsEditor = () => {
		visualsHost.empty();
		const liveCfg = ensureConfig();
		if (!liveCfg.badgeVisuals) liveCfg.badgeVisuals = {};

		if (ui.visuals?.renderValueVisualsEditor) {
			ui.visuals.renderValueVisualsEditor({
				parent: visualsHost,
				items: BADGE_VISUAL_ITEMS.map(item => ({
					key: item.key,
					label: t(item.labelKey),
					defaultColor: item.defaultColor,
					fallbackGlyph: (el: HTMLElement) => {
						if (item.subSampleName) {
							renderSubscriptionBadges(el, [{ id: 0, name: item.subSampleName }], { size: 'card' });
						} else {
							ui.createIcon(el, item.fallbackIcon, 13);
						}
					},
				})),
				styles: liveCfg.badgeVisuals,
				allowHide: true,
				allowCustomAdd: false,
				filterPlaceholder: t('cs_visuals_filter_ph'),
				onChange: (key, next) => {
					const cur = ensureConfig();
					if (!cur.badgeVisuals) cur.badgeVisuals = {};
					if (!next || (!next.icon && !next.image && !next.color && !next.hidden)) {
						delete cur.badgeVisuals[key];
					} else {
						cur.badgeVisuals[key] = { ...next };
					}
					redrawPreview();
					persistAndNotify();
				},
			});
		} else {
			visualsHost.createDiv({ text: t('cs_visuals_upgrade_hint'), cls: 'lr-cs-visuals-fallback bc-mono' });
		}
	};
	renderVisualsEditor();

	// ── Left Column Section 3: Card Footer Metrics ───────────────────────────
	createLootarSectionHead(ui, controlsPane, t('cs_footer_heading'), t('cs_footer_desc'));
	const footerGroup = createLootarGroupBox(ui, controlsPane);

	const footerDefs: {
		key: 'price' | 'saleTimer' | 'valuePerHour';
		icon: string;
		titleKey: 'cs_footer_price' | 'cs_footer_timer' | 'cs_footer_value';
		descKey: 'cs_footer_price_desc' | 'cs_footer_timer_desc' | 'cs_footer_value_desc';
	}[] = [
		{ key: 'price', icon: 'tag', titleKey: 'cs_footer_price', descKey: 'cs_footer_price_desc' },
		{ key: 'saleTimer', icon: 'clock', titleKey: 'cs_footer_timer', descKey: 'cs_footer_timer_desc' },
		{ key: 'valuePerHour', icon: 'hourglass', titleKey: 'cs_footer_value', descKey: 'cs_footer_value_desc' },
	];

	const footerRedrawers: (() => void)[] = [];
	for (const def of footerDefs) {
		const fRow = createLootarSettingRow({
			parent: footerGroup,
			ui,
			icon: def.icon,
			activeIcon: Boolean(cfg[def.key]),
			title: t(def.titleKey),
			desc: t(def.descKey),
		});
		const redrawToggle = () => {
			fRow.ctrl.empty();
			const on = Boolean(ensureConfig()[def.key]);
			fRow.iconTile.dataset.active = String(on);
			ui.createToggle({
				parent: fRow.ctrl,
				checked: on,
				ariaLabel: t(def.titleKey),
				onChange: (checked) => {
					ensureConfig()[def.key] = checked;
					fRow.iconTile.dataset.active = String(checked);
					redrawPreview();
					persistAndNotify();
				},
			});
		};
		redrawToggle();
		footerRedrawers.push(redrawToggle);
	}

	resetBtn.onclick = () => {
		settings.cardBadges = {
			...DEFAULT_CARD_BADGES,
			slots: DEFAULT_CARD_BADGE_SLOTS.map(s => ({ ...s })),
			cornerLayouts: { ...(DEFAULT_CARD_BADGES.cornerLayouts ?? {}) },
			badgeVisuals: {},
		};
		renderSizeSeg();
		renderCurioToggle();
		renderCorners();
		renderVisualsEditor();
		for (const fn of footerRedrawers) fn();
		redrawPreview();
		persistAndNotify();
	};

	redrawPreview();
}
