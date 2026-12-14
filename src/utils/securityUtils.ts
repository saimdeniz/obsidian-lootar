import type { App } from 'obsidian';
import type { SteamRadarPluginSettings } from '../types';

/**
 * Retrieves the ITAD API key from Obsidian's native SecretStorage using the linked Secret ID
 * (from SecretComponent), falling back to the raw setting if present.
 */
export function getItadApiSecret(app: App, settings: SteamRadarPluginSettings): string {
	const secretId = settings.itadApiKeySecretId ?? '';
	const storage = app.secretStorage;
	if (secretId && typeof storage?.getSecret === 'function') {
		const val = storage.getSecret(secretId);
		if (val && typeof val === 'string' && val.trim()) {
			return val.trim();
		}
	}
	return settings.itadApiKey?.trim() ?? '';
}

