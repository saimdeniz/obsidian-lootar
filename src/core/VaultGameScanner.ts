import type { App, TFile } from 'obsidian';

export interface ScannedGameNote {
	file: TFile;
	filePath: string;
	title: string;
	steamId: number | null;
	steamUrl: string | null;
	image?: string;
	customMetadata: Record<string, unknown>;
}

export class VaultGameScanner {
	private app: App;
	private cachedResult: { games: ScannedGameNote[]; discoveredKeys: string[] } | null = null;
	private cachedFolder: string | null = null;
	private cachedImageProp: string | null = null;

	constructor(app: App) {
		this.app = app;
	}

	/** Invalidates scanner cache so next scan will read fresh from vault */
	invalidateCache(): void {
		this.cachedResult = null;
	}

	/** Resolves image path (web URL, wikilink, local vault file, or Steam CDN fallback) */
	resolveImageUrl(rawImage: unknown, file: TFile, steamId: number | null): string {
		if (typeof rawImage === 'string' && rawImage.trim()) {
			let clean = rawImage.trim();

			// Strip Obsidian embeds ![[image.png]] -> [[image.png]]
			if (clean.startsWith('![[')) {
				clean = clean.slice(1);
			}
			if (clean.startsWith('[[') && clean.endsWith(']]')) {
				clean = clean.slice(2, -2).trim();
				if (clean.includes('|')) {
					clean = clean.split('|')[0].trim();
				}
				if (clean.includes('#')) {
					clean = clean.split('#')[0].trim();
				}
			}

			// Strip markdown image/link syntax: ![alt](url_or_path) or [alt](url_or_path)
			const mdMatch = clean.match(/^!?\[.*?\]\((.*?)\)$/);
			if (mdMatch && mdMatch[1]) {
				clean = mdMatch[1].trim();
			}

			// Web URL
			if (clean.startsWith('http://') || clean.startsWith('https://')) {
				return clean;
			}

			// Local Vault File Path
			const targetFile = this.app.vault.getAbstractFileByPath(clean) ??
				this.app.metadataCache.getFirstLinkpathDest(clean, file.path);

			if (targetFile && 'path' in targetFile) {
				return this.app.vault.getResourcePath(targetFile as TFile);
			}
		}

		// Fallback to Steam CDN header image if steamId is available
		if (steamId !== null && Number.isFinite(steamId)) {
			return `https://cdn.cloudflare.steamstatic.com/steam/apps/${steamId}/header.jpg`;
		}

		return '';
	}

	/**
	 * Scans vault for game notes. If folderPath is set, restricts scan to that folder.
	 * Uses instant in-memory cache if vault contents haven't changed.
	 */
	scanGameNotes(
		imageProperty: string = 'image',
		folderPath: string = '',
		forceRefresh: boolean = false,
	): { games: ScannedGameNote[]; discoveredKeys: string[] } {
		if (!forceRefresh && this.cachedResult && this.cachedFolder === folderPath && this.cachedImageProp === imageProperty) {
			return this.cachedResult;
		}

		let files = this.app.vault.getMarkdownFiles();

		// Filter files by folderPath if provided
		if (folderPath && folderPath.trim()) {
			const cleanFolder = folderPath.trim().replace(/\\/g, '/');
			const prefix = cleanFolder.endsWith('/') ? cleanFolder : cleanFolder + '/';
			files = files.filter(f => f.path.startsWith(prefix) || f.path === cleanFolder);
		}
		const games: ScannedGameNote[] = [];
		const keysSet = new Set<string>();

		for (const file of files) {
			const cache = this.app.metadataCache.getFileCache(file);
			if (!cache || !cache.frontmatter) continue;

			const fm = cache.frontmatter;

			let steamId: number | null = null;
			let steamUrl: string | null = null;

			const rawId = fm.steamId ?? fm.steam_appid ?? fm.steamAppId ?? fm.appId ?? fm.steam_id;
			if (rawId !== undefined && rawId !== null && typeof rawId !== 'boolean') {
				const parsed = Number(rawId);
				if (Number.isFinite(parsed) && parsed > 0) {
					steamId = parsed;
				}
			}

			if (fm.steamUrl && typeof fm.steamUrl === 'string') {
				steamUrl = fm.steamUrl;
				if (!steamId) {
					const match = fm.steamUrl.match(/\/app\/(\d+)/);
					if (match) {
						steamId = parseInt(match[1], 10);
					}
				}
			}

			if (!steamId && fm.url && typeof fm.url === 'string' && fm.url.includes('steampowered.com')) {
				const match = fm.url.match(/\/app\/(\d+)/);
				if (match) {
					steamId = parseInt(match[1], 10);
					steamUrl = fm.url;
				}
			}

			// Must have a steamId or be type 'game'
			if (steamId !== null || fm.type === 'game') {
				const title = typeof fm.title === 'string' && fm.title.trim() ? fm.title.trim() : file.basename;

				const rawImage = fm[imageProperty] ?? fm.image ?? fm.cover ?? fm.poster ?? fm.banner ?? fm.headerImage;
				const image = this.resolveImageUrl(rawImage, file, steamId);

				if (!steamUrl && steamId !== null) {
					steamUrl = `https://store.steampowered.com/app/${steamId}`;
				}

				// Extract ALL custom frontmatter properties
				const customMetadata: Record<string, unknown> = {};
				for (const [k, v] of Object.entries(fm)) {
					if (k === 'position') continue;
					customMetadata[k] = v;
					keysSet.add(k);
				}

				if (steamId !== null) {
					games.push({
						file,
						filePath: file.path,
						title,
						steamId,
						steamUrl,
						image,
						customMetadata,
					});
				}
			}
		}

		// Clean discovered keys list
		const ignoreKeys = new Set(['position', 'type', 'id', 'steamId', 'steamUrl', 'image', 'cover', 'poster', 'banner', 'url', 'dataSource']);
		const discoveredKeys = Array.from(keysSet)
			.filter(k => !ignoreKeys.has(k))
			.sort((a, b) => a.localeCompare(b));

		const result = { games, discoveredKeys };
		this.cachedResult = result;
		this.cachedFolder = folderPath;
		this.cachedImageProp = imageProperty;

		return result;
	}
}
