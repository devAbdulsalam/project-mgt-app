// Data for the period reports: the API's shape, the query, and date arithmetic
// for stepping between months, quarters and years.

import { useQuery } from '@tanstack/react-query';
import { api } from '@/api';
import { isLiveApi } from '@/shared/lib/live-api';
import { downloadCsv } from '@/shared/lib/csv';

export type Period = 'month' | 'quarter' | 'year';

interface Totals {
	created: number;
	completed: number;
	open_at_end: number;
	overdue_open: number;
	client_raised: number;
	median_resolution_hours: number | null;
	sla_met_pct: number | null;
	story_points_done: number;
	time_logged_hours: number;
	completion_rate_pct?: number | null;
}

export interface PeriodSummaryDto {
	period: Period;
	date: string;
	project: { key: string; name: string } | null;
	scope: 'workspace' | 'my_projects';
	window: { start: string; end: string; previous_start: string };
	totals: Totals;
	previous: Totals;
	series: { bucket: string; created: number; completed: number }[];
	bucket: string;
	projects: { project_id: string; key: string; name: string; created: number; completed: number; open_now: number; overdue: number }[];
	breakdown: { priority: { value: string; created: number; completed: number }[]; type: { value: string; created: number; completed: number }[] };
	team: { user_id: string; name: string; email: string; completed: number; open_assigned: number; created: number; involved: number; comments: number; time_logged_hours: number; points_done: number }[];
}

export interface MemberTicketsDto {
	window: { start: string; end: string };
	data: { key: string; title: string; status: string; priority: string; project_key: string; completed: boolean; assigned: boolean; reported: boolean; last_touched: string | null }[];
}

const pad = (n: number) => String(n).padStart(2, '0');
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The anchor date moved one period back or forward. */
export function shiftPeriod(date: string, period: Period, by: number): string {
	const [y, m] = date.split('-').map(Number) as [number, number];
	const d = new Date(y, m - 1, 1);
	if (period === 'month') d.setMonth(d.getMonth() + by);
	else if (period === 'quarter') d.setMonth(d.getMonth() + by * 3);
	else d.setFullYear(d.getFullYear() + by);
	return isoDate(d);
}

export function periodLabel(date: string, period: Period): string {
	const [y, m] = date.split('-').map(Number) as [number, number];
	if (period === 'year') return String(y);
	if (period === 'quarter') return `Q${Math.floor((m - 1) / 3) + 1} ${y}`;
	return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1));
}

export const todayIso = () => isoDate(new Date());

export function delta(cur: number | null, prev: number | null, unit = '', lowerIsBetter = false) {
	if (cur === null || prev === null) return { sub: 'no earlier figure', tone: 'muted' as const };
	const diff = Math.round((cur - prev) * 10) / 10;
	if (diff === 0) return { sub: 'same as previous', tone: 'muted' as const };
	const better = lowerIsBetter ? diff < 0 : diff > 0;
	return { sub: `${diff > 0 ? '+' : ''}${diff}${unit} vs previous`, tone: better ? ('good' as const) : ('bad' as const) };
}

export const bucketLabel = (iso: string, bucket: string) => {
	const d = new Date(iso);
	if (bucket === 'month') return d.toLocaleDateString('en-GB', { month: 'short' });
	if (bucket === 'week') return `w/c ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
	return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

export function usePeriodSummary(org: string, period: Period, date: string, project: string | undefined, tz: string) {
	return useQuery({
		queryKey: ['org', org, '/reports/summary', period, date, project ?? '', tz],
		queryFn: ({ signal }) =>
			api.get<PeriodSummaryDto>(`/orgs/${org}/reports/summary`, { query: { period, date, project, tz }, signal }),
		enabled: isLiveApi() && Boolean(org),
		staleTime: 60_000,
	});
}

export function exportPeriodCsv(r: PeriodSummaryDto) {
	const label = periodLabel(r.date, r.period);
	downloadCsv(`report-${r.period}-${r.date}${r.project ? `-${r.project.key}` : ''}.csv`, [
		[`${label} report`, r.project ? `${r.project.name} (${r.project.key})` : 'All projects'],
		[],
		['Measure', 'This period', 'Previous period'],
		['Created', r.totals.created, r.previous.created],
		['Completed', r.totals.completed, r.previous.completed],
		['Open at end', r.totals.open_at_end, r.previous.open_at_end],
		['Overdue open', r.totals.overdue_open, r.previous.overdue_open],
		['Raised by clients', r.totals.client_raised, r.previous.client_raised],
		['Median resolution (h)', r.totals.median_resolution_hours ?? '', r.previous.median_resolution_hours ?? ''],
		['SLA met %', r.totals.sla_met_pct ?? '', r.previous.sla_met_pct ?? ''],
		['Time logged (h)', r.totals.time_logged_hours, r.previous.time_logged_hours],
		[],
		['Bucket', 'Created', 'Completed'],
		...r.series.map((s) => [s.bucket.slice(0, 10), s.created, s.completed]),
		[],
		['Project', 'Created', 'Completed', 'Open now', 'Overdue'],
		...r.projects.map((p) => [`${p.name} (${p.key})`, p.created, p.completed, p.open_now, p.overdue]),
		[],
		['Person', 'Completed', 'Open assigned', 'Created', 'Involved', 'Comments', 'Hours logged', 'Points done'],
		...r.team.map((m) => [m.name, m.completed, m.open_assigned, m.created, m.involved, m.comments, m.time_logged_hours, m.points_done]),
	]);
}
