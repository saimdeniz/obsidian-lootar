import type { TabFilterRule } from '../types';

/** Evaluates multi-filter rules against a metadata record (AND logic). Shared by sync filters and tab filters. */
export function evaluateFilterRules(metadata: Record<string, unknown>, rules: TabFilterRule[]): boolean {
	if (!metadata || !rules || rules.length === 0) return true;

	for (const rule of rules) {
		// Case-insensitive property key matching (e.g. 'ownership' vs 'Ownership')
		let rawVal = metadata[rule.field];
		if (rawVal === undefined) {
			const lowerField = rule.field.toLowerCase();
			const matchedKey = Object.keys(metadata).find(k => k.toLowerCase() === lowerField);
			if (matchedKey) rawVal = metadata[matchedKey];
		}

		const targetStr = (rule.value || '').toLowerCase().trim();
		const numTarget = Number(rule.value);
		const isNumericTarget = !isNaN(numTarget) && targetStr !== '';

		// Handle array frontmatter values (e.g. tags, genres, ownership lists)
		if (Array.isArray(rawVal)) {
			const arrayStrItems = rawVal
				.filter(v => v !== null && v !== undefined)
				.map(v => String(v).toLowerCase().trim());

			switch (rule.operator) {
				case 'is':
				case '=':
					if (!arrayStrItems.includes(targetStr)) return false;
					break;
				case 'is_not':
				case '!=':
					if (arrayStrItems.includes(targetStr)) return false;
					break;
				case 'contains':
					if (!arrayStrItems.some(item => item.includes(targetStr))) return false;
					break;
				case 'does_not_contain':
					if (arrayStrItems.some(item => item.includes(targetStr))) return false;
					break;
				case 'is_empty':
					if (arrayStrItems.length > 0) return false;
					break;
				case 'is_not_empty':
					if (arrayStrItems.length === 0) return false;
					break;
				case '>':
					if (!arrayStrItems.some(item => !isNaN(Number(item)) && Number(item) > numTarget)) return false;
					break;
				case '>=':
					if (!arrayStrItems.some(item => !isNaN(Number(item)) && Number(item) >= numTarget)) return false;
					break;
				case '<':
					if (!arrayStrItems.some(item => !isNaN(Number(item)) && Number(item) < numTarget)) return false;
					break;
				case '<=':
					if (!arrayStrItems.some(item => !isNaN(Number(item)) && Number(item) <= numTarget)) return false;
					break;
			}
		} else {
			const actualStr = rawVal !== undefined && rawVal !== null ? String(rawVal).toLowerCase().trim() : '';
			const numActual = rawVal !== undefined && rawVal !== null && typeof rawVal !== 'boolean' ? Number(rawVal) : NaN;
			const isBothNumeric = isNumericTarget && !isNaN(numActual) && actualStr !== '';

			switch (rule.operator) {
				case 'is':
				case '=':
					if (isBothNumeric) {
						if (numActual !== numTarget) return false;
					} else {
						if (actualStr !== targetStr) return false;
					}
					break;
				case 'is_not':
				case '!=':
					if (isBothNumeric) {
						if (numActual === numTarget) return false;
					} else {
						if (actualStr === targetStr) return false;
					}
					break;
				case 'contains':
					if (!actualStr.includes(targetStr)) return false;
					break;
				case 'does_not_contain':
					if (actualStr.includes(targetStr)) return false;
					break;
				case 'is_empty':
					if (actualStr !== '') return false;
					break;
				case 'is_not_empty':
					if (actualStr === '') return false;
					break;
				case '>':
					if (!isBothNumeric || !(numActual > numTarget)) return false;
					break;
				case '>=':
					if (!isBothNumeric || !(numActual >= numTarget)) return false;
					break;
				case '<':
					if (!isBothNumeric || !(numActual < numTarget)) return false;
					break;
				case '<=':
					if (!isBothNumeric || !(numActual <= numTarget)) return false;
					break;
			}
		}
	}
	return true;
}

/** Helper to extract unique values from records for a given frontmatter key */
export function getUniqueValuesForProperty(records: { customMetadata: Record<string, unknown> }[], propKey: string): string[] {
	const valuesSet = new Set<string>();
	for (const r of records) {
		const rawVal = r.customMetadata[propKey];
		if (rawVal !== undefined && rawVal !== null && rawVal !== '') {
			if (Array.isArray(rawVal)) {
				rawVal.forEach(v => {
					if (v !== null && v !== undefined && String(v).trim()) {
						valuesSet.add(String(v).trim());
					}
				});
			} else {
				valuesSet.add(String(rawVal).trim());
			}
		}
	}
	return Array.from(valuesSet).sort((a, b) => a.localeCompare(b));
}
