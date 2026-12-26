import {
	DEFAULT_CARD_BADGES,
	type GamePriceRecord,
	type GameSubscriptionEntry,
	type LootarBadgeSize,
	type LootarCardBadgeSlot,
	type LootarCardBadgesConfig,
	type LootarCornerDirection,
	type LootarCornerPosition,
	type LootarOverlayBadgeId,
	type LootarVisualStyle,
} from '../types';
import type { CurioSharedUI } from './curioApiTypes';
import { isTargetPriceHit, isUnownedAtHistoricLow } from '../core/GameMetrics';
import {
	classifySubscription,
	formatSubscriptionTooltip,
	isSubscriptionLeaving,
	normalizeSubscriptions,
	renderSubscriptionBadges,
} from './SubscriptionIcons';
import { contrastInkForHex, isTransparentColor, resolveVisualImageSrc } from './LootarUiHelpers';
import { t } from '../i18n';

export const LOOTAR_CORNERS: {
	pos: LootarCornerPosition;
	labelKey: 'cs_pos_tl' | 'cs_pos_tr' | 'cs_pos_bl' | 'cs_pos_br';
	defaultDir: LootarCornerDirection;
}[] = [
	{ pos: 'top_left', labelKey: 'cs_pos_tl', defaultDir: 'column' },
	{ pos: 'top_right', labelKey: 'cs_pos_tr', defaultDir: 'column' },
	{ pos: 'bottom_left', labelKey: 'cs_pos_bl', defaultDir: 'row' },
	{ pos: 'bottom_right', labelKey: 'cs_pos_br', defaultDir: 'row' },
];

export const VALID_BADGE_POSITIONS = new Set<LootarCornerPosition>(['top_left', 'top_right', 'bottom_left', 'bottom_right']);
export const VALID_BADGE_IDS = new Set<LootarOverlayBadgeId>(['discount', 'subscription', 'atl', 'targetHit']);
const VALID_SIZES = new Set<LootarBadgeSize>(['auto', 'xs', 'sm', 'md', 'lg']);

/**
 * Renders subscription service badges honoring optional user-customized `badgeVisuals`
 * (SVG/PNG logos, Lucide icons, custom accent colors, or hidden state), falling back cleanly
 * to Lootar's default inline SVG brand glyphs when uncustomized.
 */
export function renderCustomSubscriptionBadges(opts: {
	parent: HTMLElement;
	subs: GameSubscriptionEntry[];
	size: 'hero' | 'card';
	badgeVisuals?: Record<string, LootarVisualStyle>;
	ui?: CurioSharedUI;
}): void {
	const { parent, subs, size, badgeVisuals, ui } = opts;
	const items = normalizeSubscriptions(subs);
	if (!items.length) return;
	const iconPx = size === 'hero' ? 13 : 11;
	const now = Date.now();

	for (const sub of items) {
		const brand = classifySubscription(sub.name);
		const visual = badgeVisuals?.[brand];
		if (visual?.hidden) continue;

		const imgSrc = resolveVisualImageSrc(visual?.image, ui);
		const iconName = visual?.icon?.trim() || '';
		const customColor = visual?.color?.trim() || '';
		const isTrans = isTransparentColor(customColor);

		if (!imgSrc && !iconName) {
			renderSubscriptionBadges(parent, [sub], { size });
			const last = parent.lastElementChild as HTMLElement | null;
			if (last?.classList.contains('lr-sub-badge')) {
				if (isTrans) {
					last.addClass('is-transparent-bg');
					last.dataset.transparent = 'true';
				} else if (customColor) {
					last.addClass('has-custom-color');
					last.style.setProperty('--lr-custom-color', customColor);
				}
			}
			continue;
		}

		const leaving = isSubscriptionLeaving(sub, now);
		const colorCls = isTrans ? ' is-transparent-bg' : (customColor ? ' has-custom-color' : '');
		const badge = parent.createSpan({
			cls: `lr-sub-badge is-${brand} is-${size}${leaving ? ' is-leaving' : ''}${colorCls}`,
			attr: { 'aria-label': formatSubscriptionTooltip(sub, now) },
		});
		if (isTrans) {
			badge.dataset.transparent = 'true';
		} else if (customColor) {
			badge.style.setProperty('--lr-custom-color', customColor);
		}
		if (imgSrc) {
			const img = badge.createEl('img', { cls: 'lr-sub-badge-img', attr: { alt: sub.name } });
			img.loading = 'lazy';
			img.decoding = 'async';
			img.src = imgSrc;
		} else if (iconName && ui?.createIcon) {
			ui.createIcon(badge, iconName, iconPx);
		}
	}
}

