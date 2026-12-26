import type { LocaleCode, LootarVisualStyle } from '../types';

export type CurioVisualStyle = LootarVisualStyle;

export interface CurioPageHeroBandOptions {
	parent: HTMLElement;
	title: string;
	subtitle?: string;
	accentColor?: string;
	pillAction?: { label: string; icon?: string; accent?: boolean; onClick: () => void };
	metrics?: { value: string; label: string; accent?: boolean }[];
	renderRight?: (rightEl: HTMLElement) => void;
}

export interface CurioUtilMenuItem<T extends string = string> {
	value: T;
	label: string;
	icon?: string;
	meta?: string;
	active?: boolean;
	disabled?: boolean;
}

export interface CurioUtilBarAPI {
	createRow: (parent: HTMLElement, extraCls?: string) => HTMLElement;
	createSearch: (opts: {
		parent: HTMLElement;
		placeholder: string;
		value: string;
		ariaLabel?: string;
		cls?: string;
		debounceMs?: number;
		onInput: (value: string) => void;
		registerCleanup?: (cleanup: () => void) => void;
	}) => HTMLInputElement;
	createButton: (opts: {
		parent: HTMLElement;
		icon: string;
		label: string;
		tooltip?: string;
		active?: boolean;
		accent?: boolean;
		pressed?: boolean;
		hasMenu?: boolean;
		cls?: string;
		onClick?: (e: MouseEvent, handle: unknown) => void;
	}) => {
		el: HTMLButtonElement;
		iconEl: HTMLElement;
		setIcon: (icon: string) => void;
		setTooltip: (tooltip: string, ariaLabel?: string) => void;
		setActive: (active: boolean) => void;
		setOpen: (open: boolean) => void;
		setPressed: (pressed: boolean) => void;
	};
	createMenuButton: <T extends string = string>(opts: {
		parent: HTMLElement;
		key: string;
		icon: string;
		label: string;
		menuTitle?: string;
		options: readonly CurioUtilMenuItem<T>[] | (() => readonly CurioUtilMenuItem<T>[]);
		getValue?: () => T;
		defaultValue?: T;
		accent?: boolean;
		align?: 'left' | 'right' | 'center';
		width?: string;
		mono?: boolean;
		cls?: string;
		onSelect: (value: T) => void;
	}) => { el: HTMLButtonElement; sync: () => void };
	openMenu: <T extends string = string>(opts: {
		host: HTMLElement;
		key: string;
		title?: string;
		items: readonly CurioUtilMenuItem<T>[];
		selectedValue?: T;
		align?: 'left' | 'right' | 'center';
		width?: string;
		mono?: boolean;
		onSelect: (value: T) => void;
		onOpenChange?: (open: boolean) => void;
	}) => { close: () => void } | null;
}

export interface CurioKpiStripCell {
	label: string;
	value: string;
	sub?: string;
	hint?: string;
	icon?: string;
	accentVar?: string;
	onClick?: () => void;
}

export interface CurioCalloutOptions {
	parent: HTMLElement;
	tone?: 'info' | 'warn' | 'danger' | 'accent';
	icon?: string;
	title: string;
	count?: number | string;
	subtitle?: string;
	cls?: string;
}

export interface CurioEmptyStateOptions {
	parent: HTMLElement;
	icon?: string;
	title: string;
	description?: string;
	actionLabel?: string;
	onAction?: () => void;
}

export interface CurioSettingsRowHandle {
	root: HTMLElement;
	row: HTMLElement;
	iconTile: HTMLElement;
	copy: HTMLElement;
	titleEl: HTMLElement;
	ctrl: HTMLElement;
	subpanel: HTMLElement | null;
}

export interface CurioSettingsAPI {
	createSectionHead: (parent: HTMLElement, title: string, desc?: string) => { head: HTMLElement; right: HTMLElement };
	createGroup: (parent: HTMLElement, opts?: { padded?: boolean; cls?: string }) => HTMLElement;
	createRow: (opts: {
		parent: HTMLElement;
		icon: string;
		activeIcon?: boolean;
		title: string;
		desc?: string;
		anchor?: string;
		withSubpanel?: boolean;
		disabled?: boolean;
	}) => CurioSettingsRowHandle;
	createSubTabs: <T extends string = string>(opts: {
		parent: HTMLElement;
		activeId: T;
		tabs: { id: T; label: string; count?: string }[];
		onChange: (id: T) => void;
		cls?: string;
	}) => HTMLElement;
}

