import type { GameSubscriptionEntry } from '../types';
import { t } from '../i18n';

export type SubBrandKey = 'gp' | 'ea' | 'ubi' | 'prime' | 'ps' | 'humble' | 'other';

const SVG_NS = 'http://www.w3.org/2000/svg';

export function classifySubscription(name: string): SubBrandKey {
	const n = (name || '').toLowerCase();
	if (n.includes('game pass') || n.includes('xbox')) return 'gp';
	if (n.includes('ea play') || n === 'ea' || n.includes('origin access')) return 'ea';
	if (n.includes('ubisoft')) return 'ubi';
	if (n.includes('prime') || n.includes('luna') || n.includes('amazon')) return 'prime';
	if (n.includes('playstation') || n.includes('ps plus') || n.includes('ps+')) return 'ps';
	if (n.includes('humble')) return 'humble';
	return 'other';
}

export function parseLeavingDate(leaving?: string | null): Date | null {
	if (!leaving) return null;
	const ms = Date.parse(leaving);
	if (!Number.isFinite(ms)) return null;
	return new Date(ms);
}

export function formatLeavingDateISO(leaving?: string | null): string | null {
	const d = parseLeavingDate(leaving);
	if (!d) return null;
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

export function isSubscriptionLeaving(sub: GameSubscriptionEntry, now = Date.now()): boolean {
	const d = parseLeavingDate(sub.leaving);
	if (!d) return false;
	return d.getTime() > now - 24 * 60 * 60 * 1000;
}

export function formatSubscriptionTooltip(sub: GameSubscriptionEntry, now = Date.now()): string {
	const d = parseLeavingDate(sub.leaving);
	if (!d) return sub.name;
	const diffDays = Math.ceil((d.getTime() - now) / (24 * 60 * 60 * 1000));
	const shortDate = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
	if (diffDays > 0) {
		return `${sub.name} · ${t('sub_leaving_days', { date: shortDate, days: diffDays })}`;
	}
	return `${sub.name} · ${t('sub_leaving_tip', { date: shortDate })}`;
}

function makeSvg(doc: Document, size: number, viewBox = '0 0 24 24'): SVGSVGElement {
	const svg = doc.createElementNS(SVG_NS, 'svg');
	svg.setAttribute('width', String(size));
	svg.setAttribute('height', String(size));
	svg.setAttribute('viewBox', viewBox);
	svg.setAttribute('fill', 'none');
	svg.setAttribute('aria-hidden', 'true');
	return svg;
}

function addSvgEl(doc: Document, svg: SVGSVGElement, tag: string, attrs: Record<string, string>): void {
	const el = doc.createElementNS(SVG_NS, tag);
	for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
	svg.appendChild(el);
}

function appendBrandGlyph(badge: HTMLElement, brand: SubBrandKey, name: string, px: number): void {
	const doc = badge.ownerDocument;
	if (brand === 'gp') {
		// Minimal original Xbox/Game Pass sphere with crossing arcs
		const svg = makeSvg(doc, px);
		addSvgEl(doc, svg, 'circle', { cx: '12', cy: '12', r: '9.5', stroke: 'currentColor', 'stroke-width': '1.9' });
		addSvgEl(doc, svg, 'path', {
			d: 'M6.8 6.4C9.7 8.1 13.8 11.4 17.6 17.1',
			stroke: 'currentColor',
			'stroke-width': '2',
			'stroke-linecap': 'round',
		});
		addSvgEl(doc, svg, 'path', {
			d: 'M17.2 6.4C14.3 8.1 10.2 11.4 6.4 17.1',
			stroke: 'currentColor',
			'stroke-width': '2',
			'stroke-linecap': 'round',
		});
		badge.appendChild(svg);
		return;
	}

	if (brand === 'ea') {
		// Sharp geometric EA monogram
		const svg = makeSvg(doc, px);
		addSvgEl(doc, svg, 'path', {
			d: 'M4 7.5h6.5M4 12h5.2M4 16.5h6.5M4 7.5v9',
			stroke: 'currentColor',
			'stroke-width': '2',
			'stroke-linecap': 'round',
			'stroke-linejoin': 'round',
		});
		addSvgEl(doc, svg, 'path', {
			d: 'M12.5 16.5L16 7.5l3.5 9M13.7 13.5h4.6',
			stroke: 'currentColor',
			'stroke-width': '2',
			'stroke-linecap': 'round',
			'stroke-linejoin': 'round',
		});
		badge.appendChild(svg);
		return;
	}

	if (brand === 'ubi') {
		// Minimal concentric swirl emblem
		const svg = makeSvg(doc, px);
		addSvgEl(doc, svg, 'path', {
			d: 'M12 3.2A8.8 8.8 0 1 1 4.2 16a6.4 6.4 0 1 1 8.8-8.2 3.6 3.6 0 1 1-2.5 5.9',
			stroke: 'currentColor',
			'stroke-width': '1.9',
			'stroke-linecap': 'round',
		});
		addSvgEl(doc, svg, 'circle', { cx: '12.2', cy: '12.2', r: '1.6', fill: 'currentColor' });
		badge.appendChild(svg);
		return;
	}

	if (brand === 'prime') {
		// Minimal crown emblem
		const svg = makeSvg(doc, px);
		addSvgEl(doc, svg, 'path', {
			d: 'M4.5 16.5L6.2 8.2l5.8 4.3 5.8-4.3 1.7 8.3H4.5z',
			stroke: 'currentColor',
			'stroke-width': '1.9',
			'stroke-linejoin': 'round',
		});
		badge.appendChild(svg);
		return;
	}

	if (brand === 'ps') {
		// Minimal PlayStation Plus cross
		const svg = makeSvg(doc, px);
		addSvgEl(doc, svg, 'path', {
			d: 'M12 4.5v15M4.5 12h15',
			stroke: 'currentColor',
			'stroke-width': '2.4',
			'stroke-linecap': 'round',
		});
		badge.appendChild(svg);
		return;
	}

	if (brand === 'humble') {
		// Minimal geometric H mark
		const svg = makeSvg(doc, px);
		addSvgEl(doc, svg, 'path', {
			d: 'M6.5 5.5v13M17.5 5.5v13M6.5 12h11',
			stroke: 'currentColor',
			'stroke-width': '2.2',
			'stroke-linecap': 'round',
		});
		badge.appendChild(svg);
		return;
	}

	// Clean 2-letter fallback for any other ITAD subscription name
	const initials = (name || 'S')
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map(w => w[0]?.toUpperCase() ?? '')
		.join('') || 'S';
	badge.createSpan({ cls: 'lr-sub-initials bc-mono', text: initials });
}

/**
 * Deduplicates subscriptions by brand+name (preserving the earliest leaving date if any).
 */
export function normalizeSubscriptions(subs: GameSubscriptionEntry[]): GameSubscriptionEntry[] {
	const byKey = new Map<string, GameSubscriptionEntry>();
	for (const s of subs) {
		const key = `${classifySubscription(s.name)}:${s.name.trim().toLowerCase()}`;
		const prev = byKey.get(key);
		if (!prev) {
			byKey.set(key, s);
			continue;
		}
		const prevMs = prev.leaving ? Date.parse(prev.leaving) : Infinity;
		const curMs = s.leaving ? Date.parse(s.leaving) : Infinity;
		if (Number.isFinite(curMs) && (!Number.isFinite(prevMs) || curMs < prevMs)) {
			byKey.set(key, s);
		}
	}
	return Array.from(byKey.values());
}

/**
 * Renders minimal brand-tinted inline SVG subscription badges (icon + optional red leaving dot + aria-label tooltip).
 * Never sets HTML `title` (Obsidian renders native `aria-label` tooltips cleanly without duplicates).
 */
export function renderSubscriptionBadges(
	parent: HTMLElement,
	subs: GameSubscriptionEntry[],
	opts: { size: 'hero' | 'card' },
): void {
	const items = normalizeSubscriptions(subs);
	if (!items.length) return;
	const iconPx = opts.size === 'hero' ? 13 : 11;
	const now = Date.now();

	for (const sub of items) {
		const brand = classifySubscription(sub.name);
		const leaving = isSubscriptionLeaving(sub, now);
		const badge = parent.createSpan({
			cls: `lr-sub-badge is-${brand} is-${opts.size}${leaving ? ' is-leaving' : ''}`,
			attr: { 'aria-label': formatSubscriptionTooltip(sub, now) },
		});
		appendBrandGlyph(badge, brand, sub.name, iconPx);
	}
}