export function normalizeLootarBadgeSize(raw?: string): LootarBadgeSize {
	return raw && VALID_SIZES.has(raw as LootarBadgeSize) ? (raw as LootarBadgeSize) : 'auto';
}

export function resolveCornerDirection(
	cfg: LootarCardBadgesConfig | undefined,
	pos: LootarCornerPosition,
): LootarCornerDirection {
	const explicit = cfg?.cornerLayouts?.[pos];
	if (explicit === 'row' || explicit === 'column') return explicit;
	const def = LOOTAR_CORNERS.find(c => c.pos === pos);
	return def?.defaultDir ?? 'column';
}

/**
 * Resolves active Lootar 4-corner badge slots with 100% backward compatibility for legacy `data.json`
 * files that only stored boolean flags (`discount`, `subscription`).
 */
export function resolveCardBadgeSlots(rawCfg?: Partial<LootarCardBadgesConfig>): LootarCardBadgeSlot[] {
	const cfg: LootarCardBadgesConfig = { ...DEFAULT_CARD_BADGES, ...(rawCfg ?? {}) };
	if (Array.isArray(cfg.slots)) {
		const seen = new Set<LootarOverlayBadgeId>();
		const out: LootarCardBadgeSlot[] = [];
		for (const item of cfg.slots) {
			if (!item || !VALID_BADGE_IDS.has(item.id) || !VALID_BADGE_POSITIONS.has(item.position)) continue;
			if (seen.has(item.id)) continue;
			seen.add(item.id);
			out.push({ id: item.id, position: item.position });
		}
		return out;
	}
	const out: LootarCardBadgeSlot[] = [];
	if (cfg.subscription !== false) out.push({ id: 'subscription', position: 'top_left' });
	if (cfg.discount !== false) out.push({ id: 'discount', position: 'top_right' });
	if (cfg.atl !== false) out.push({ id: 'atl', position: 'bottom_left' });
	if (cfg.targetHit !== false) out.push({ id: 'targetHit', position: 'bottom_right' });
	return out;
}

export interface RenderLootarCoverOverlaysOpts {
	mediaEl: HTMLElement;
	record: GamePriceRecord;
	config: LootarCardBadgesConfig;
	targetPrices?: Record<number, number>;
	mode: 'deals' | 'subscriptions';
	/** Optional Curio Shared UI handle for custom badge icons & SVG/PNG image resolution. */
	ui?: CurioSharedUI;
	/** Preview-only override to force ATL & Target stamps visible for WYSIWYG layout feedback. */
	forceDemoAll?: boolean;
}

/**
 * Shared 4-corner Lootar cover badge renderer used across Deals, Subscriptions, and Card Studio Live Preview.
 * Appends cleanly into existing Curio `.bc-cs-corner.bc-cs-pos-*` nodes when Curio Cover Badges are enabled
 * so Curio and Lootar badges stack without colliding.
 */
