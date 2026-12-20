import type { LocaleCode } from '../types';

export interface BeaconSpaceShape {
	id: string;
	name: string;
	source?: { mode?: string; value?: string };
	roles?: { coverImage?: string };
	propertyFormats?: Record<string, { mode?: string; display?: string }>;
	dashboardTabs?: { id: string; name: string }[];
}

export interface BeaconRecordShape {
	filePath: string;
	basename: string;
	title: string;
	fields: Record<string, unknown>;
}

export interface BeaconPropertyDescriptor {
	key: string;
	type: 'text' | 'number' | 'date' | 'boolean' | 'list';
	kind: 'note' | 'file' | 'formula';
}

export interface BeaconDrilldownRule {
	id: string;
	property: string;
	operator: string;
	value: string;
}

export interface BeaconDrilldownFilter {
	rules: BeaconDrilldownRule[];
	label?: string;
}

export interface BeaconThemeSnapshot {
	mode: 'dark' | 'light';
	accentHex: string;
	locale: LocaleCode;
}

export interface BeaconSharedUI {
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
		space: BeaconSpaceShape;
		records: BeaconRecordShape[];
		schema: BeaconPropertyDescriptor[];
		savedViews: unknown[];
		globalFilters?: { logic: 'and' | 'or'; rules: unknown[]; groups?: unknown[] };
		activeViewId?: string;
		onSelectViewId: (viewId: string) => void;
		onSave: () => Promise<void>;
		onOpenInspector: (filePath: string, poolPaths: string[]) => void;
		scopes?: { value: string; label: string }[];
		activeScope?: string;
		onScopeChange?: (scope: string) => void;
		filterVisible?: (records: BeaconRecordShape[]) => BeaconRecordShape[];
		extraSorts?: { id: string; label: string; compare: (a: BeaconRecordShape, b: BeaconRecordShape) => number }[];
		activeExtraSortId?: string;
		onExtraSortChange?: (id: string) => void;
		extraMetaText?: (visible: BeaconRecordShape[]) => string;
		renderToolbarActions?: (rightEl: HTMLElement, triggerRefresh: () => void) => void;
		mountBelowToolbar?: (hostEl: HTMLElement, triggerRefresh: () => void) => ((visible: BeaconRecordShape[]) => void) | void;
		renderCardOverlay?: (mediaEl: HTMLElement, rec: BeaconRecordShape) => void;
		isCardHighlighted?: (rec: BeaconRecordShape) => boolean;
		renderCardFooter?: (bodyEl: HTMLElement, rec: BeaconRecordShape) => void;
		extraTableColumns?: { id: string; label: string; numeric?: boolean; render: (td: HTMLElement, rec: BeaconRecordShape) => void }[];
		drilldownFilter?: BeaconDrilldownFilter | null;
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
}

export interface BeaconPublicAPI {
	readonly version: number;
	readonly ui: BeaconSharedUI;
	registerAddon: (manifest: {
		id: string;
		name: string;
		version: string;
		description: string;
		icon?: string;
		getStatusText?: () => string;
		defaultMatchesSpace?: (space: BeaconSpaceShape, records: BeaconRecordShape[]) => boolean;
		renderSettings?: (ctx: {
			container: HTMLElement;
			ui: BeaconSharedUI;
			spaces: BeaconSpaceShape[];
			linkedSpaceIds: string[];
		}) => (() => void) | void;
	}) => () => void;
	registerSpaceView: (ext: {
		id: string;
		addonId: string;
		addonName: string;
		label: string;
		icon: string;
		subtitle?: string;
		getBadge?: (space: BeaconSpaceShape, records: BeaconRecordShape[]) => string | null;
		matchesSpace: (space: BeaconSpaceShape, records: BeaconRecordShape[]) => boolean;
		renderHeaderActions?: (container: HTMLElement, ctx: {
			container: HTMLElement;
			studioRoot: HTMLElement;
			space: BeaconSpaceShape;
			records: BeaconRecordShape[];
			schema: BeaconPropertyDescriptor[];
			ui: BeaconSharedUI;
			params?: Record<string, string>;
			drilldownFilter?: BeaconDrilldownFilter | null;
			onClearDrilldown: () => void;
			onOpenInspector: (filePath: string, poolPaths?: string[]) => void;
			onOpenAddonSettings: (addonId?: string) => void;
			renderStatsTab?: (container: HTMLElement, dashboardTabId: string) => boolean;
		}) => (() => void) | void;
		renderTopBarActions?: (container: HTMLElement, ctx: {
			container: HTMLElement;
			studioRoot: HTMLElement;
			space: BeaconSpaceShape;
			records: BeaconRecordShape[];
			schema: BeaconPropertyDescriptor[];
			ui: BeaconSharedUI;
			params?: Record<string, string>;
			drilldownFilter?: BeaconDrilldownFilter | null;
			onClearDrilldown: () => void;
			onOpenInspector: (filePath: string, poolPaths?: string[]) => void;
			onOpenAddonSettings: (addonId?: string) => void;
			renderStatsTab?: (container: HTMLElement, dashboardTabId: string) => boolean;
		}) => (() => void) | void;
		render: (ctx: {
			container: HTMLElement;
			studioRoot: HTMLElement;
			space: BeaconSpaceShape;
			records: BeaconRecordShape[];
			schema: BeaconPropertyDescriptor[];
			ui: BeaconSharedUI;
			params?: Record<string, string>;
			drilldownFilter?: BeaconDrilldownFilter | null;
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
		matchesSpace: (space: BeaconSpaceShape, records: BeaconRecordShape[]) => boolean;
		render: (ctx: {
			container: HTMLElement;
			space: BeaconSpaceShape;
			records: BeaconRecordShape[];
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
		matchesSpace?: (space: BeaconSpaceShape, records: BeaconRecordShape[]) => boolean;
		compute: (ctx: { space: BeaconSpaceShape; records: BeaconRecordShape[] }) => {
			display: string;
			sub?: string;
			accent?: boolean;
		};
		onClick?: (ctx: {
			space: BeaconSpaceShape;
			openAddonView: (addonViewId: string, params?: Record<string, string>, drilldownFilter?: BeaconDrilldownFilter | null) => void;
		}) => void;
	}) => () => void;
	registerInspectorSection: (ext: {
		id: string;
		addonId: string;
		addonName: string;
		slot?: 'body' | 'hero';
		matchesRecord: (record: BeaconRecordShape, space: BeaconSpaceShape) => boolean;
		render: (ctx: {
			container: HTMLElement;
			record: BeaconRecordShape;
			space: BeaconSpaceShape;
			ui: BeaconSharedUI;
			onRecordMutated: () => void;
		}) => (() => void) | void;
	}) => () => void;
	registerRecordFields: (ext: {
		id: string;
		addonId: string;
		addonName: string;
		fields: { key: string; type: 'text' | 'number' | 'date' | 'boolean' | 'list'; label?: string }[];
		matchesSpace?: (space: BeaconSpaceShape, records: BeaconRecordShape[]) => boolean;
		resolve: (record: BeaconRecordShape, space: BeaconSpaceShape) => Record<string, unknown> | null;
	}) => () => void;
	getTheme: () => BeaconThemeSnapshot;
	onThemeChange: (cb: (theme: BeaconThemeSnapshot) => void) => () => void;
	openAddonView: (addonViewId: string, params?: Record<string, string>, drilldownFilter?: BeaconDrilldownFilter | null) => void;
	openAddonSettings: (addonId?: string) => void;
	openStatsTab?: (spaceId: string, dashboardTabId?: string) => void;
	notifyDataChanged: () => void;
}
