import { TFile } from 'obsidian';
import type LootarPlugin from '../main';
import { DEFAULT_CARD_BADGES, type GamePriceRecord, type GameSubscriptionEntry } from '../types';
import type {
	CurioDrilldownFilter,
	CurioKpiStripCell,
	CurioRecordShape,
	CurioSharedUI,
	CurioSpaceShape,
} from './curioApiTypes';
import { formatPrice, REGION_CURRENCY_MAP } from '../utils/currencyUtils';
import {
	formatLeavingDateISO,
	isSubscriptionLeaving,
	normalizeSubscriptions,
	parseLeavingDate,
} from './SubscriptionIcons';
import { renderLootarCoverOverlays } from './LootarCoverOverlays';
import { t } from '../i18n';

export interface LootarOverviewParams {
	container: HTMLElement;
	plugin: LootarPlugin;
	space: CurioSpaceShape;
	spaceRecords: CurioRecordShape[];
	ui: CurioSharedUI;
	priceMap: Map<string, GamePriceRecord>;
	onOpenInspector: (filePath: string, poolPaths?: string[]) => void;
	onOpenDeals: (drilldownFilter?: CurioDrilldownFilter | null) => void;
}

function formatLeavingPill(rawLeaving: string | null, nowMs: number): { label: string; urgent: boolean } {
	const d = parseLeavingDate(rawLeaving);
	if (!d) return { label: rawLeaving ?? '!', urgent: true };
	const diffDays = Math.ceil((d.getTime() - nowMs) / (24 * 60 * 60 * 1000));
	const shortDate = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
	if (diffDays <= 0) {
		return { label: `${shortDate} · ${t('leaving_today')}`, urgent: true };
	}
	return {
		label: t('leaving_countdown', { date: shortDate, days: diffDays }),
		urgent: diffDays <= 14,
	};
}

/**
 * Dedicated Subscriptions Tab for Lootar powered by Curio Addon API v2:
 * - Unified Editorial Hero Band + Curio `220×34px` Search (`api.ui.renderPageHeroBand`, `api.ui.utilBar.createSearch`)
 * - Service filter bar with integrated `Leaving Soon` toggle pill & synced KPI click-to-filter
 * - Shared Curio KPI Strip (`api.ui.renderKpiStrip`)
 * - Searchable & filterable Subscription catalog (leaving-soon items pinned first with countdown pill)
 */