export interface CurioVisualsAPI {
	renderIconPicker: (opts: { parent: HTMLElement; value: string; onSelect: (iconId: string) => void }) => void;
	renderVisualStylePicker: (opts: {
		parent: HTMLElement;
		style: CurioVisualStyle;
		defaultColor?: string;
		onChange: (next: CurioVisualStyle) => void;
	}) => void;
	renderValueVisualsEditor: (opts: {
		parent: HTMLElement;
		items: {
			key: string;
			label: string;
			count?: number;
			defaultColor?: string;
			fallbackGlyph?: (el: HTMLElement) => void;
		}[];
		styles: Record<string, CurioVisualStyle>;
		allowHide?: boolean;
		allowCustomAdd?: boolean;
		filterPlaceholder?: string;
		onChange: (key: string, next: CurioVisualStyle | null) => void;
		onAddCustom?: (key: string) => void;
	}) => void;
	renderStyledBadge: (
		parent: HTMLElement,
		opts: {
			style?: CurioVisualStyle;
			label?: string;
			fallbackGlyph?: (el: HTMLElement) => void;
			cls?: string;
			size?: 'xs' | 'sm' | 'md';
		},
	) => HTMLElement;
}

export interface CurioMediaAPI {
	resolveImageSrc: (raw: unknown) => string | null;
	openImageUploader: (onUploaded: (vaultPath: string) => void | Promise<void>) => void;
}

export interface CurioPopoverOptions {
	host: HTMLElement;
	key?: string;
	align?: 'left' | 'right' | 'center';
	width?: string;
	maxHeight?: number;
	onClose?: () => void;
}

export interface CurioPopoverHandle {
	el: HTMLElement;
	close: () => void;
}

export interface CurioEditorialModalOptions {
	studioRoot: HTMLElement;
	boxClass?: string;
	maxWidth?: string;
	title?: string;
	subtitle?: string;
	titleFontSize?: string;
	headerExtra?: (headEl: HTMLElement) => void;
	showHead?: boolean;
	showEscButton?: boolean;
	ariaLabel?: string;
	closeOnBackdrop?: boolean;
	onClose?: () => void;
}

export interface CurioEditorialModalHandle {
	overlay: HTMLElement;
	box: HTMLElement;
	head: HTMLElement | null;
	titleEl: HTMLElement | null;
	close: () => void;
	onDispose: (fn: () => void) => void;
	isOpen: () => boolean;
}

export interface CurioVirtualListRow {
	key: string;
	estimatedHeight: number;
	heightGroup?: string;
	render: () => HTMLElement;
}

export interface CurioVirtualListOptions {
	parent: HTMLElement;
	rows: CurioVirtualListRow[];
	overscanBefore?: number;
	overscanAfter?: number;
	stageClass?: string;
	stageVars?: Record<string, string>;
	scrollContainer?: HTMLElement | null;
}

export interface CurioVirtualListHandle {
	readonly stage: HTMLElement;
	setRows: (nextRows: CurioVirtualListRow[], preserveScroll?: boolean) => void;
	refresh: () => void;
	disconnect: () => void;
}

export interface CurioVirtualPosterGridOptions<T> {
	parent: HTMLElement;
	items: readonly T[];
	cardMinWidth?: number | (() => number);
	gapPx?: number | ((hostWidth: number) => number);
	getColumns?: (hostWidth: number) => number;
	aspectRatio?: number | (() => number);
	extraRowHeight?: number;
	estimateRowHeight?: number | ((hostWidth: number, cols: number) => number);
	heightGroup?: string;
	stageClass?: string;
	rowClass?: string;
	overscanBefore?: number;
	overscanAfter?: number;
	scrollContainer?: HTMLElement | null;
	getItemKey: (item: T, index: number) => string;
	renderItem: (item: T, index: number, rowEl: HTMLElement) => HTMLElement | void;
	registerObserver?: (obs: { disconnect(): void }) => void;
}

export interface CurioVirtualPosterGridHandle {
	readonly stage: HTMLElement;
	relayout: () => void;
	refresh: () => void;
	disconnect: () => void;
}

export interface CurioCoverSlotShape {
	position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
	property: string;
	mode: 'auto' | 'logo' | 'text' | 'icon_text';
	icon?: string;
	color?: string;
	onlyWhenTrue?: boolean;
}

export interface CurioCoverValueStyleShape {
	icon?: string;
	image?: string;
	color?: string;
	hidden?: boolean;
}

