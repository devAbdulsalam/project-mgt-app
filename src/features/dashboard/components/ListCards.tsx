import { useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import { Building2 } from 'lucide-react';
import { Avatar, Card, CardHeader, Pill, TypeDot } from '@/shared/ui';
import { clientById, memberById, useDb } from '@/mocks/db';
import { statusCategory } from '@/mocks/seed';
import type { Ticket } from '@/mocks/types';
import { isLiveApi } from '@/shared/lib/live-api';
import type { DashboardData } from '../model';

export function TopClientsCard({ clients, orgSlug, total }: { clients: DashboardData['clients']; orgSlug: string; total: number }) {
	return (
		<Card className="p-5">
			<CardHeader
				title="Top clients"
				sub="By open ticket volume"
				action={
					<Link to="/$org/customers" params={{ org: orgSlug }} className="text-xs whitespace-nowrap text-brand-600 hover:underline">
						View all {total}
					</Link>
				}
			/>
			<ul className="mt-1.5">
				{clients.length === 0 ? <li className="py-3 text-[13px] text-t3">No clients yet.</li> : null}
				{clients.map((c) => (
					<li key={c.id} className="flex items-center gap-3 py-2.5 text-[13px]">
						<span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-100 text-brand-900" aria-hidden>
							<Building2 size={13} />
						</span>
						<div className="min-w-0 flex-1">
							<div className="truncate font-semibold">{c.name}</div>
							<div className="truncate text-[11px] text-t2">{c.industry}</div>
						</div>
						<span className="tabular shrink-0 text-right text-[11px] text-t2">
							{c.openTickets} open ticket{c.openTickets === 1 ? '' : 's'}
						</span>
					</li>
				))}
			</ul>
		</Card>
	);
}

/** Who has how much open work. */
function WorkloadCard({ orgSlug, rows }: { orgSlug: string; rows: NonNullable<DashboardData['workload']> }) {
	const shown = rows.slice(0, 5);
	return (
		<Card className="p-5">
			<CardHeader
				title="Team workload"
				action={
					<Link to="/$org/users" params={{ org: orgSlug }} search={{}} className="text-xs text-brand-600 hover:underline">
						Team
					</Link>
				}
			/>
			<ul className="mt-1">
				{shown.map((w) => {
					const member = memberById(w.id);
					return (
						<li key={w.id} className="flex items-center gap-2.5 py-2 text-[13px]">
							<Avatar name={w.name} tint={member?.tint ?? 'grey'} src={member?.avatarUrl} size="sm" />
							<div className="min-w-0 flex-1">
								<Link to="/$org/users" params={{ org: orgSlug }} search={{ member: w.id }} className="block truncate font-semibold hover:underline">
									{w.name}
								</Link>
								<div className="truncate text-[11px] text-t2">
									{w.openCount} open{w.points ? ` · ${w.points} pts` : ''}
								</div>
							</div>
							<Pill tone={w.openCount === 0 ? 'closed' : w.openCount > 8 ? 'blocked' : 'progress'}>{w.openCount === 0 ? 'Available' : w.openCount > 8 ? 'Heavy' : 'Working'}</Pill>
						</li>
					);
				})}
				{shown.length === 0 ? <li className="py-3 text-[13px] text-t3">No active members yet.</li> : null}
			</ul>
		</Card>
	);
}

export function EngineerStatusCard({ orgSlug, workload }: { orgSlug: string; workload?: DashboardData['workload'] }) {
	if (isLiveApi() && workload) return <WorkloadCard orgSlug={orgSlug} rows={workload} />;
	return <MockWorkloadCard orgSlug={orgSlug} />;
}

/** Mock mode: the same card, with open work counted from the in-browser store. */
function MockWorkloadCard({ orgSlug }: { orgSlug: string }) {
	const members = useDb((s) => s.members);
	const tickets = useDb((s) => s.tickets);
	const rows = useMemo(
		() =>
			members
				.filter((m) => m.status === 'Active')
				.map((m) => {
					const open = tickets.filter((t) => t.assigneeId === m.id && statusCategory[t.status] !== 'done');
					return { id: m.id, name: m.name, openCount: open.length, points: open.reduce((s, t) => s + (t.storyPoints ?? 0), 0) };
				})
				.sort((a, b) => b.openCount - a.openCount),
		[members, tickets],
	);
	return <WorkloadCard orgSlug={orgSlug} rows={rows} />;
}

export function NeedsAttentionCard({ tickets, onOpen, orgSlug, clientNames }: { tickets: Ticket[]; onOpen: (key: string) => void; orgSlug: string; clientNames?: Record<string, string> }) {
	return (
		<Card className="p-5">
			<CardHeader title="Needs attention" action={<Pill tone="blocked">{tickets.length}</Pill>} />
			<ul className="mt-1">
				{tickets.map((t) => (
					<li key={t.key} className="py-2 text-[13px]">
						<button type="button" onClick={() => onOpen(t.key)} className="flex w-full items-start gap-2.5 rounded-sm text-left hover:underline">
							<TypeDot type={t.type} className="mt-[3px]" />
							<div className="min-w-0 flex-1">
								<div className="font-semibold">{t.title}</div>
								<TicketMeta t={t} clientName={clientNames?.[t.key]} />
							</div>
						</button>
					</li>
				))}
				{tickets.length === 0 ? <li className="py-3 text-[13px] text-t3">Nothing needs attention right now.</li> : null}
			</ul>
			<Link to="/$org/tickets" params={{ org: orgSlug }} search={{ tab: 'open' }} className="mt-1.5 inline-block text-xs text-brand-600 hover:underline">
				Open queue
			</Link>
		</Card>
	);
}

function TicketMeta({ t, clientName }: { t: Ticket; clientName?: string }) {
	const client = (clientName ?? clientById(t.clientId)?.name)?.replace(/ (Ltd|Plc|Co\.)$/, '');
	return (
		<div className="truncate text-[11px] text-t2">
			{t.key} · {client ?? t.projectKey} · {t.priority} ·{' '}
			{!t.assigneeId ? <span className="text-high-fg">unassigned</span> : t.status === 'Waiting on client' ? 'customer waiting' : t.status.toLowerCase()}
		</div>
	);
}
