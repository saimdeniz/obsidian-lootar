import type LootarPlugin from '../main';
import type { GamePriceRecord } from '../types';
import type { BeaconDrilldownFilter, BeaconRecordShape, BeaconSharedUI, BeaconSpaceShape } from './beaconApiTypes';
import { formatPrice, REGION_CURRENCY_MAP } from '../utils/currencyUtils';
import { formatLeavingDateISO, isSubscriptionLeaving, normalizeSubscriptions, renderSubscriptionBadges } from './SubscriptionIcons';
import { t } from '../i18n';

export interface LootarOverviewParams {
	container: HTMLElement;
	plugin: LootarPlugin;
	space: BeaconSpaceShape;
	spaceRecords: BeaconRecordShape[];
	ui: BeaconSharedUI;
	priceMap: Map<string, GamePriceRecord>;
	onOpenInspector: (filePath: string, poolPaths?: string[]) => void;
	onOpenDeals: (drilldownFilter?: BeaconDrilldownFilter | null) => void;
}

/**
 * Simplified Dedicated Subscriptions Tab for Lootar:
 * - Zero redundant Deals metrics (Deals stays in Deals!).
 * - Uses Curio's exact `.bc-index-strip` / `.bc-index-cell` 5-hue KPI design language (Image 2 parity!).
 * - Urgent Leaving Soon alert + Service breakdown + Searchable subscription catalog grid.
 */
