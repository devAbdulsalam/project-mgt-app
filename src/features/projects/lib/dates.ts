export const addDays = (ts: number, n: number) => { const d = new Date(ts); d.setDate(d.getDate() + n); return d.getTime(); };
export const startOfDay = (ts: number) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

/** Monday (or Sunday) 00:00 of the week containing `ts`. */
export function startOfWeek(ts: number, startDay: 'monday' | 'sunday' = 'monday') {
	const d = new Date(startOfDay(ts));
	const offset = startDay === 'monday' ? (d.getDay() + 6) % 7 : d.getDay();
	d.setDate(d.getDate() - offset);
	return d.getTime();
}

export const weekDays = (start: number) => Array.from({ length: 7 }, (_, i) => addDays(start, i));

export const fmtDay = (ts: number, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric' }) => new Date(ts).toLocaleDateString('en-GB', opts);
export const fmtMonth = (ts: number) => new Date(ts).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
