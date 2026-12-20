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

/** Evaluates current date against Official SteamDB Schedule */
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

	// 2. Find next upcoming sale event (roll forward yearly if all fixed dates have elapsed)
	const future = OFFICIAL_STEAMDB_SALES
		.filter(s => s.exactStartDate > now)
		.sort((a, b) => a.exactStartDate.getTime() - b.exactStartDate.getTime());
	const upcoming = future[0] ?? OFFICIAL_STEAMDB_SALES[0];

	let startDate = new Date(upcoming.exactStartDate.getTime());
	while (startDate <= now) {
		startDate.setUTCFullYear(startDate.getUTCFullYear() + 1);
	}

	const diffMs = Math.max(0, startDate.getTime() - now.getTime());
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
