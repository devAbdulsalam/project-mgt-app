// Monthly, quarterly and yearly reports, for the workspace or one project, and
// the team view of who completed or was involved in what. Backed by
// GET /reports/summary and GET /reports/team/:userId, both of which only count
// tickets in projects the signed-in person can see.

import { useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { api } from '@/api';
import {
	bucketLabel,
	delta,
	periodLabel,
	shiftPeriod,
	todayIso,
	type MemberTicketsDto,
	type Period,
	type PeriodSummaryDto,
} from './period';
import { Avatar, Button, Card, CardHeader, Select, StatTile } from '@/shared/ui';
import { cn } from '@/shared/lib/cn';
import { isLiveApi } from '@/shared/lib/live-api';
import { useProjectList } from '@/features/projects/hooks/useProjectList';

export function PeriodControls({
	orgSlug,
	period,
	date,
	project,
	onChange,
}: {
	orgSlug: string;
	period: Period;
	date: string;
	project?: string;
	onChange: (patch: { period?: Period; date?: string; project?: string | undefined }) => void;
}) {
	const { projects } = useProjectList(orgSlug);
	const atPresent = shiftPeriod(date, period, 1) > todayIso();
	return (
		<>
			<div className="inline-flex overflow-hidden rounded-sm border border-border-strong" role="group" aria-label="Period">
				{(['month', 'quarter', 'year'] as const).map((p) => (
					<button
						key={p}
						type="button"
						onClick={() => onChange({ period: p })}
						aria-pressed={period === p}
						className={cn('h-8 px-3 text-[13px] capitalize', period === p ? 'bg-brand-900 text-white' : 'bg-white text-t2 hover:bg-muted')}
					>
						{p === 'month' ? 'Monthly' : p === 'quarter' ? 'Quarterly' : 'Yearly'}
					</button>
				))}
			</div>
			<div className="inline-flex items-center gap-1">
				<Button size="sm" iconOnly className="h-8 w-8" onClick={() => onChange({ date: shiftPeriod(date, period, -1) })} aria-label="Previous period">
					<ChevronLeft size={14} />
				</Button>
				<span className="min-w-[120px] text-center text-[13px] font-semibold">{periodLabel(date, period)}</span>
				<Button size="sm" iconOnly className="h-8 w-8" disabled={atPresent} onClick={() => onChange({ date: shiftPeriod(date, period, 1) })} aria-label="Next period">
					<ChevronRight size={14} />
				</Button>
			</div>
			<Select value={project ?? ''} onChange={(e) => onChange({ project: e.target.value || undefined })} className="h-8 w-auto text-[13px]" aria-label="Project">
				<option value="">All my projects</option>
				{projects.filter((p) => !p.archived).map((p) => (
					<option key={p.key} value={p.key}>
						{p.name} ({p.key})
					</option>
				))}
			</Select>
		</>
	);
}

export function PeriodReport({
	report,
	orgSlug,
	onProject,
	onMember,
}: {
	report: PeriodSummaryDto;
	orgSlug: string;
	onProject: (key: string) => void;
	onMember: (userId: string) => void;
}) {
	const t = report.totals;
	const p = report.previous;
	const kpis = [
		{ label: 'Tickets created', value: String(t.created), ...delta(t.created, p.created) },
		{ label: 'Completed', value: String(t.completed), ...delta(t.completed, p.completed) },
		{ label: 'Completion rate', value: t.completion_rate_pct === null || t.completion_rate_pct === undefined ? '—' : `${t.completion_rate_pct}%`, sub: 'completed ÷ created', tone: 'muted' as const },
		{ label: 'Open at period end', value: String(t.open_at_end), sub: `${t.overdue_open} overdue now`, tone: t.overdue_open ? ('bad' as const) : ('muted' as const) },
		{ label: 'Median resolution', value: t.median_resolution_hours === null ? '—' : `${t.median_resolution_hours}h`, ...delta(t.median_resolution_hours, p.median_resolution_hours, 'h', true) },
		{ label: 'SLA met', value: t.sla_met_pct === null ? '—' : `${t.sla_met_pct}%`, sub: `${t.client_raised} raised by clients`, tone: 'muted' as const },
	];
	const series = useMemo(() => report.series.map((s) => ({ ...s, label: bucketLabel(s.bucket, report.bucket) })), [report.series, report.bucket]);

	return (
		<>
			{report.scope === 'my_projects' ? (
				<p className="mt-3 text-xs text-t2">Figures cover the projects you lead, belong to or created.</p>
			) : null}
			<div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
				{kpis.map((k) => (
					<StatTile key={k.label} label={k.label} value={k.value} sub={k.sub} subTone={k.tone} />
				))}
			</div>
			<div className="mt-4 grid gap-4 xl:grid-cols-[1.45fr_1fr] [&>*]:min-w-0">
				<Card className="p-5">
					<CardHeader title="Created vs completed" sub={`By ${report.bucket} · ${periodLabel(report.date, report.period)}`} />
					<div className="mt-3 h-[260px]" role="img" aria-label="Bar chart of tickets created and completed in each part of the period">
						<ResponsiveContainer width="100%" height="100%">
							<BarChart data={series} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barCategoryGap="25%">
								<CartesianGrid vertical={false} stroke="#e5e8ec" />
								<XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5f6e78' }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
								<YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#8a97a0' }} tickLine={false} axisLine={false} />
								<Tooltip contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid #e5e8ec' }} />
								<Legend wrapperStyle={{ fontSize: 11 }} />
								<Bar dataKey="created" fill="#9fc7d8" radius={[3, 3, 0, 0]} isAnimationActive={false} name="Created" />
								<Bar dataKey="completed" fill="#2f5f70" radius={[3, 3, 0, 0]} isAnimationActive={false} name="Completed" />
							</BarChart>
						</ResponsiveContainer>
					</div>
				</Card>
				<Card className="p-5">
					<CardHeader title="By priority and type" sub="Created · completed in the period" />
					<div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
						{(['priority', 'type'] as const).map((dim) => (
							<table key={dim} className="w-full text-[13px]">
								<thead>
									<tr className="text-left text-[11px] font-semibold tracking-wider text-t2 uppercase">
										<th className="py-1.5 capitalize">{dim}</th>
										<th className="py-1.5 text-right">New</th>
										<th className="py-1.5 text-right">Done</th>
									</tr>
								</thead>
								<tbody>
									{report.breakdown[dim].length === 0 ? (
										<tr>
											<td colSpan={3} className="py-2 text-t3">Nothing in this period.</td>
										</tr>
									) : null}
									{report.breakdown[dim].map((b) => (
										<tr key={b.value} className="border-t border-border">
											<td className="py-1.5 capitalize">{b.value}</td>
											<td className="tabular py-1.5 text-right">{b.created}</td>
											<td className="tabular py-1.5 text-right">{b.completed}</td>
										</tr>
									))}
								</tbody>
							</table>
						))}
					</div>
				</Card>
			</div>

			{report.project ? null : (
				<Card className="mt-4 overflow-x-auto p-5">
					<CardHeader title="Project report" sub="Per project in the period · open and overdue are as of now" />
					<table className="mt-3 w-full min-w-[560px] text-[13px]">
						<thead>
							<tr className="text-left text-[11px] font-semibold tracking-wider text-t2 uppercase">
								<th className="py-2">Project</th>
								<th className="py-2 text-right">Created</th>
								<th className="py-2 text-right">Completed</th>
								<th className="py-2 text-right">Open now</th>
								<th className="py-2 text-right">Overdue</th>
							</tr>
						</thead>
						<tbody>
							{report.projects.length === 0 ? (
								<tr>
									<td colSpan={5} className="py-3 text-t3">No projects to report on.</td>
								</tr>
							) : null}
							{report.projects.map((p) => (
								<tr key={p.project_id} className="border-t border-border">
									<td className="py-2">
										<button type="button" className="text-left text-brand-600 hover:underline" onClick={() => onProject(p.key)}>
											{p.name} <span className="font-mono text-xs text-t3">{p.key}</span>
										</button>
									</td>
									<td className="tabular py-2 text-right">{p.created}</td>
									<td className="tabular py-2 text-right">{p.completed}</td>
									<td className="tabular py-2 text-right">{p.open_now}</td>
									<td className={cn('tabular py-2 text-right', p.overdue > 0 && 'font-semibold text-danger-fg')}>{p.overdue}</td>
								</tr>
							))}
						</tbody>
					</table>
				</Card>
			)}

			<TeamTable report={report} onMember={onMember} orgSlug={orgSlug} />
		</>
	);
}

function TeamTable({ report, onMember }: { report: PeriodSummaryDto; onMember: (userId: string) => void; orgSlug: string }) {
	return (
		<Card className="mt-4 overflow-x-auto p-5">
			<CardHeader title="Team report" sub="Who completed what, and who was involved — assigned, raised, commented or logged time" />
			<table className="mt-3 w-full min-w-[720px] text-[13px]">
				<thead>
					<tr className="text-left text-[11px] font-semibold tracking-wider text-t2 uppercase">
						<th className="py-2">Person</th>
						<th className="py-2 text-right">Completed</th>
						<th className="py-2 text-right">Involved in</th>
						<th className="py-2 text-right">Open assigned</th>
						<th className="py-2 text-right">Raised</th>
						<th className="py-2 text-right">Comments</th>
						<th className="py-2 text-right">Hours</th>
						<th className="py-2 text-right">Points</th>
					</tr>
				</thead>
				<tbody>
					{report.team.length === 0 ? (
						<tr>
							<td colSpan={8} className="py-3 text-t3">Nobody worked on tickets in this period.</td>
						</tr>
					) : null}
					{report.team.map((m) => (
						<tr key={m.user_id} className="border-t border-border">
							<td className="py-2">
								<button type="button" className="flex items-center gap-2 text-left hover:underline" onClick={() => onMember(m.user_id)}>
									<Avatar name={m.name || m.email} size="sm" />
									<span>{m.name || m.email}</span>
								</button>
							</td>
							<td className="tabular py-2 text-right font-semibold">{m.completed}</td>
							<td className="tabular py-2 text-right">{m.involved}</td>
							<td className="tabular py-2 text-right">{m.open_assigned}</td>
							<td className="tabular py-2 text-right">{m.created}</td>
							<td className="tabular py-2 text-right">{m.comments}</td>
							<td className="tabular py-2 text-right">{m.time_logged_hours}</td>
							<td className="tabular py-2 text-right">{m.points_done}</td>
						</tr>
					))}
				</tbody>
			</table>
		</Card>
	);
}

/** One person's tickets in the period: what they completed and what they touched. */
export function MemberDrilldown({
	orgSlug,
	userId,
	name,
	period,
	date,
	project,
	tz,
	onClose,
}: {
	orgSlug: string;
	userId: string;
	name: string;
	period: Period;
	date: string;
	project?: string;
	tz: string;
	onClose: () => void;
}) {
	const query = useQuery({
		queryKey: ['org', orgSlug, `/reports/team/${userId}`, period, date, project ?? '', tz],
		queryFn: ({ signal }) =>
			api.get<MemberTicketsDto>(`/orgs/${orgSlug}/reports/team/${userId}`, { query: { period, date, project, tz }, signal }),
		enabled: isLiveApi(),
	});
	const rows = query.data?.data ?? [];
	const done = rows.filter((r) => r.completed).length;
	return (
		<Card className="mt-4 p-5">
			<CardHeader
				title={`${name} · ${periodLabel(date, period)}`}
				sub={query.isPending ? 'Loading…' : `${done} completed · ${rows.length} tickets involved`}
				action={
					<Button size="sm" variant="ghost" iconOnly onClick={onClose} aria-label="Close">
						<X size={14} />
					</Button>
				}
			/>
			<ul className="mt-3 divide-y divide-border text-[13px]">
				{!query.isPending && rows.length === 0 ? <li className="py-3 text-t3">No tickets in this period.</li> : null}
				{rows.map((r) => (
					<li key={r.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
						<Link to="/$org/tickets/$key" params={{ org: orgSlug, key: r.key }} search={{}} className="font-mono text-xs text-brand-600 hover:underline">
							{r.key}
						</Link>
						<span className="min-w-0 flex-1 truncate">{r.title}</span>
						<span className="flex gap-1 text-[11px]">
							{r.completed ? <span className="rounded-full bg-success-bg px-1.5 text-success-fg">completed</span> : null}
							{r.assigned ? <span className="rounded-full bg-info-bg px-1.5 text-info-fg">assigned</span> : null}
							{r.reported ? <span className="rounded-full bg-muted px-1.5 text-t2">raised</span> : null}
						</span>
						<span className="w-24 text-right text-xs text-t3 capitalize">{r.status.replace(/_/g, ' ')}</span>
					</li>
				))}
			</ul>
		</Card>
	);
}