export interface CurioCoverStudioShape {
	slots?: CurioCoverSlotShape[];
	cornerLayouts?: Partial<Record<'top-left' | 'top-right' | 'bottom-left' | 'bottom-right', 'row' | 'column'>>;
	badgeSize?: 'auto' | 'xs' | 'sm' | 'md' | 'lg';
	multiValueStyle?: 'capsule' | 'grid' | 'counter';
	multiValueMax?: number;
	logoMappings?: Record<string, string>;
	valueColors?: Record<string, string>;
	valueStyles?: Record<string, CurioCoverValueStyleShape>;
	progress?: {
		enabled: boolean;
		currentProperty: string;
		totalProperty: string;
		showLabel?: boolean;
	};
}

export interface CurioSpaceShape {
	id: string;
	name: string;
	source?: { mode?: string; value?: string };
	roles?: { coverImage?: string };
	propertyFormats?: Record<string, { mode?: string; display?: string }>;
	dashboardTabs?: { id: string; name: string }[];
	coverStudio?: CurioCoverStudioShape;
}

export interface CurioRecordShape {
	filePath: string;
	basename: string;
	title: string;
	fields: Record<string, unknown>;
}

export interface CurioPropertyDescriptor {
	key: string;
	type: 'text' | 'number' | 'date' | 'boolean' | 'list';
	kind: 'note' | 'file' | 'formula';
}

export interface CurioDrilldownRule {
	id: string;
	property: string;
	operator: string;
	value: string;
}

export interface CurioDrilldownFilter {
	rules: CurioDrilldownRule[];
	label?: string;
}

export interface CurioThemeSnapshot {
	mode: 'dark' | 'light';
	accentHex: string;
	locale: LocaleCode;
}

