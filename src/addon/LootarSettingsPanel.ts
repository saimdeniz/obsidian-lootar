import { Notice, SecretComponent } from 'obsidian';
import type LootarPlugin from '../main';
import type { TabFilterRule } from '../types';
import type { BeaconSharedUI, BeaconSpaceShape } from './beaconApiTypes';
import { REGION_CURRENCY_MAP } from '../utils/currencyUtils';
import { getItadApiSecret } from '../utils/securityUtils';
import { t } from '../i18n';

const FILTER_OPS: { value: TabFilterRule['operator']; labelKey: Parameters<typeof t>[0] }[] = [
	{ value: 'is', labelKey: 'op_is' },
	{ value: 'is_not', labelKey: 'op_is_not' },
	{ value: 'contains', labelKey: 'op_contains' },
	{ value: 'does_not_contain', labelKey: 'op_does_not_contain' },
	{ value: 'is_empty', labelKey: 'op_is_empty' },
	{ value: 'is_not_empty', labelKey: 'op_is_not_empty' },
];

/**
 * Clean, single-panel Settings body rendered inside Beacon's `Settings -> Addons -> Lootar`.
 * - No redundant Games Folder (automatically uses Beacon's Linked Spaces!)
 * - No redundant Pricing & HLTB tab (Beacon Space propertyFormats handles duration display!)
 * - Collapsible Sync Filter Rules accordion matching Beacon `Spaces -> Extra Source Filters`.
 */
export function renderLootarSettingsPanel(params: {
	container: HTMLElement;
	plugin: LootarPlugin;
	ui: BeaconSharedUI;
	spaces: BeaconSpaceShape[];
	linkedSpaceIds: string[];
}): void {
	const { container, plugin, ui, spaces, linkedSpaceIds } = params;
	const { app, settings } = plugin;
	let filtersExpanded = false;

	// Keep Lootar's sync folder automatically synced to the first linked folder Space
	const linkedSpace = spaces.find(s => linkedSpaceIds.includes(s.id) && s.source?.mode === 'folder' && s.source.value);
	if (linkedSpace?.source?.value && settings.folderPath !== linkedSpace.source.value) {
		settings.folderPath = linkedSpace.source.value;
		plugin.scanner.invalidateCache();
		void plugin.saveSettings();
	}

	const addRow = (parent: HTMLElement, title: string, desc: string): HTMLElement => {
		const row = parent.createDiv('lr-set-row');
		const left = row.createDiv('lr-set-row-l');
		left.createDiv({ text: title, cls: 'lr-set-row-t' });
		if (desc) left.createDiv({ text: desc, cls: 'lr-set-row-d' });
		return row.createDiv('lr-set-row-r');
	};

	const redraw = () => {
		container.empty();
		const body = container.createDiv('lr-set-body');

		// 1. Price Provider
		const provR = addRow(body, t('set_provider'), t('set_provider_desc'));
		ui.createSegmented<'itad' | 'steam'>({
			parent: provR,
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

		// 2. ITAD API Key (Obsidian SecretStorage + Test Key)
		const keyR = addRow(body, t('set_itad_key'), t('set_itad_key_desc'));
		let usedSecret = false;
		try {
			if (typeof SecretComponent === 'function') {
				const host = keyR.createDiv('lr-secret-host bc-secret-host');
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
			const inp = keyR.createEl('input', {
				type: 'password',
				cls: 'bc-input bc-mono',
				placeholder: t('set_itad_ph'),
				value: settings.itadApiKey ?? '',
			});
			inp.style.width = '180px';
			inp.onchange = async () => {
				settings.itadApiKey = inp.value.trim();
				await plugin.saveSettings();
			};
		}

		const testBtn = keyR.createEl('button', { type: 'button', text: t('set_itad_test'), cls: 'bc-btn' });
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

		// 3. Region & Currency
		const regR = addRow(body, t('set_region'), t('set_region_desc'));
		ui.createDropdown({
			parent: regR,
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
				plugin.notifyBeacon();
			},
		});

		// 4. Auto-Refresh Interval
		const autoR = addRow(body, t('set_auto_sync'), t('set_auto_sync_desc'));
		ui.createDropdown({
			parent: autoR,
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

		// 4b. Optional Linked Curio Stats Tab (zero hardcoding — picks from Linked Space's actual Stats tabs!)
		const spaceStatsTabs = linkedSpace?.dashboardTabs ?? spaces.find(s => linkedSpaceIds.includes(s.id))?.dashboardTabs ?? [];
		if (spaceStatsTabs.length > 0) {
			const statsR = addRow(body, t('set_linked_stats_tab'), t('set_linked_stats_tab_desc'));
			ui.createDropdown({
				parent: statsR,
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
					plugin.notifyBeacon();
				},
			});
		}

		// 5. Collapsible Sync Filter Rules Accordion (Matches Spaces -> Extra Source Filters!)
		const rules = settings.syncFilterRules ?? [];
		const rulesSec = body.createDiv('lr-rules-sec');
		const accBtn = rulesSec.createEl('button', {
			type: 'button',
			cls: 'lr-acc-btn',
			attr: { 'aria-expanded': String(filtersExpanded) },
		});
		const accLeft = accBtn.createDiv('lr-acc-l');
		accLeft.createDiv({
			text: t('set_sync_filters_btn', { count: rules.length }),
			cls: 'bc-mono lr-acc-title',
		});
		accLeft.createDiv({ text: t('set_sync_filters_desc'), cls: 'lr-set-row-d' });
		ui.createIcon(accBtn, filtersExpanded ? 'chevron-down' : 'chevron-right', 13);
		accBtn.onclick = () => {
			filtersExpanded = !filtersExpanded;
			redraw();
		};

		if (filtersExpanded) {
			const rulesBox = rulesSec.createDiv('lr-rules-box');
			const scanned = plugin.scanner.scanGameNotes(
				linkedSpace?.roles?.coverImage || settings.drilldownConfig?.imageField || 'image',
				linkedSpace?.source?.value || settings.folderPath || '',
			);
			const propOpts = scanned.discoveredKeys.length
				? scanned.discoveredKeys
				: ['ownership', 'released', 'played', 'status', 'priority'];

			// Build frequency-sorted value suggestions per property from the Linked Space's scanned notes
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
				rulesBox.createDiv({ text: t('filter_none'), cls: 'bc-mono' })
					.style.cssText = 'font-size:11px;color:var(--bc-ink-faint);';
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
						cls: 'bc-input bc-mono',
						placeholder: t('filter_val_ph'),
						value: rule.value ?? '',
					});
					valInp.style.width = '100%';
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
				cls: 'bc-btn bc-mono',
			});
			addRuleBtn.style.cssText = 'height:24px;min-height:24px;font-size:11px;align-self:flex-start;margin-top:4px;';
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

		// 6. Cache & Fallback
		const maintR = addRow(body, t('set_maintenance'), '');
		const missBtn = maintR.createEl('button', { type: 'button', text: t('set_sync_missing'), cls: 'bc-btn' });
		missBtn.onclick = () => { void plugin.syncMissingPricesViaSteam(); };
		const clrBtn = maintR.createEl('button', { type: 'button', text: t('set_clear_cache'), cls: 'bc-btn bc-btn-danger' });
		clrBtn.onclick = () => { void plugin.clearPriceCache(); };
	};

	redraw();
}
