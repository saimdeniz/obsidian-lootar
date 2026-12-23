import type { LocaleCode } from '../types';

export interface CurioSpaceShape {
	id: string;
	name: string;
	source?: { mode?: string; value?: string };
	roles?: { coverImage?: string };
	propertyFormats?: Record<string, { mode?: string; display?: string }>;
	dashboardTabs?: { id: string; name: string }[];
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
		renderSettings?: (ctx: {
			container: HTMLElement;
			ui: CurioSharedUI;
			spaces: CurioSpaceShape[];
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