export interface CurioSharedUI {
	createDropdown: <T extends string = string>(opts: {
		parent: HTMLElement;
		value: T;
		options: { value: T; label: string; meta?: string }[];
		onChange: (val: T) => void;
		fullWidth?: boolean;
		mono?: boolean;
		searchable?: boolean;
		align?: 'left' | 'right';
		placeholder?: string;
	}) => { wrap: HTMLElement; button: HTMLButtonElement };
	createSegmented: <T extends string = string>(opts: {
		parent: HTMLElement;
		value: T;
		options: { value: T; label: string; icon?: string }[];
		onChange: (val: T) => void;
		fullWidth?: boolean;
	}) => HTMLElement;
	createToggle: (opts: {
		parent: HTMLElement;
		checked: boolean;
		onChange: (checked: boolean) => void;
		ariaLabel?: string;
	}) => HTMLElement;
	createSlider: (opts: {
		parent: HTMLElement;
		label: string;
		value: number;
		min: number;
		max: number;
		step?: number;
		formatValue?: (val: number) => string;
		onInput?: (val: number) => void;
		onChange: (val: number) => void;
	}) => HTMLElement;
	createPopover?: (params: CurioPopoverOptions) => CurioPopoverHandle;
	closePopoverForHost?: (host: HTMLElement, key?: string) => boolean;
	createIcon: (parent: HTMLElement, name: string, size?: number, cls?: string) => HTMLElement;
	setButtonContent: (btn: HTMLElement, icon: string, label: string, size?: number) => void;
	attachSuggester?: (opts: {
		input: HTMLInputElement;
		anchor?: HTMLElement;
		getCandidates: () => string[];
		onSelect: (value: string) => void;
		maxItems?: number;
		cacheCandidates?: boolean;
	}) => void;
	renderCollectionView: (opts: {
		container: HTMLElement;
		studioRoot: HTMLElement;
		space: CurioSpaceShape;
		records: CurioRecordShape[];
		schema: CurioPropertyDescriptor[];
		savedViews: unknown[];
		globalFilters?: { logic: 'and' | 'or'; rules: unknown[]; groups?: unknown[] };
		activeViewId?: string;
		onSelectViewId: (viewId: string) => void;
		onSave: () => Promise<void>;
		onOpenInspector: (filePath: string, poolPaths: string[]) => void;
		scopes?: { value: string; label: string }[];
		activeScope?: string;
		onScopeChange?: (scope: string) => void;
		filterVisible?: (records: CurioRecordShape[]) => CurioRecordShape[];
		extraSorts?: { id: string; label: string; compare: (a: CurioRecordShape, b: CurioRecordShape) => number }[];
		activeExtraSortId?: string;
		onExtraSortChange?: (id: string) => void;
		extraMetaText?: (visible: CurioRecordShape[]) => string;
		renderToolbarActions?: (rightEl: HTMLElement, triggerRefresh: () => void) => void;
		mountBelowToolbar?: (hostEl: HTMLElement, triggerRefresh: () => void) => ((visible: CurioRecordShape[]) => void) | void;
		renderCardOverlay?: (mediaEl: HTMLElement, rec: CurioRecordShape) => void;
		isCardHighlighted?: (rec: CurioRecordShape) => boolean;
		renderCardFooter?: (bodyEl: HTMLElement, rec: CurioRecordShape) => void;
		cardFooterHeight?: number;
		showSpaceCoverBadges?: boolean;
		extraTableColumns?: { id: string; label: string; numeric?: boolean; render: (td: HTMLElement, rec: CurioRecordShape) => void }[];
		drilldownFilter?: CurioDrilldownFilter | null;
		onClearDrilldown?: () => void;
		emptyText?: string;
		searchHost?: HTMLElement;
	}) => () => void;
	renderPaginationBar?: (params: {
		parent: HTMLElement;
		currentPage: number;
		totalItems: number;
		pageSize: number;
		onPageChange: (page: number) => void;
	}) => void;
	attachBatchLoader?: (opts: {
		parent: HTMLElement;
		total: number;
		batchSize?: number;
		rootMargin?: string;
		registerObserver: (obs: IntersectionObserver) => void;
		onRenderBatch: (start: number, end: number) => void;
	}) => void;
	getListPaginationConfig?: () => { mode: 'scroll' | 'pagination'; pageSize: number };
	renderCoverStudioOverlays?: (mediaEl: HTMLElement, rec: CurioRecordShape, space: CurioSpaceShape) => void;
	renderPageHeroBand?: (opts: CurioPageHeroBandOptions) => HTMLElement;
	utilBar?: CurioUtilBarAPI;
	renderKpiStrip?: (opts: { parent: HTMLElement; cells: CurioKpiStripCell[]; cls?: string }) => HTMLElement;
	renderCallout?: (opts: CurioCalloutOptions) => { root: HTMLElement; body: HTMLElement };
	renderEmptyState?: (opts: CurioEmptyStateOptions) => HTMLElement;
	settings?: CurioSettingsAPI;
	visuals?: CurioVisualsAPI;
	media?: CurioMediaAPI;
	createModal?: (opts: CurioEditorialModalOptions) => CurioEditorialModalHandle;
	createVirtualList?: (opts: CurioVirtualListOptions) => CurioVirtualListHandle;
	renderVirtualPosterGrid?: <T>(opts: CurioVirtualPosterGridOptions<T>) => CurioVirtualPosterGridHandle;
}

export interface CurioAddonSettingsContext {
	container: HTMLElement;
	ui: CurioSharedUI;
	spaces: CurioSpaceShape[];
	linkedSpaceIds: string[];
	mountLinkedSpaces?: (parent: HTMLElement) => void;
}