export function renderLootarOverviewView(params: LootarOverviewParams): () => void {
	const { container, plugin, space, spaceRecords, ui, priceMap, onOpenInspector, onOpenDeals } = params;
	const region = plugin.settings.currency || 'TR';
	const currencyCode = REGION_CURRENCY_MAP[region]?.currency || 'USD';
	const now = Date.now();
	const coverKey = space.roles?.coverImage || plugin.settings.drilldownConfig?.imageField || 'image';

	interface SubEntryItem {
		rec: BeaconRecordShape;
		price: GamePriceRecord;
		services: string[];
		leavingDate: string | null;
	}

	const subItems: SubEntryItem[] = [];
	const serviceStats = new Map<string, { name: string; count: number; valueCents: number; leavingCount: number }>();
	let totalCatalogValueCents = 0;

	for (const rec of spaceRecords) {
		const price = priceMap.get(rec.filePath);
		if (!price?.subscriptions?.length) continue;
		const norm = normalizeSubscriptions(price.subscriptions);
		if (!norm.length) continue;
		const names = norm.map(s => s.name);
		const leavingDates = norm
			.filter(s => isSubscriptionLeaving(s, now))
			.map(s => formatLeavingDateISO(s.leaving))
			.filter((d): d is string => Boolean(d))
			.sort();
		subItems.push({ rec, price, services: names, leavingDate: leavingDates[0] ?? null });

		const itemVal = price.initialPrice > 0 ? price.initialPrice : (price.finalPrice > 0 ? price.finalPrice : 0);
		totalCatalogValueCents += itemVal;

		for (const s of norm) {
			let st = serviceStats.get(s.name);
			if (!st) {
				st = { name: s.name, count: 0, valueCents: 0, leavingCount: 0 };
				serviceStats.set(s.name, st);
			}
			st.count++;
			st.valueCents += itemVal;
			if (isSubscriptionLeaving(s, now)) st.leavingCount++;
		}
	}

	const leavingItems = subItems
		.filter(x => x.leavingDate)
		.sort((a, b) => (a.leavingDate ?? '').localeCompare(b.leavingDate ?? ''));
	const servicesSorted = [...serviceStats.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

	let selectedService = '';
	let searchQuery = '';
	let currentPage = 1;
	let searchRaf: number | null = null;
	const observers: IntersectionObserver[] = [];

	const clearObservers = () => {
		for (const obs of observers) obs.disconnect();
		observers.length = 0;
	};

	const wrap = container.createDiv('lr-ov-wrap');

	// ── Editorial Hero Band (Unified 1:1 with Deals & Curio Archive Tabs — Search far-right!) ──
	const band = wrap.createDiv('bc-page-band lr-subs-hero-band');
	const bandL = band.createDiv('bc-page-band-l');
	bandL.createSpan('bc-page-band-bar');
	const titles = bandL.createDiv('bc-page-band-text');
	titles.createEl('h1', { text: t('nav_subscriptions'), cls: 'bc-page-band-title' });
	titles.createDiv({ text: t('ov_subs_catalog'), cls: 'bc-page-band-sub' });
	const bandR = band.createDiv('bc-page-band-r');
	const searchIn = bandR.createEl('input', {
		type: 'text',
		cls: 'bc-input bc-s-202',
		placeholder: t('ov_subs_search_ph'),
	});

	// ── Layer 4: Unified Action Toolbar Band (only shown when 2+ services exist to filter between!) ──
	const svcBtns = new Map<string, HTMLButtonElement>();
	if (servicesSorted.length > 1) {
		const svcBand = wrap.createDiv('bc-action-band bc-fullbleed-band lr-subs-svc-band');
		const svcLeft = svcBand.createDiv('lr-subs-svc-left');
		const allSvcBtn = svcLeft.createEl('button', { type: 'button', cls: 'bc-btn bc-btn-ghost bc-tb-signal-btn lr-subs-svc-pill' });
		allSvcBtn.dataset.active = 'true';
		allSvcBtn.dataset.signal = 'true';
		allSvcBtn.createSpan({ text: t('ov_all_services') });
		svcBtns.set('', allSvcBtn);

		for (const svc of servicesSorted) {
			const btn = svcLeft.createEl('button', { type: 'button', cls: 'bc-btn bc-btn-ghost bc-tb-signal-btn lr-subs-svc-pill' });
			btn.dataset.active = 'false';
			btn.dataset.signal = 'false';
			btn.createSpan({ text: svc.name });
			if (svc.leavingCount > 0) {
				btn.createSpan({ text: `· ${svc.leavingCount}!`, cls: 'lr-ov-svc-warn bc-mono' });
			}
			svcBtns.set(svc.name, btn);
		}

		const svcMeta = svcBand.createDiv('lr-subs-svc-meta bc-mono');
		const valText = totalCatalogValueCents > 0 ? ` · ${formatPrice(totalCatalogValueCents, currencyCode)}` : '';
		svcMeta.setText(`${subItems.length} ${t('nav_subscriptions').toLowerCase()}${valText}`);
	}

	// ── Row 1: Seamless Atmospheric Indigo KPI Band ──
	const kpiBand = wrap.createEl('section', { cls: 'bc-stats-kpi-band bc-fullbleed-band lr-subs-kpi-band' });
	const strip = kpiBand.createDiv('bc-index-strip');
	const addIndexCell = (opts: {
		label: string;
		value: string;
		sub: string;
		hint?: string;
		icon: string;
		hue: string;
		onClick?: () => void;
	}) => {
		const cell = strip.createDiv('bc-index-cell');
		cell.style.setProperty('--ix-accent', opts.hue);
		const top = cell.createDiv('bc-index-label-row');
		const tg = top.createDiv('bc-index-title-group');
		tg.createSpan({ text: opts.label, cls: 'bc-index-label' });
		ui.createIcon(top, opts.icon, 13, 'bc-index-ico');
		const vr = cell.createDiv('bc-index-val-row');
		vr.createDiv({ text: opts.value, cls: 'bc-index-value' });
		const sr = cell.createDiv('bc-index-sub bc-mono');
		sr.createSpan({ text: opts.sub, cls: 'bc-index-sub-txt' });
		if (opts.hint) sr.createSpan({ text: opts.hint, cls: 'bc-index-drill-hint' });
		if (opts.onClick) {
			cell.classList.add('is-clickable');
			cell.onclick = opts.onClick;
		}
	};

	addIndexCell({
		label: t('ov_kpi_in_subs'),
		value: String(subItems.length),
		sub: 'lootar.inSub · Count',
		hint: `${t('nav_deals')} →`,
		icon: 'sparkles',
		hue: 'var(--bc-hue-3)',
		onClick: () => onOpenDeals({
			rules: [{ id: 'sub-all', property: 'lootar.inSub', operator: 'is', value: 'true' }],
			label: t('nav_subscriptions'),
		}),
	});
	addIndexCell({
		label: t('ov_kpi_catalog_val'),
		value: formatPrice(totalCatalogValueCents, currencyCode),
		sub: t('ov_kpi_catalog_sub'),
		icon: 'wallet',
		hue: 'var(--bc-hue-1)',
	});
	addIndexCell({
		label: t('st_sub_leaving'),
		value: String(leavingItems.length),
		sub: 'lootar.subLeaving',
		hint: leavingItems.length > 0 ? `${t('nav_deals')} →` : undefined,
		icon: 'alert-triangle',
		hue: 'var(--bc-hue-5)',
		onClick: leavingItems.length > 0
			? () => onOpenDeals({
				rules: [{ id: 'sub-leave', property: 'lootar.subLeaving', operator: 'is', value: 'true' }],
				label: t('st_sub_leaving'),
			})
			: undefined,
	});
	addIndexCell({
		label: t('ov_services_lbl'),
		value: String(servicesSorted.length),
		sub: servicesSorted.slice(0, 2).map(s => s.name).join(' · ') || '—',
		icon: 'layers',
		hue: 'var(--bc-hue-4)',
	});

	// ── Row 2: Urgent Leaving Soon Alert (only if games are leaving!) ──
	if (leavingItems.length > 0) {
		const box = wrap.createDiv('lr-ov-alert-card is-urgent');
		const h = box.createDiv('lr-ov-alert-head bc-mono');
		const hl = h.createSpan('lr-ov-alert-hl');
		ui.createIcon(hl, 'alert-triangle', 13);
		hl.createSpan({ text: t('ov_leaving_soon') });
		h.createSpan({ text: String(leavingItems.length), cls: 'lr-ov-cnt' });
		const list = box.createDiv('lr-ov-alert-list');
		const pool = leavingItems.map(r => r.rec.filePath);
		for (const row of leavingItems.slice(0, 8)) {
			const btn = list.createEl('button', { type: 'button', cls: 'lr-ov-alert-row' });
			btn.createSpan({ text: row.rec.title, cls: 'lr-ov-alert-title' });
			btn.createSpan({ text: row.leavingDate ?? '!', cls: 'lr-ov-alert-badge bc-mono' });
			btn.onclick = () => onOpenInspector(row.rec.filePath, pool);
		}
	}

	// ── Row 3: Filterable Subscription Catalog ──
	if (!subItems.length) {
		wrap.createDiv({ text: t('ov_subs_empty'), cls: 'lr-ov-empty bc-mono' });
		return () => {};
	}

	const subSec = wrap.createDiv('lr-ov-sub-sec');
	const gridHost = subSec.createDiv();

	const renderSubCard = (item: SubEntryItem, pool: string[]): HTMLElement => {
		const card = createEl('article', { cls: 'lr-ov-game-card' });
		card.onclick = () => onOpenInspector(item.rec.filePath, pool);

		const media = card.createDiv('lr-ov-game-media');
		const rawCover = item.rec.fields[coverKey] ?? item.price.image;
		let src = '';
		if (typeof rawCover === 'string' && rawCover.trim()) {
			const clean = rawCover.trim().replace(/^!\[\[|^\[\[|\]\]$/g, '').split('|')[0].trim();
			if (/^https?:\/\//i.test(clean)) {
				src = clean;
			} else {
				const linked = plugin.app.metadataCache.getFirstLinkpathDest(clean, item.rec.filePath)
					?? plugin.app.vault.getAbstractFileByPath(clean);
				if (linked && 'extension' in linked) {
					src = plugin.app.vault.getResourcePath(linked as import('obsidian').TFile);
				}
			}
		}
		if (!src) src = item.price.image || '';
		if (src) {
			media.createEl('img', { attr: { src, alt: item.rec.title, loading: 'lazy', decoding: 'async' } });
		} else {
			media.createDiv({ text: item.rec.title.slice(0, 2).toUpperCase(), cls: 'lr-ov-game-ph bc-display' });
		}
		if (item.price.subscriptions?.length) {
			const badgeHost = media.createDiv('lr-ov-sub-badges');
			renderSubscriptionBadges(badgeHost, item.price.subscriptions, { size: 'card' });
		}

		const body = card.createDiv('lr-ov-game-body');
		body.createDiv({ text: item.rec.title, cls: 'lr-ov-game-title', attr: { title: item.rec.title } });
		const meta = body.createDiv('lr-ov-game-meta bc-mono');
		if (item.leavingDate) {
			meta.createSpan({ text: `${t('st_sub_leaving')}: ${item.leavingDate}`, cls: 'lr-ov-leaving-txt' });
		} else if (item.price.initialPrice > 0) {
			meta.createSpan({ text: formatPrice(item.price.initialPrice, currencyCode) });
		} else {
			meta.createSpan({ text: item.services[0] ?? '' });
		}
		return card;
	};

	const renderGrid = () => {
		clearObservers();
		gridHost.empty();
		const q = searchQuery.trim().toLowerCase();
		const visible = subItems.filter(item => {
			if (selectedService && !item.services.includes(selectedService)) return false;
			if (q && !item.rec.title.toLowerCase().includes(q)) return false;
			return true;
		});

		if (!visible.length) {
			gridHost.createDiv({ text: t('empty_filtered'), cls: 'lr-ov-empty bc-mono' });
			return;
		}

		const pool = visible.map(x => x.rec.filePath);
		const grid = gridHost.createDiv('lr-ov-sub-grid');
		const pagCfg = ui.getListPaginationConfig?.() ?? { mode: 'scroll', pageSize: 48 };
		const usePagination = pagCfg.mode === 'pagination' && Boolean(ui.renderPaginationBar);
		const pageSize = Math.max(12, pagCfg.pageSize || 48);
		const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
		if (currentPage > totalPages) currentPage = totalPages;

		if (usePagination) {
			const start = (currentPage - 1) * pageSize;
			const end = Math.min(visible.length, start + pageSize);
			const frag = createFragment();
			for (let i = start; i < end; i++) frag.appendChild(renderSubCard(visible[i], pool));
			grid.appendChild(frag);
			if (totalPages > 1) {
				ui.renderPaginationBar?.({
					parent: gridHost,
					currentPage,
					totalItems: visible.length,
					pageSize,
					onPageChange: (nextPage) => {
						currentPage = nextPage;
						renderGrid();
						const ws = container.closest('.bc-workspace');
						if (ws) ws.scrollTop = 0;
					},
				});
			}
		} else if (ui.attachBatchLoader) {
			ui.attachBatchLoader({
				parent: gridHost,
				total: visible.length,
				batchSize: 48,
				rootMargin: '420px',
				registerObserver: (obs) => observers.push(obs),
				onRenderBatch: (start, end) => {
					const frag = createFragment();
					for (let i = start; i < end; i++) frag.appendChild(renderSubCard(visible[i], pool));
					grid.appendChild(frag);
				},
			});
		} else {
			const frag = createFragment();
			for (const item of visible) frag.appendChild(renderSubCard(item, pool));
			grid.appendChild(frag);
		}
	};

	for (const [key, btn] of svcBtns.entries()) {
		btn.onclick = () => {
			selectedService = key;
			currentPage = 1;
			for (const [k, b] of svcBtns.entries()) {
				const on = String(k === selectedService);
				b.dataset.active = on;
				b.dataset.signal = on;
			}
			renderGrid();
		};
	}

	searchIn.addEventListener('input', () => {
		searchQuery = searchIn.value;
		currentPage = 1;
		if (searchRaf !== null) window.cancelAnimationFrame(searchRaf);
		searchRaf = window.requestAnimationFrame(() => {
			searchRaf = null;
			renderGrid();
		});
	});

	renderGrid();
	return () => {
		clearObservers();
		if (searchRaf !== null) {
			window.cancelAnimationFrame(searchRaf);
			searchRaf = null;
		}
	};
}
