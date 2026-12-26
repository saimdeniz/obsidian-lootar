import { Notice, SecretComponent } from 'obsidian';
import type LootarPlugin from '../main';
import type { TabFilterRule } from '../types';
import type { CurioSharedUI, CurioSpaceShape } from './curioApiTypes';
import { REGION_CURRENCY_MAP } from '../utils/currencyUtils';
import { getItadApiSecret } from '../utils/securityUtils';
import { renderLootarCardStudioTab, resolveCardBadgeSlots } from './LootarCardStudioTab';
import { t } from '../i18n';

type LootarSettingsSubTab = 'general' | 'card_studio';

let activeSubTab: LootarSettingsSubTab = 'general';
let filtersExpandedState = false;

const FILTER_OPS: { value: TabFilterRule['operator']; labelKey: Parameters<typeof t>[0] }[] = [
	{ value: 'is', labelKey: 'op_is' },
	{ value: 'is_not', labelKey: 'op_is_not' },
	{ value: 'contains', labelKey: 'op_contains' },
	{ value: 'does_not_contain', labelKey: 'op_does_not_contain' },
	{ value: 'is_empty', labelKey: 'op_is_empty' },
	{ value: 'is_not_empty', labelKey: 'op_is_not_empty' },
];

function renderSectionHead(ui: CurioSharedUI, parent: HTMLElement, title: string, desc?: string): void {
	if (ui.settings?.createSectionHead) {
		ui.settings.createSectionHead(parent, title, desc);
		return;
	}
	const head = parent.createDiv('bc-trakt-sec-head');
	const left = head.createDiv('bc-trakt-sec-head-l');
	left.createDiv({ text: title, cls: 'bc-trakt-sec-title' });
	if (desc) left.createDiv({ text: desc, cls: 'bc-trakt-sec-desc' });
}

function renderGroup(ui: CurioSharedUI, parent: HTMLElement): HTMLElement {
	return ui.settings?.createGroup ? ui.settings.createGroup(parent) : parent.createDiv('bc-trakt-group');
}

function renderSettingRow(opts: {
	parent: HTMLElement;
	ui: CurioSharedUI;
	icon: string;
	title: string;
	desc?: string;
	activeIcon?: boolean;
	withSubpanel?: boolean;
}): { root: HTMLElement; row: HTMLElement; titleEl: HTMLElement; ctrl: HTMLElement; subpanel: HTMLElement | null } {
	if (opts.ui.settings?.createRow) {
		return opts.ui.settings.createRow({
			parent: opts.parent,
			icon: opts.icon,
			title: opts.title,
			desc: opts.desc,
			activeIcon: opts.activeIcon,
			withSubpanel: opts.withSubpanel,
		});
	}
	const root = opts.withSubpanel ? opts.parent.createDiv('bc-trakt-row-wrap') : opts.parent;
	const row = root.createDiv('bc-trakt-row');
	const left = row.createDiv('bc-trakt-row-l');
	const tile = left.createSpan('bc-trakt-icon-tile');
	tile.dataset.active = String(Boolean(opts.activeIcon));
	opts.ui.createIcon(tile, opts.icon, 15);
	const copy = left.createDiv('bc-trakt-row-copy');
	const titleEl = copy.createDiv({ text: opts.title, cls: 'bc-trakt-row-title' });
	if (opts.desc) copy.createDiv({ text: opts.desc, cls: 'bc-trakt-row-desc' });
	const ctrl = row.createDiv('bc-trakt-row-ctrl');
	const subpanel = opts.withSubpanel ? root.createDiv('bc-trakt-subpanel') : null;
	return { root: opts.withSubpanel ? root : row, row, titleEl, ctrl, subpanel };
}

/**
 * Lootar Settings Panel inside Curio's `Settings -> Addons -> Lootar`:
 * - 2 flat underline sub-tabs matching Curio's `.bc-space-utabs`: `General & Sync` | `Card Studio`
 * - `General & Sync`: 3 calm `.bc-trakt-group` cards with `--bc-accent` icon tiles (zero empty gaps)
 * - `Card Studio`: 2-column `.bc-cs-studio-layout` with 4-corner DnD and sticky 0ms Live Preview
 */
