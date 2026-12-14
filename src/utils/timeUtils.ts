/**
 * Utility functions for parsing and formatting playtimes & HLTB durations
 */

/**
 * Parses raw frontmatter time (which may be in minutes or hours) into fractional hours.
 * E.g. raw 1236 minutes -> 20.6 hours.
 */
export function parsePlaytimeHours(rawVal: unknown, unit: 'minutes' | 'hours' = 'minutes'): number {
	if (rawVal === undefined || rawVal === null || rawVal === '') return 0;
	const n = Number(rawVal);
	if (isNaN(n) || n <= 0) return 0;
	return unit === 'minutes' ? n / 60 : n;
}

/**
 * Formats a playtime or HLTB duration into a clean display string.
 * @param rawVal Raw frontmatter value (e.g. 1236 or 20)
 * @param unit 'minutes' or 'hours'
 * @param format 'decimal' (e.g. '20.6h') or 'human' (e.g. '20h 36m')
 */
export function formatPlaytimeDuration(
	rawVal: unknown,
	unit: 'minutes' | 'hours' = 'minutes',
	format: 'decimal' | 'human' = 'decimal',
): string {
	if (rawVal === undefined || rawVal === null || rawVal === '') return '';
	const totalHours = parsePlaytimeHours(rawVal, unit);
	if (totalHours <= 0) return '0h';

	if (format === 'human') {
		const totalMinutes = Math.round(totalHours * 60);
		const h = Math.floor(totalMinutes / 60);
		const m = totalMinutes % 60;
		if (h === 0) return `${m}m`;
		if (m === 0) return `${h}h`;
		return `${h}h ${m}m`;
	} else {
		// Decimal format: e.g. < 1 hour -> "45m", >= 1 hour -> "20.6h" or "21h"
		if (totalHours < 1) {
			const m = Math.round(totalHours * 60);
			return `${m}m`;
		}
		const rounded = Math.round(totalHours * 10) / 10;
		if (Number.isInteger(rounded)) {
			return `${rounded}h`;
		}
		return `${rounded.toFixed(1)}h`;
	}
}