export function renderLootarCoverOverlays(opts: RenderLootarCoverOverlaysOpts): void {
	const { mediaEl, record, config, targetPrices, mode, ui, forceDemoAll = false } = opts;
	const slots = resolveCardBadgeSlots(config);
	if (!slots.length) return;

	const badgeSize = normalizeLootarBadgeSize(config.badgeSize);
	mediaEl.classList.add('lr-cs-host');
	mediaEl.dataset.lrSize = badgeSize;

	const isTarget = forceDemoAll || isTargetPriceHit(record, targetPrices);
	const isAtl = forceDemoAll || isUnownedAtHistoricLow(record);
	const hasDiscount = forceDemoAll || record.discountPercent > 0;
	const hasSubs = Boolean(record.subscriptions && record.subscriptions.length > 0);

	const byCorner = new Map<LootarCornerPosition, LootarOverlayBadgeId[]>();
	for (const slot of slots) {
		if (slot.id === 'discount' && (mode === 'subscriptions' || !hasDiscount)) continue;
		if (slot.id === 'subscription' && !hasSubs) continue;
		if (slot.id === 'atl' && !isAtl) continue;
		if (slot.id === 'targetHit' && !isTarget) continue;

		const list = byCorner.get(slot.position);
		if (list) list.push(slot.id);
		else byCorner.set(slot.position, [slot.id]);
	}

	const renderDealStamp = (
		corner: HTMLElement,
		badgeId: 'discount' | 'atl' | 'targetHit',
		text: string,
		baseCls: string,
	) => {
		const visual = config.badgeVisuals?.[badgeId];
		if (visual?.hidden) return;
		const rawColor = visual?.color?.trim() || '';
		const isTrans = isTransparentColor(rawColor);
		const stamp = corner.createSpan({ cls: `${baseCls}${isTrans ? ' is-transparent-bg' : ''}` });
		if (isTrans) {
			stamp.dataset.transparent = 'true';
		} else if (rawColor) {
			stamp.addClass('has-custom-color');
			stamp.style.setProperty('--lr-stamp-accent', rawColor);
			stamp.style.setProperty('--lr-stamp-ink', contrastInkForHex(rawColor));
		}
		const imgSrc = resolveVisualImageSrc(visual?.image, ui);
		if (imgSrc) {
			const img = stamp.createEl('img', { cls: 'lr-stamp-img', attr: { alt: '' } });
			img.loading = 'lazy';
			img.decoding = 'async';
			img.src = imgSrc;
		} else if (visual?.icon?.trim() && ui?.createIcon) {
			ui.createIcon(stamp, visual.icon.trim(), 10, 'lr-stamp-ico');
		}
		stamp.createSpan({ text });
	};

	const hasProg = Boolean(mediaEl.querySelector(':scope > .bc-cs-prog-wrap'));

	for (const [pos, ids] of byCorner.entries()) {
		const dir = resolveCornerDirection(config, pos);
		let corner = mediaEl.querySelector<HTMLElement>(`:scope > .bc-cs-corner.bc-cs-pos-${pos}`);
		if (!corner) {
			corner = mediaEl.createDiv(
				`bc-cs-corner bc-cs-pos-${pos} lr-cs-corner${hasProg && pos.startsWith('bottom') ? ' has-prog' : ''}`,
			);
			corner.dataset.dir = dir;
		} else {
			corner.classList.add('lr-cs-corner');
		}

		for (const id of ids) {
			if (id === 'subscription' && record.subscriptions?.length) {
				const subGroup = corner.createDiv('lr-cs-sub-group');
				subGroup.dataset.dir = dir;
				renderCustomSubscriptionBadges({
					parent: subGroup,
					subs: record.subscriptions,
					size: 'card',
					badgeVisuals: config.badgeVisuals,
					ui,
				});
			} else if (id === 'discount' && record.discountPercent > 0) {
				const major = record.discountPercent >= 50 || isTarget || isAtl;
				renderDealStamp(
					corner,
					'discount',
					`-${record.discountPercent}%`,
					`lr-stamp lr-stamp-discount bc-mono${major ? ' is-major' : ''}`,
				);
			} else if (id === 'atl') {
				renderDealStamp(corner, 'atl', t('atl_badge'), 'lr-stamp lr-stamp-atl bc-mono');
			} else if (id === 'targetHit') {
				renderDealStamp(corner, 'targetHit', t('target_badge'), 'lr-stamp lr-stamp-target bc-mono');
			}
		}
	}
}
