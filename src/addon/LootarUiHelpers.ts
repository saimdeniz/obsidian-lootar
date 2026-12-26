import type { CurioSettingsRowHandle, CurioSharedUI } from './curioApiTypes';

export interface LootarSettingRowOptions {
	parent: HTMLElement;
	ui: CurioSharedUI;
	icon: string;
	title: string;
	desc?: string;
	activeIcon?: boolean;
	withSubpanel?: boolean;
	disabled?: boolean;
}

/**
 * Shared Curio v2 settings section header with single clean fallback for older Curio builds.
 */
export function createLootarSectionHead(
	ui: CurioSharedUI,
	parent: HTMLElement,
	title: string,
	desc?: string,
): { head: HTMLElement; right: HTMLElement } {
	if (ui.settings?.createSectionHead) {
		return ui.settings.createSectionHead(parent, title, desc);
	}
	const head = parent.createDiv('bc-trakt-sec-head');
	const left = head.createDiv('bc-trakt-sec-head-l');
	left.createDiv({ text: title, cls: 'bc-trakt-sec-title' });
	if (desc) left.createDiv({ text: desc, cls: 'bc-trakt-sec-desc' });
	const right = head.createDiv('bc-trakt-sec-head-r');
	return { head, right };
}

/**
 * Shared Curio v2 grouped settings container card.
 */
export function createLootarGroupBox(
	ui: CurioSharedUI,
	parent: HTMLElement,
	opts?: { padded?: boolean; cls?: string },
): HTMLElement {
	if (ui.settings?.createGroup) {
		return ui.settings.createGroup(parent, opts);
	}
	const classes = ['bc-trakt-group'];
	if (opts?.padded) classes.push('bc-trakt-group-pad');
	if (opts?.cls) classes.push(opts.cls);
	return parent.createDiv(classes.join(' '));
}

/**
 * Shared Curio v2 settings row with accent icon tile and optional collapsible subpanel.
 */
export function createLootarSettingRow(opts: LootarSettingRowOptions): CurioSettingsRowHandle {
	if (opts.ui.settings?.createRow) {
		return opts.ui.settings.createRow({
			parent: opts.parent,
			icon: opts.icon,
			title: opts.title,
			desc: opts.desc,
			activeIcon: opts.activeIcon,
			withSubpanel: opts.withSubpanel,
			disabled: opts.disabled,
		});
	}
	const root = opts.withSubpanel ? opts.parent.createDiv('bc-trakt-row-wrap') : opts.parent;
	const row = root.createDiv('bc-trakt-row');
	if (opts.disabled) (opts.withSubpanel ? root : row).classList.add('is-disabled');
	const left = row.createDiv('bc-trakt-row-l');
	const iconTile = left.createSpan('bc-trakt-icon-tile');
	iconTile.dataset.active = String(Boolean(opts.activeIcon));
	opts.ui.createIcon(iconTile, opts.icon, 15);
	const copy = left.createDiv('bc-trakt-row-copy');
	const titleEl = copy.createDiv({ text: opts.title, cls: 'bc-trakt-row-title' });
	if (opts.desc) copy.createDiv({ text: opts.desc, cls: 'bc-trakt-row-desc' });
	const ctrl = row.createDiv('bc-trakt-row-ctrl');
	const subpanel = opts.withSubpanel ? root.createDiv('bc-trakt-subpanel') : null;
	return {
		root: opts.withSubpanel ? root : row,
		row,
		iconTile,
		copy,
		titleEl,
		ctrl,
		subpanel,
	};
}

/**
 * Shared Curio v2 flat underline sub-tab bar.
 */
export function createLootarSubTabs<T extends string = string>(
	ui: CurioSharedUI,
	opts: {
		parent: HTMLElement;
		activeId: T;
		tabs: { id: T; label: string; count?: string }[];
		onChange: (id: T) => void;
		cls?: string;
	},
): HTMLElement {
	if (ui.settings?.createSubTabs) {
		return ui.settings.createSubTabs<T>(opts);
	}
	const bar = opts.parent.createDiv(opts.cls ? `bc-space-utabs ${opts.cls}` : 'bc-space-utabs');
	for (const def of opts.tabs) {
		const btn = bar.createEl('button', { type: 'button', cls: 'bc-space-utab' });
		btn.dataset.active = String(opts.activeId === def.id);
		btn.createSpan({ text: def.label });
		if (def.count) {
			btn.createSpan({ text: def.count, cls: 'bc-space-utab-cnt bc-mono' });
		}
		btn.onclick = () => {
			if (opts.activeId === def.id) return;
			opts.onChange(def.id);
		};
	}
	return bar;
}

/** Checks whether a custom visual color string requests a transparent badge background. */
export function isTransparentColor(color: string | undefined | null): boolean {
	return typeof color === 'string' && color.trim().toLowerCase() === 'transparent';
}

/** Picks dark or light ink with strong contrast against a 6-digit hex fill color. */
export function contrastInkForHex(hex: string): string {
	const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
	if (!m) return '#ffffff';
	const n = parseInt(m[1], 16);
	const r = (n >> 16) & 255;
	const g = (n >> 8) & 255;
	const b = n & 255;
	return (0.299 * r + 0.587 * g + 0.114 * b) > 158 ? '#111114' : '#ffffff';
}

/** Resolves a vault path or web URL for custom badge logos via Curio's media API. */
export function resolveVisualImageSrc(raw: string | undefined, ui?: CurioSharedUI): string | null {
	const trimmed = (raw ?? '').trim();
	if (!trimmed) return null;
	if (ui?.media?.resolveImageSrc) {
		const resolved = ui.media.resolveImageSrc(trimmed);
		if (resolved) return resolved;
	}
	if (/^https?:\/\//i.test(trimmed)) return trimmed;
	return null;
}