export function renderLootarOverviewView(params: LootarOverviewParams): () => void {
	const { container, plugin, space, spaceRecords, ui, priceMap, onOpenInspector, onOpenDeals } = params;
	const region = plugin.settings.currency || 'TR';
	const currencyCode = REGION_CURRENCY_MAP[region]?.currency || 'USD';
	const now = Date.now();
	const coverKey = space.roles?.coverImage || plugin.settings.drilldownConfig?.imageField || 'image';
	const badges = { ...DEFAULT_CARD_BADGES, ...plugin.settings.cardBadges };

	interface SubEntryItem {
		rec: CurioRecordShape;
		price: GamePriceRecord;
		services: string[];
		leavingSubs: GameSubscriptionEntry[];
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
		const leavingSubs = norm.filter(s => isSubscriptionLeaving(s, now));
		const leavingDates = leavingSubs
			.map(s => formatLeavingDateISO(s.leaving))
			.filter((d): d is string => Boolean(d))
			.sort();
		subItems.push({
			rec,
			price,
			services: names,
			leavingSubs,
			leavingDate: leavingDates[0] ?? null,
		});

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

	// Pin leaving-soon titles to the front (soonest departure first), then preserve catalog order
	subItems.sort((a, b) => {
		if (a.leavingDate && !b.leavingDate) return -1;
		if (!a.leavingDate && b.leavingDate) return 1;
		if (a.leavingDate && b.leavingDate) {
			const cmp = a.leavingDate.localeCompare(b.leavingDate);
			if (cmp !== 0) return cmp;
		}
		return a.rec.title.localeCompare(b.rec.title);
	});

	const leavingItems = subItems.filter(x => x.leavingDate);
	const servicesSorted = [...serviceStats.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

	let selectedService = '';
	let onlyLeaving = false;
	let searchQuery = '';
	let currentPage = 1;
	let fallbackSearchRaf: number | null = null;
	const cleanups: (() => void)[] = [];
	const observers: { disconnect(): void }[] = [];

	const clearObservers = () => {
		for (const obs of observers) obs.disconnect();
		observers.length = 0;
	};

	const resolveCoverSrc = (item: SubEntryItem): string => {
		const rawCover = item.rec.fields[coverKey];
		if (rawCover !== undefined && rawCover !== null) {
			if (ui.media?.resolveImageSrc) {
				const resolved = ui.media.resolveImageSrc(rawCover);
				if (resolved) return resolved;
			}
			if (typeof rawCover === 'string' && rawCover.trim()) {
				const clean = rawCover.trim().replace(/^!\[\[|^\[\[|\]\]$/g, '').split('|')[0].trim();
				if (/^https?:\/\//i.test(clean)) return clean;
				const linked = plugin.app.metadataCache.getFirstLinkpathDest(clean, item.rec.filePath)
					?? plugin.app.vault.getAbstractFileByPath(clean);
				if (linked instanceof TFile) {
					return plugin.app.vault.getResourcePath(linked);
				}
			}
		}
		if (typeof item.price.image === 'string') {
			const safeImg = item.price.image.trim();
			if (/^https?:\/\//i.test(safeImg)) return safeImg;
		}
		return '';
	};

	let renderGridFn: () => void = () => {};

	const wrap = container.createDiv('bc-addon-page lr-ov-wrap');

	// ── Editorial Hero Band + Unified Curio 220×34px Search ──
	const mountHeroSearch = (rightEl: HTMLElement) => {
		if (!subItems.length) return;
		if (ui.utilBar?.createSearch) {
			ui.utilBar.createSearch({
				parent: rightEl,
				placeholder: t('ov_subs_search_ph'),
				value: searchQuery,
				debounceMs: 0,
				onInput: (val) => {
					searchQuery = val;
					currentPage = 1;
					renderGridFn();
				},
				registerCleanup: (fn) => cleanups.push(fn),
			});
			return;
		}
		const fallbackInput = rightEl.createEl('input', {
			type: 'text',
			cls: 'bc-input bc-util-search',
			placeholder: t('ov_subs_search_ph'),
		});
		fallbackInput.addEventListener('input', () => {
			searchQuery = fallbackInput.value;
			currentPage = 1;
			if (fallbackSearchRaf !== null) window.cancelAnimationFrame(fallbackSearchRaf);
			fallbackSearchRaf = window.requestAnimationFrame(() => {
				fallbackSearchRaf = null;
				renderGridFn();
			});
		});
		fallbackInput.addEventListener('keydown', (e: KeyboardEvent) => {
			if (e.key !== 'Escape' || !fallbackInput.value) return;
			e.preventDefault();
			e.stopPropagation();
			fallbackInput.value = '';
			searchQuery = '';
			currentPage = 1;
			renderGridFn();
		});
	};

	if (ui.renderPageHeroBand) {
		ui.renderPageHeroBand({
			parent: wrap,
			title: t('nav_subscriptions'),
			subtitle: t('ov_subs_catalog'),
			renderRight: subItems.length > 0 ? mountHeroSearch : undefined,
		});
	} else {
		const band = wrap.createDiv('bc-page-band');
		const bandL = band.createDiv('bc-page-band-l');
		bandL.createSpan('bc-page-band-bar');
		const titles = bandL.createDiv('bc-page-band-text');
		titles.createEl('h1', { text: t('nav_subscriptions'), cls: 'bc-page-band-title' });
		titles.createDiv({ text: t('ov_subs_catalog'), cls: 'bc-page-band-sub' });
		if (subItems.length > 0) {
			const bandR = band.createDiv('bc-page-band-r');
			mountHeroSearch(bandR);
		}
	}

	// ── Unified Service & Leaving Soon Filter Band ──
	const svcBtns = new Map<string, HTMLButtonElement>();
	let leavingFilterBtn: HTMLButtonElement | null = null;
	let syncLeavingUi: () => void = () => {};

	if (servicesSorted.length > 1 || leavingItems.length > 0) {
		const svcBand = wrap.createDiv('bc-action-band bc-fullbleed-band lr-subs-svc-band');
		const svcLeft = svcBand.createDiv('lr-subs-svc-left');

		if (servicesSorted.length > 1) {
			const allSvcBtn = svcLeft.createEl('button', { type: 'button', cls: 'bc-btn bc-btn-ghost lr-subs-svc-pill' });
			allSvcBtn.dataset.active = 'true';
			allSvcBtn.dataset.signal = 'true';
			allSvcBtn.createSpan({ text: t('ov_all_services') });
			svcBtns.set('', allSvcBtn);

			for (const svc of servicesSorted) {
				const btn = svcLeft.createEl('button', { type: 'button', cls: 'bc-btn bc-btn-ghost lr-subs-svc-pill' });
				btn.dataset.active = 'false';
				btn.dataset.signal = 'false';
				btn.createSpan({ text: svc.name });
				svcBtns.set(svc.name, btn);
			}
		}

		if (leavingItems.length > 0) {
			if (servicesSorted.length > 1) {
				svcLeft.createSpan('lr-subs-svc-sep');
			}
			leavingFilterBtn = svcLeft.createEl('button', {
				type: 'button',
				cls: 'bc-btn bc-btn-ghost lr-subs-svc-pill lr-subs-leaving-pill',
			});
			leavingFilterBtn.dataset.active = 'false';
			ui.createIcon(leavingFilterBtn, 'alert-triangle', 12);
			leavingFilterBtn.createSpan({ text: t('st_sub_leaving') });
			leavingFilterBtn.createSpan({ text: String(leavingItems.length), cls: 'lr-subs-leaving-cnt bc-mono' });
		}

		const svcMeta = svcBand.createDiv('lr-subs-svc-meta bc-mono');
		const valText = totalCatalogValueCents > 0 ? ` · ${formatPrice(totalCatalogValueCents, currencyCode)}` : '';
		svcMeta.setText(`${subItems.length} ${t('nav_subscriptions').toLowerCase()}${valText}`);
	}

	const toggleLeavingFilter = () => {
		if (!leavingItems.length) return;
		onlyLeaving = !onlyLeaving;
		currentPage = 1;
		syncLeavingUi();
		renderGridFn();
	};

	// ── Row 1: Shared Curio KPI Strip (`api.ui.renderKpiStrip`) ──
	const kpiCells: CurioKpiStripCell[] = [
		{
			label: t('ov_kpi_in_subs'),
			value: String(subItems.length),
			sub: 'lootar.inSub · Count',
			hint: `${t('nav_deals')} →`,
			icon: 'sparkles',
			accentVar: 'var(--bc-hue-3)',
			onClick: () => onOpenDeals({
				rules: [{ id: 'sub-all', property: 'lootar.inSub', operator: 'is', value: 'true' }],
				label: t('nav_subscriptions'),
			}),
		},
		{
			label: t('ov_kpi_catalog_val'),
			value: formatPrice(totalCatalogValueCents, currencyCode),
			sub: t('ov_kpi_catalog_sub'),
			icon: 'wallet',
			accentVar: 'var(--bc-hue-1)',
		},
		{
			label: t('st_sub_leaving'),
			value: String(leavingItems.length),
			sub: leavingItems.length > 0 ? formatLeavingPill(leavingItems[0].leavingDate, now).label : 'lootar.subLeaving',
			icon: 'alert-triangle',
			accentVar: 'var(--bc-hue-5)',
			onClick: leavingItems.length > 0 ? toggleLeavingFilter : undefined,
		},
		{
			label: t('ov_services_lbl'),
			value: String(servicesSorted.length),
			sub: servicesSorted.slice(0, 2).map(s => s.name).join(' · ') || '—',
			icon: 'layers',
			accentVar: 'var(--bc-hue-4)',
		},
	];

	if (ui.renderKpiStrip) {
		ui.renderKpiStrip({
			parent: wrap,
			cells: kpiCells,
			cls: 'lr-subs-kpi-band',
		});
	} else {
		const kpiBand = wrap.createEl('section', { cls: 'bc-stats-kpi-band bc-fullbleed-band lr-subs-kpi-band' });
		const strip = kpiBand.createDiv('bc-index-strip');
		for (const c of kpiCells) {
			const cell = strip.createDiv('bc-index-cell');
			if (c.accentVar) cell.style.setProperty('--ix-accent', c.accentVar);
			const top = cell.createDiv('bc-index-label-row');
			const tg = top.createDiv('bc-index-title-group');
			tg.createSpan({ text: c.label, cls: 'bc-index-label' });
			if (c.icon) ui.createIcon(top, c.icon, 13, 'bc-index-ico');
			const vr = cell.createDiv('bc-index-val-row');
			vr.createDiv({ text: c.value, cls: 'bc-index-value' });
			const sr = cell.createDiv('bc-index-sub bc-mono');
			if (c.sub) sr.createSpan({ text: c.sub, cls: 'bc-index-sub-txt' });
			if (c.hint) sr.createSpan({ text: c.hint, cls: 'bc-index-drill-hint' });
			if (c.onClick) {
				cell.classList.add('is-clickable');
				cell.onclick = c.onClick;
			}
		}
	}

	// ── Row 2: Filterable Subscription Catalog ──
	if (!subItems.length) {
		if (ui.renderEmptyState) {
			ui.renderEmptyState({
				parent: wrap,
				icon: 'sparkles',
				title: t('nav_subscriptions'),
				description: t('ov_subs_empty'),
			});
		} else {
			wrap.createDiv({ text: t('ov_subs_empty'), cls: 'lr-ov-empty bc-mono' });
		}
		return () => {
			for (const fn of cleanups) fn();
		};
	}

	const subSec = wrap.createDiv('lr-ov-sub-sec');
	const gridHost = subSec.createDiv();

	const renderSubCard = (item: SubEntryItem, pool: string[]): HTMLElement => {
		const card = createEl('article', { cls: 'lr-ov-game-card' });
		card.onclick = () => onOpenInspector(item.rec.filePath, pool);

		const media = card.createDiv('lr-ov-game-media');
		const src = resolveCoverSrc(item);
		if (src) {
			const img = media.createEl('img', { attr: { alt: item.rec.title } });
			img.loading = 'lazy';
			img.decoding = 'async';
			img.src = src;
		} else {
			media.createDiv({ text: item.rec.title.slice(0, 2).toUpperCase(), cls: 'lr-ov-game-ph bc-display' });
		}
		if (badges.showCurioCoverBadges) {
			ui.renderCoverStudioOverlays?.(media, item.rec, space);
		}
		renderLootarCoverOverlays({
			mediaEl: media,
			record: item.price,
			config: badges,
			targetPrices: plugin.settings.targetPrices,
			mode: 'subscriptions',
			ui,
		});

		const body = card.createDiv('lr-ov-game-body');
		body.createDiv({ text: item.rec.title, cls: 'lr-ov-game-title', attr: { 'aria-label': item.rec.title } });
		const meta = body.createDiv('lr-ov-game-meta bc-mono');
		if (item.leavingDate) {
			const pillInfo = formatLeavingPill(item.leavingDate, now);
			meta.createSpan({
				text: pillInfo.label,
				cls: `lr-leaving-pill bc-mono${pillInfo.urgent ? ' is-urgent' : ''}`,
			});
		} else if (badges.price && item.price.initialPrice > 0) {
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
			if (onlyLeaving && !item.leavingDate) return false;
			if (selectedService && !item.services.includes(selectedService)) return false;
			if (q && !item.rec.title.toLowerCase().includes(q)) return false;
			return true;
		});

		if (!visible.length) {
			if (ui.renderEmptyState) {
				ui.renderEmptyState({
					parent: gridHost,
					icon: 'search',
					title: t('empty_filtered'),
				});
			} else {
				gridHost.createDiv({ text: t('empty_filtered'), cls: 'lr-ov-empty bc-mono' });
			}
			return;
		}

		const pool = visible.map(x => x.rec.filePath);
		const pagCfg = ui.getListPaginationConfig?.() ?? { mode: 'scroll', pageSize: 48 };
		const usePagination = pagCfg.mode === 'pagination' && Boolean(ui.renderPaginationBar);
		const pageSize = Math.max(12, pagCfg.pageSize || 48);
		const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
		if (currentPage > totalPages) currentPage = totalPages;

		if (usePagination) {
			const grid = gridHost.createDiv('lr-ov-sub-grid');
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
		} else if (ui.renderVirtualPosterGrid) {
			ui.renderVirtualPosterGrid({
				parent: gridHost,
				items: visible,
				cardMinWidth: 144,
				gapPx: 12,
				aspectRatio: 1.5,
				extraRowHeight: 54,
				heightGroup: 'lr-sub-card-row',
				stageClass: 'bc-virt-cards-stage lr-ov-sub-stage',
				rowClass: 'lr-ov-sub-row',
				getItemKey: (item) => item.rec.filePath,
				renderItem: (item) => renderSubCard(item, pool),
				registerObserver: (obs) => observers.push(obs),
			});
		} else if (ui.attachBatchLoader) {
			const grid = gridHost.createDiv('lr-ov-sub-grid');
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
			const grid = gridHost.createDiv('lr-ov-sub-grid');
			const frag = createFragment();
			for (const item of visible) frag.appendChild(renderSubCard(item, pool));
			grid.appendChild(frag);
		}
	};

	renderGridFn = renderGrid;

	const leavingKpiCell = wrap.querySelectorAll<HTMLElement>('.lr-subs-kpi-band .bc-index-cell')[2] ?? null;
	syncLeavingUi = () => {
		const onStr = String(onlyLeaving);
		if (leavingFilterBtn) {
			leavingFilterBtn.dataset.active = onStr;
			leavingFilterBtn.dataset.signal = onStr;
		}
		if (leavingKpiCell) {
			leavingKpiCell.dataset.active = onStr;
		}
	};

	if (leavingFilterBtn) {
		leavingFilterBtn.onclick = toggleLeavingFilter;
	}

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

	renderGrid();
	return () => {
		clearObservers();
		for (const fn of cleanups) fn();
		if (fallbackSearchRaf !== null) {
			window.cancelAnimationFrame(fallbackSearchRaf);
			fallbackSearchRaf = null;
		}
	};
}
