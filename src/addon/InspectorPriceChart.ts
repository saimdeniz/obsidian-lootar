import type { App } from 'obsidian';
import type { GamePriceRecord, SteamRadarPluginSettings } from '../types';
import type { ITADHistoryPoint, ITADPriceFetcher } from '../core/ITADPriceFetcher';
import { formatPrice, REGION_CURRENCY_MAP } from '../utils/currencyUtils';
import { getItadApiSecret } from '../utils/securityUtils';
import { t } from '../i18n';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Pure-SVG ITAD historical step-line price chart rendered natively with Beacon `--bc-*` tokens.
 */
export async function renderInspectorPriceChart(params: {
	app: App;
	mount: HTMLElement;
	record: GamePriceRecord;
	settings: SteamRadarPluginSettings;
	itadFetcher: ITADPriceFetcher;
	isStale: () => boolean;
}): Promise<void> {
	const { app, mount, record, settings, itadFetcher, isStale } = params;
	const apiKey = getItadApiSecret(app, settings);
	if (!apiKey) {
		mount.createDiv({ text: t('insp_history_no_key'), cls: 'bc-mono lr-chart-msg' });
		return;
	}
	mount.createDiv({ text: t('insp_history_loading'), cls: 'bc-mono lr-chart-msg' });

	const region = REGION_CURRENCY_MAP[settings.currency || 'TR'] ?? REGION_CURRENCY_MAP['TR'];
	const basePrice = record.initialPrice > 0 ? record.initialPrice : record.finalPrice;
	const res = await itadFetcher.fetchGameSteamHistory(
		record.steamId,
		apiKey,
		region.itadCountry || 'TR',
		basePrice > 0 ? basePrice : undefined,
		region.currency || 'USD',
	);

	if (isStale() || !mount.isConnected) return;
	mount.empty();

	const rawPts: ITADHistoryPoint[] = [...(res?.historyPoints ?? [])];
	if (rawPts.length >= 1) {
		const last = rawPts[rawPts.length - 1];
		const now = Date.now();
		if (now - last.timestamp > 24 * 60 * 60 * 1000) {
			const curCents = record.finalPrice > 0 ? record.finalPrice : last.price;
			const curCut = record.finalPrice > 0 ? record.discountPercent : last.cut;
			rawPts.push({
				timestamp: now,
				dateStr: new Date(now).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }),
				price: curCents,
				cut: curCut,
				formatted: formatPrice(curCents, record.currency),
			});
		}
	}

	if (rawPts.length < 2) {
		mount.createDiv({ text: t('insp_history_empty'), cls: 'bc-mono lr-chart-msg' });
		return;
	}

	const sampled = rawPts.length > 60
		? rawPts.filter((_, i) => i === 0 || i === rawPts.length - 1 || i % Math.ceil(rawPts.length / 58) === 0)
		: rawPts;

	const W = 372, H = 104, px = 6, pyTop = 14, pyBot = 10;
	const prices = sampled.map(p => p.price);
	const atlCents = res?.allTimeLow?.price ?? record.historicalLowPrice ?? Math.min(...prices);
	const maxV = Math.max(...prices, basePrice || 0) * 1.08;
	const minV = Math.min(...prices, atlCents) * 0.85;
	const span = Math.max(100, maxV - minV);

	const minTs = sampled[0].timestamp;
	const maxTs = sampled[sampled.length - 1].timestamp;
	const tsSpan = Math.max(1, maxTs - minTs);

	const xAt = (pt: ITADHistoryPoint, idx: number) =>
		maxTs > minTs
			? px + ((pt.timestamp - minTs) / tsSpan) * (W - px * 2)
			: px + (idx / (sampled.length - 1)) * (W - px * 2);
	const yAt = (v: number) => H - pyBot - ((v - minV) / span) * (H - pyTop - pyBot);

	const svg = document.createElementNS(SVG_NS, 'svg');
	svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
	svg.setAttribute('width', '100%');
	svg.setAttribute('height', String(H));
	svg.style.display = 'block';

	const atlY = yAt(atlCents);
	const line = document.createElementNS(SVG_NS, 'line');
	line.setAttribute('x1', String(px));
	line.setAttribute('y1', atlY.toFixed(1));
	line.setAttribute('x2', String(W - px));
	line.setAttribute('y2', atlY.toFixed(1));
	line.setAttribute('stroke', 'var(--bc-accent)');
	line.setAttribute('stroke-width', '1');
	line.setAttribute('stroke-dasharray', '3 3');
	line.setAttribute('opacity', '0.55');
	svg.appendChild(line);

	const atlText = document.createElementNS(SVG_NS, 'text');
	atlText.setAttribute('x', String(W - px));
	atlText.setAttribute('y', String(Math.max(10, atlY - 4)));
	atlText.setAttribute('text-anchor', 'end');
	atlText.setAttribute('fill', 'var(--bc-accent)');
	atlText.setAttribute('font-size', '10');
	atlText.setAttribute('font-family', 'var(--bc-font-mono)');
	atlText.textContent = `${t('atl_badge')} ${formatPrice(atlCents, record.currency)}`;
	svg.appendChild(atlText);

	const ptsXY = sampled.map((p, i) => ({ x: xAt(p, i), y: yAt(p.price), p }));
	const stepCmds: string[] = [`M ${ptsXY[0].x.toFixed(1)},${ptsXY[0].y.toFixed(1)}`];
	for (let i = 1; i < ptsXY.length; i++) {
		stepCmds.push(`H ${ptsXY[i].x.toFixed(1)}`);
		stepCmds.push(`V ${ptsXY[i].y.toFixed(1)}`);
	}
	const stepD = stepCmds.join(' ');
	const areaD = `${stepD} L ${ptsXY[ptsXY.length - 1].x.toFixed(1)},${H - pyBot} L ${ptsXY[0].x.toFixed(1)},${H - pyBot} Z`;

	const area = document.createElementNS(SVG_NS, 'path');
	area.setAttribute('d', areaD);
	area.setAttribute('fill', 'var(--bc-accent)');
	area.setAttribute('opacity', '0.11');
	svg.appendChild(area);

	const path = document.createElementNS(SVG_NS, 'path');
	path.setAttribute('d', stepD);
	path.setAttribute('fill', 'none');
	path.setAttribute('stroke', 'var(--bc-accent)');
	path.setAttribute('stroke-width', '1.6');
	svg.appendChild(path);

	ptsXY.forEach(({ x, y, p }, i) => {
		const isLast = i === ptsXY.length - 1;
		const c = document.createElementNS(SVG_NS, 'circle');
		c.setAttribute('cx', x.toFixed(1));
		c.setAttribute('cy', y.toFixed(1));
		c.setAttribute('r', isLast ? '3' : '2');
		c.setAttribute('fill', isLast ? 'var(--bc-accent)' : 'var(--bc-panel-solid)');
		c.setAttribute('stroke', 'var(--bc-accent)');
		c.setAttribute('stroke-width', '1.3');
		const tip = document.createElementNS(SVG_NS, 'title');
		tip.textContent = `${p.dateStr}: ${p.formatted}${p.cut > 0 ? ` (-${p.cut}%)` : ''}`;
		c.appendChild(tip);
		svg.appendChild(c);
	});

	mount.appendChild(svg);

	const foot = mount.createDiv('bc-mono lr-chart-foot');
	foot.createSpan({ text: sampled[0].dateStr });
	foot.createSpan({ text: sampled[sampled.length - 1].dateStr });
}