export interface CurioPublicAPI {
	readonly version: number;
	readonly ui: CurioSharedUI;
	registerAddon: (manifest: {
		id: string;
		name: string;
		version: string;
		description: string;
		icon?: string;
		getStatusText?: () => string;
		defaultMatchesSpace?: (space: CurioSpaceShape, records: CurioRecordShape[]) => boolean;
		renderSettings?: (ctx: CurioAddonSettingsContext) => (() => void) | void;
	}) => () => void;
	registerSpaceView: (ext: {
		id: string;
		addonId: string;
		addonName: string;
		label: string;
		icon: string;
		subtitle?: string;
		getBadge?: (space: CurioSpaceShape, records: CurioRecordShape[]) => string | null;
		matchesSpace: (space: CurioSpaceShape, records: CurioRecordShape[]) => boolean;
		renderHeaderActions?: (container: HTMLElement, ctx: {
			container: HTMLElement;
			studioRoot: HTMLElement;
			space: CurioSpaceShape;
			records: CurioRecordShape[];
			schema: CurioPropertyDescriptor[];
			ui: CurioSharedUI;
			params?: Record<string, string>;
			drilldownFilter?: CurioDrilldownFilter | null;
			onClearDrilldown: () => void;
			onOpenInspector: (filePath: string, poolPaths?: string[]) => void;
			onOpenAddonSettings: (addonId?: string) => void;
			renderStatsTab?: (container: HTMLElement, dashboardTabId: string) => boolean;
		}) => (() => void) | void;
		renderTopBarActions?: (container: HTMLElement, ctx: {
			container: HTMLElement;
			studioRoot: HTMLElement;
			space: CurioSpaceShape;
			records: CurioRecordShape[];
			schema: CurioPropertyDescriptor[];
			ui: CurioSharedUI;
			params?: Record<string, string>;
			drilldownFilter?: CurioDrilldownFilter | null;
			onClearDrilldown: () => void;
			onOpenInspector: (filePath: string, poolPaths?: string[]) => void;
			onOpenAddonSettings: (addonId?: string) => void;
			renderStatsTab?: (container: HTMLElement, dashboardTabId: string) => boolean;
		}) => (() => void) | void;
		render: (ctx: {
			container: HTMLElement;
			studioRoot: HTMLElement;
			space: CurioSpaceShape;
			records: CurioRecordShape[];
			schema: CurioPropertyDescriptor[];
			ui: CurioSharedUI;
			params?: Record<string, string>;
			drilldownFilter?: CurioDrilldownFilter | null;
			onClearDrilldown: () => void;
			onOpenInspector: (filePath: string, poolPaths?: string[]) => void;
			onOpenAddonSettings: (addonId?: string) => void;
			renderStatsTab?: (container: HTMLElement, dashboardTabId: string) => boolean;
		}) => (() => void) | void;
	}) => () => void;
	registerWidgetType: (ext: {
		id: string;
		addonId: string;
		addonName: string;
		label: string;
		description: string;
		icon: string;
		allowedSpans: (4 | 6 | 8 | 12)[];
		defaultSpan: 4 | 6 | 8 | 12;
		heightTier: 'compact' | 'standard';
		matchesSpace: (space: CurioSpaceShape, records: CurioRecordShape[]) => boolean;
		render: (ctx: {
			container: HTMLElement;
			space: CurioSpaceShape;
			records: CurioRecordShape[];
			onOpenInspector?: (filePath: string) => void;
			onNavigateAddonView?: (addonViewId: string, params?: Record<string, string>) => void;
		}) => void;
	}) => () => void;
	registerIndexMetric: (ext: {
		id: string;
		addonId: string;
		addonName: string;
		label: string;
		description: string;
		icon?: string;
		matchesSpace?: (space: CurioSpaceShape, records: CurioRecordShape[]) => boolean;
		compute: (ctx: { space: CurioSpaceShape; records: CurioRecordShape[] }) => {
			display: string;
			sub?: string;
			accent?: boolean;
		};
		onClick?: (ctx: {
			space: CurioSpaceShape;
			openAddonView: (addonViewId: string, params?: Record<string, string>, drilldownFilter?: CurioDrilldownFilter | null) => void;
		}) => void;
	}) => () => void;
	registerInspectorSection: (ext: {
		id: string;
		addonId: string;
		addonName: string;
		subtitle?: string;
		slot?: 'body' | 'hero';
		matchesRecord: (record: CurioRecordShape, space: CurioSpaceShape) => boolean;
		renderHeaderActions?: (container: HTMLElement, ctx: {
			container: HTMLElement;
			record: CurioRecordShape;
			space: CurioSpaceShape;
			ui: CurioSharedUI;
			onRecordMutated: () => void;
		}) => (() => void) | void;
		render: (ctx: {
			container: HTMLElement;
			record: CurioRecordShape;
			space: CurioSpaceShape;
			ui: CurioSharedUI;
			onRecordMutated: () => void;
		}) => (() => void) | void;
	}) => () => void;
	registerRecordFields: (ext: {
		id: string;
		addonId: string;
		addonName: string;
		fields: { key: string; type: 'text' | 'number' | 'date' | 'boolean' | 'list'; label?: string }[];
		matchesSpace?: (space: CurioSpaceShape, records: CurioRecordShape[]) => boolean;
		resolve: (record: CurioRecordShape, space: CurioSpaceShape) => Record<string, unknown> | null;
	}) => () => void;
	getTheme: () => CurioThemeSnapshot;
	onThemeChange: (cb: (theme: CurioThemeSnapshot) => void) => () => void;
	openAddonView: (addonViewId: string, params?: Record<string, string>, drilldownFilter?: CurioDrilldownFilter | null) => void;
	openAddonSettings: (addonId?: string) => void;
	openStatsTab?: (spaceId: string, dashboardTabId?: string) => void;
	notifyDataChanged: () => void;
}