export function renderLootarSettingsPanel(params: {
	container: HTMLElement;
	plugin: LootarPlugin;
	ui: CurioSharedUI;
	spaces: CurioSpaceShape[];
	linkedSpaceIds: string[];
}): void {
	const { container, plugin, ui, spaces, linkedSpaceIds } = params;
	const { app, settings } = plugin;

	// Keep Lootar's sync folder automatically synced to the first linked folder Space
	const linkedSpace = spaces.find(s => linkedSpaceIds.includes(s.id) && s.source?.mode === 'folder' && s.source.value);
	if (linkedSpace?.source?.value && settings.folderPath !== linkedSpace.source.value) {
		settings.folderPath = linkedSpace.source.value;
		plugin.scanner.invalidateCache();
		void plugin.saveSettings();
	}

	const redraw = () => {
		container.empty();
		const root = container.createDiv('lr-settings-root');

		// ── Flat Underline Sub-Tab Strip (Curio Addon API v2) ──────────────────
		const rulesCount = settings.syncFilterRules?.length ?? 0;
		const badgesCount = resolveCardBadgeSlots(settings.cardBadges).length;

		let utabsEl: HTMLElement;
		const tabDefs: { id: LootarSettingsSubTab; label: string; count: string }[] = [
			{ id: 'general', label: t('set_subtab_general'), count: t('set_subtab_rules_cnt', { count: rulesCount }) },
			{ id: 'card_studio', label: t('set_subtab_card_studio'), count: t('set_subtab_badges_cnt', { count: badgesCount }) },
		];

		if (ui.settings?.createSubTabs) {
			utabsEl = ui.settings.createSubTabs<LootarSettingsSubTab>({
				parent: root,
				activeId: activeSubTab,
				tabs: tabDefs,
				cls: 'lr-settings-utabs',
				onChange: (nextId) => {
					if (activeSubTab === nextId) return;
					activeSubTab = nextId;
					redraw();
				},
			});
		} else {
			utabsEl = root.createDiv('bc-space-utabs lr-settings-utabs');
			for (const def of tabDefs) {
				const btn = utabsEl.createEl('button', { type: 'button', cls: 'bc-space-utab' });
				btn.dataset.active = String(activeSubTab === def.id);
				btn.createSpan({ text: def.label });
				btn.createSpan({ text: def.count, cls: 'bc-space-utab-cnt bc-mono' });
				btn.onclick = () => {
					if (activeSubTab === def.id) return;
					activeSubTab = def.id;
					redraw();
				};
			}
		}

		const paneHost = root.createDiv('bc-space-tab-body');

		if (activeSubTab === 'card_studio') {
			renderLootarCardStudioTab({
				parent: paneHost,
				plugin,
				ui,
				onBadgeCountChanged: (cnt) => {
					const cntEls = utabsEl.querySelectorAll<HTMLElement>('.bc-space-utab-cnt');
					cntEls[1]?.setText(t('set_subtab_badges_cnt', { count: cnt }));
				},
			});
			return;
		}

		// ── Sub-Tab 1: General & Sync (3 Grouped Trakt Cards) ──────────────────
		const spaceStatsTabs = linkedSpace?.dashboardTabs ?? spaces.find(s => linkedSpaceIds.includes(s.id))?.dashboardTabs ?? [];

		// Group 1: Integration & Spaces
		renderSectionHead(ui, paneHost, t('set_sec_integration'), t('set_sec_integration_desc'));
		const intGroup = renderGroup(ui, paneHost);
		const statsRow = renderSettingRow({
			parent: intGroup,
			ui,
			icon: 'bar-chart-2',
			activeIcon: Boolean(settings.linkedStatsTabId),
			title: t('set_linked_stats_tab'),
			desc: t('set_linked_stats_tab_desc'),
		});
		ui.createDropdown({
			parent: statsRow.ctrl,
			mono: true,
			align: 'right',
			value: settings.linkedStatsTabId ?? '',
			options: [
				{ value: '', label: t('none') },
				...spaceStatsTabs.map(tab => ({ value: tab.id, label: tab.name })),
			],
			onChange: async (tabId) => {
				settings.linkedStatsTabId = tabId || undefined;
				await plugin.saveSettings();
				plugin.notifyCurio();
			},
		});

		// Group 2: Pricing & Provider
		renderSectionHead(ui, paneHost, t('set_sec_pricing'), t('set_sec_pricing_desc'));
		const priceGroup = renderGroup(ui, paneHost);

		// 2a. Price Provider
		const provRow = renderSettingRow({
			parent: priceGroup,
			ui,
			icon: 'globe',
			activeIcon: true,
			title: t('set_provider'),
			desc: t('set_provider_desc'),
		});
		ui.createSegmented<'itad' | 'steam'>({
			parent: provRow.ctrl,
			value: settings.priceSource === 'steam' ? 'steam' : 'itad',
			options: [
				{ value: 'itad', label: 'ITAD API' },
				{ value: 'steam', label: 'Steam' },
			],
			onChange: async (v) => {
				settings.priceSource = v;
				await plugin.saveSettings();
			},
		});

		// 2b. ITAD API Key
		const keyRow = renderSettingRow({
			parent: priceGroup,
			ui,
			icon: 'key',
			activeIcon: Boolean(settings.itadApiKeySecretId || settings.itadApiKey),
			title: t('set_itad_key'),
			desc: t('set_itad_key_desc'),
		});
		let usedSecret = false;
		try {
			if (typeof SecretComponent === 'function') {
				const host = keyRow.ctrl.createDiv('lr-secret-host bc-secret-host');
				const comp = new SecretComponent(app, host);
				comp.setValue(settings.itadApiKeySecretId ?? '').onChange(async (secretId: string | null) => {
					settings.itadApiKeySecretId = secretId ?? '';
					await plugin.saveSettings();
				});
				usedSecret = true;
			}
		} catch {
			usedSecret = false;
		}
		if (!usedSecret) {
			const inp = keyRow.ctrl.createEl('input', {
				type: 'password',
				cls: 'bc-input bc-mono lr-key-input',
				placeholder: t('set_itad_ph'),
				value: settings.itadApiKey ?? '',
			});
			inp.onchange = async () => {
				settings.itadApiKey = inp.value.trim();
				await plugin.saveSettings();
			};
		}

		const testBtn = keyRow.ctrl.createEl('button', { type: 'button', text: t('set_itad_test'), cls: 'bc-btn' });
		testBtn.onclick = async () => {
			const key = getItadApiSecret(app, settings);
			if (!key) {
				new Notice(t('insp_history_no_key'));
				return;
			}
			testBtn.disabled = true;
			testBtn.setText(t('set_itad_testing'));
			const res = await plugin.itadFetcher.testApiKey(key);
			testBtn.disabled = false;
			testBtn.setText(t('set_itad_test'));
			new Notice(`Lootar: ${res.message}`);
		};

		// 2c. Region & Currency
		const regRow = renderSettingRow({
			parent: priceGroup,
			ui,
			icon: 'coins',
			activeIcon: true,
			title: t('set_region'),
			desc: t('set_region_desc'),
		});
		ui.createDropdown({
			parent: regRow.ctrl,
			mono: true,
			searchable: true,
			align: 'right',
			value: settings.currency || 'TR',
			options: Object.entries(REGION_CURRENCY_MAP).map(([code, info]) => ({
				value: code,
				label: `${code} (${info.label})`,
			})),
			onChange: async (code) => {
				settings.currency = code;
				await plugin.saveSettings();
				plugin.notifyCurio();
			},
		});

		// 2d. Auto-Refresh Interval
		const autoRow = renderSettingRow({
			parent: priceGroup,
			ui,
			icon: 'refresh-cw',
			activeIcon: (settings.autoRefreshIntervalHours ?? 0) > 0,
			title: t('set_auto_sync'),
			desc: t('set_auto_sync_desc'),
		});
		ui.createDropdown({
			parent: autoRow.ctrl,
			mono: true,
			align: 'right',
			value: String(settings.autoRefreshIntervalHours ?? 6),
			options: [
				{ value: '0', label: t('set_auto_manual') },
				{ value: '2', label: t('set_auto_hours', { n: 2 }) },
				{ value: '6', label: t('set_auto_hours', { n: 6 }) },
				{ value: '12', label: t('set_auto_hours', { n: 12 }) },
				{ value: '24', label: t('set_auto_hours', { n: 24 }) },
			],
			onChange: async (val) => {
				settings.autoRefreshIntervalHours = Number(val);
				await plugin.saveSettings();
				plugin.rescheduleAutoSync();
			},
		});

		// Group 3: Sync Rules & Cache
		renderSectionHead(ui, paneHost, t('set_sec_sync_cache'), t('set_sec_sync_cache_desc'));
		const syncGroup = renderGroup(ui, paneHost);

		// 3a. Expandable Sync Filter Rules Row
		const rules = settings.syncFilterRules ?? [];
		const rulesRow = renderSettingRow({
			parent: syncGroup,
			ui,
			icon: 'filter',
			activeIcon: rules.length > 0,
			title: t('set_sync_rules_title'),
			desc: t('set_sync_filters_desc'),
			withSubpanel: true,
		});
		rulesRow.titleEl.createSpan({
			text: t('set_sync_rules_active', { count: rules.length }),
			cls: 'bc-set-pill bc-mono bc-addon-inline-pill',
		});

		const expandBtn = rulesRow.ctrl.createEl('button', {
			type: 'button',
			cls: 'bc-btn bc-btn-ghost bc-trakt-expand-btn',
			attr: { 'aria-expanded': String(filtersExpandedState) },
		});
		ui.createIcon(expandBtn, filtersExpandedState ? 'chevron-down' : 'chevron-right', 14);
		expandBtn.onclick = () => {
			filtersExpandedState = !filtersExpandedState;
			redraw();
		};

		const rulesSubpanel = rulesRow.subpanel!;
		rulesSubpanel.classList.toggle('bc-hidden', !filtersExpandedState);

		if (filtersExpandedState) {
			const rulesBox = rulesSubpanel.createDiv('lr-rules-box');
			const scanned = plugin.scanner.scanGameNotes(
				linkedSpace?.roles?.coverImage || settings.drilldownConfig?.imageField || 'image',
				linkedSpace?.source?.value || settings.folderPath || '',
			);
			const propOpts = scanned.discoveredKeys.length
				? scanned.discoveredKeys
				: ['ownership', 'released', 'played', 'status', 'priority'];

			const valueSuggestions = new Map<string, string[]>();
			const getSuggestionsForField = (fieldKey: string): string[] => {
				if (!fieldKey) return [];
				const cached = valueSuggestions.get(fieldKey);
				if (cached) return cached;
				const counts = new Map<string, number>();
				for (const g of scanned.games) {
					const raw = g.customMetadata?.[fieldKey];
					if (raw === null || raw === undefined) continue;
					const vals = Array.isArray(raw) ? raw : [raw];
					for (const item of vals) {
						const str = String(item).trim();
						if (str) counts.set(str, (counts.get(str) ?? 0) + 1);
					}
				}
				const sorted = Array.from(counts.entries())
					.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
					.slice(0, 100)
					.map(([v]) => v);
				valueSuggestions.set(fieldKey, sorted);
				return sorted;
			};

			if (!rules.length) {
				rulesBox.createDiv({ text: t('filter_none'), cls: 'bc-mono lr-rules-empty' });
			}

			rules.forEach((rule, idx) => {
				const row = rulesBox.createDiv('lr-rule-row');
				ui.createDropdown({
					parent: row,
					mono: true,
					searchable: true,
					fullWidth: true,
					value: rule.field || propOpts[0],
					options: Array.from(new Set([...propOpts, rule.field].filter(Boolean))).map(k => ({ value: k, label: k })),
					onChange: async (f) => {
						rule.field = f;
						await plugin.saveSettings();
						redraw();
					},
				});

				ui.createDropdown({
					parent: row,
					mono: true,
					fullWidth: true,
					value: rule.operator,
					options: FILTER_OPS.map(o => ({ value: o.value, label: t(o.labelKey) })),
					onChange: async (op) => {
						rule.operator = op;
						await plugin.saveSettings();
						redraw();
					},
				});

				if (rule.operator !== 'is_empty' && rule.operator !== 'is_not_empty') {
					const valInp = row.createEl('input', {
						type: 'text',
						cls: 'bc-input bc-mono lr-rule-val-in',
						placeholder: t('filter_val_ph'),
						value: rule.value ?? '',
					});
					valInp.onchange = async () => {
						rule.value = valInp.value;
						await plugin.saveSettings();
					};
					ui.attachSuggester?.({
						input: valInp,
						getCandidates: () => getSuggestionsForField(rule.field || propOpts[0] || ''),
						onSelect: async (val) => {
							valInp.value = val;
							rule.value = val;
							await plugin.saveSettings();
						},
						cacheCandidates: true,
					});
				} else {
					row.createDiv();
				}

				const delBtn = row.createEl('button', { type: 'button', cls: 'bc-btn bc-btn-ghost bc-btn-icon' });
				ui.createIcon(delBtn, 'x', 12);
				delBtn.onclick = async () => {
					settings.syncFilterRules.splice(idx, 1);
					await plugin.saveSettings();
					redraw();
				};
			});

			const addRuleBtn = rulesBox.createEl('button', {
				type: 'button',
				text: t('filter_add'),
				cls: 'bc-btn bc-mono lr-rule-add-btn',
			});
			addRuleBtn.onclick = async () => {
				if (!settings.syncFilterRules) settings.syncFilterRules = [];
				settings.syncFilterRules.push({
					id: `rule-${Date.now().toString(36)}`,
					field: propOpts[0] ?? 'ownership',
					operator: 'is',
					value: '',
				});
				await plugin.saveSettings();
				redraw();
			};
		}

		// 3b. Cache & Fallback
		const cachedCount = plugin.priceCache.getAll().length;
		const maintRow = renderSettingRow({
			parent: syncGroup,
			ui,
			icon: 'database',
			activeIcon: cachedCount > 0,
			title: t('set_maintenance'),
			desc: t('set_cache_count_desc', { count: cachedCount }),
		});
		const missBtn = maintRow.ctrl.createEl('button', { type: 'button', text: t('set_sync_missing'), cls: 'bc-btn' });
		missBtn.onclick = () => { void plugin.syncMissingPricesViaSteam(); };
		const clrBtn = maintRow.ctrl.createEl('button', { type: 'button', text: t('set_clear_cache'), cls: 'bc-btn bc-btn-danger' });
		clrBtn.onclick = () => { void plugin.clearPriceCache(); };
	};

	redraw();
}
