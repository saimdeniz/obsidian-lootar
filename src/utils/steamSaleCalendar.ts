import { requestUrl } from 'obsidian';

export interface SteamSaleEvent {
	id: string;
	name: string;
	shortName: string;
	season: 'Spring' | 'Summer' | 'Autumn' | 'Winter' | 'Halloween' | 'Fest';
	icon: string;
	exactStartDate: Date;
	exactEndDate: Date;
}

export interface UpcomingSaleResult {
	event: SteamSaleEvent;
	startDate: Date;
	endDate: Date;
	isActiveNow: boolean;
	daysRemaining: number;
	hoursRemaining: number;
	minutesRemaining: number;
	formattedCountdown: string;
}

// In-Memory Live SteamDB Override Store
let liveSteamDBOverride: { name: string; date: Date } | null = null;
let lastSteamDBFetchTime: number = 0;

// EXACT Official SteamDB Major Sales Schedule (Synchronized with steamdb.info/sales/history/)
export const OFFICIAL_STEAMDB_SALES: SteamSaleEvent[] = [
	{
		id: 'autumn-sale-2026',
		name: 'Steam Autumn Sale 2026',
		shortName: 'Autumn Sale 2026',
		season: 'Autumn',
		icon: 'leaf',
		exactStartDate: new Date('2026-10-01T20:00:00+03:00'), // 1 October 2026 at 20:00 TRT
		exactEndDate: new Date('2026-10-08T20:00:00+03:00'),
	},
	{
		id: 'halloween-sale-2026',
		name: 'Steam Halloween Sale 2026',
		shortName: 'Halloween Sale 2026',
		season: 'Halloween',
		icon: 'ghost',
		exactStartDate: new Date('2026-10-26T20:00:00+03:00'), // 26 October 2026 at 20:00 TRT
		exactEndDate: new Date('2026-11-02T20:00:00+03:00'),
	},
	{
		id: 'winter-sale-2026',
		name: 'Steam Winter Sale 2026',
		shortName: 'Winter Sale 2026',
		season: 'Winter',
		icon: 'snowflake',
		exactStartDate: new Date('2026-12-17T20:00:00+03:00'), // 17 December 2026 at 20:00 TRT
		exactEndDate: new Date('2027-01-04T20:00:00+03:00'),
	},
	{
		id: 'spring-sale-2027',
		name: 'Steam Spring Sale 2027',
		shortName: 'Spring Sale 2027',
		season: 'Spring',
		icon: 'flower-2',
		exactStartDate: new Date('2027-03-11T20:00:00+03:00'), // 11 March 2027 at 20:00 TRT
		exactEndDate: new Date('2027-03-18T20:00:00+03:00'),
	},
	{
		id: 'summer-sale-2027',
		name: 'Steam Summer Sale 2027',
		shortName: 'Summer Sale 2027',
		season: 'Summer',
		icon: 'sun',
		exactStartDate: new Date('2027-06-24T20:00:00+03:00'), // 24 June 2027 at 20:00 TRT
		exactEndDate: new Date('2027-07-08T20:00:00+03:00'),
	},
];

/** Background Live SteamDB Fetcher with Cache Throttle (Fetches every 6 hours) */
export async function syncLiveSteamDBCalendar(force: boolean = false): Promise<void> {
	const now = Date.now();
	if (!force && lastSteamDBFetchTime > 0 && now - lastSteamDBFetchTime < 6 * 60 * 60 * 1000) {
		return;
	}

	try {
		const res = await requestUrl({
			url: 'https://steamdb.info/sales/history/',
			headers: {
				'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
			},
		});

		if (res.status === 200) {
			const html = res.text;
			const dtMatch = html.match(/class="sales-next"[\s\S]*?datetime="([^"]+)"/i)
				|| html.match(/Steam\s+\w+\s+Sale\s+\d{4}[\s\S]*?datetime="([^"]+)"/i);
			const titleMatch = html.match(/When is the next major Steam sale\?[\s\S]*?<h2[^>]*>([^<]+)/i);

			if (dtMatch && dtMatch[1]) {
				const parsedDate = new Date(dtMatch[1]);
				if (!isNaN(parsedDate.getTime())) {
					liveSteamDBOverride = {
						name: titleMatch ? titleMatch[1].trim() : 'Autumn Sale 2026',
						date: parsedDate,
					};
				}
			}
		}
	} catch (e: unknown) {
		const err = e as { status?: number; message?: string };
		if (err?.status !== 403) {
			console.debug('SteamRadar | SteamDB live sync notice (using built-in schedule):', err?.message || e);
		}
	} finally {
		// Throttle to avoid repeated requests on every dashboard view open
		lastSteamDBFetchTime = now;
	}
}

/** Evaluates current date against SteamDB Schedule & Live Overrides */
export function getSteamSaleCountdown(now: Date = new Date()): UpcomingSaleResult {
	// 1. Check if an official event is active right now
	const activeEvent = OFFICIAL_STEAMDB_SALES.find(s => now >= s.exactStartDate && now <= s.exactEndDate);
	if (activeEvent) {
		const diffMs = activeEvent.exactEndDate.getTime() - now.getTime();
		const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
		const hours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
		const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

		return {
			event: activeEvent,
			startDate: activeEvent.exactStartDate,
			endDate: activeEvent.exactEndDate,
			isActiveNow: true,
			daysRemaining: days,
			hoursRemaining: hours,
			minutesRemaining: minutes,
			formattedCountdown: `Ends in ${days}d ${hours}h ${minutes}m`,
		};
	}

	// 2. Find next upcoming sale event
	let upcoming = OFFICIAL_STEAMDB_SALES
		.filter(s => s.exactStartDate > now)
		.sort((a, b) => a.exactStartDate.getTime() - b.exactStartDate.getTime())[0] || OFFICIAL_STEAMDB_SALES[0];

	let startDate = upcoming.exactStartDate;

	// Apply Live SteamDB HTTP Override if active
	if (liveSteamDBOverride && liveSteamDBOverride.date > now) {
		startDate = liveSteamDBOverride.date;
	}

	const diffMs = startDate.getTime() - now.getTime();
	const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
	const hours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
	const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

	return {
		event: upcoming,
		startDate: startDate,
		endDate: upcoming.exactEndDate,
		isActiveNow: false,
		daysRemaining: days,
		hoursRemaining: hours,
		minutesRemaining: minutes,
		formattedCountdown: `Starts in ${days}d ${hours}h ${minutes}m`,
	};
}
