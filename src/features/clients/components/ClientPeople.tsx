// The people who log in for a client company: who they are, which projects
// they can see, and what they raised. Admins invite them onto projects here
// and add or remove projects later.

import { useState } from 'react';
import { FolderKanban, UserPlus } from 'lucide-react';
import { Avatar, Button, Card, CardHeader, EmptyState, Input, Pill, PriorityPill, StatusPill } from '@/shared/ui';
import { isLiveApi } from '@/shared/lib/live-api';
import { toast } from '@/shared/lib/toast-store';
import { cn } from '@/shared/lib/cn';
import type { Project, Ticket } from '@/mocks/types';
import { useMyAccess, useTeamActions, useTeamMembers } from '@/features/team/hooks/useTeam';

export function ClientPeople({
	orgSlug,
	client,
	projects,
	tickets,
	onOpenTicket,
}: {
	orgSlug: string;
	client: { id: string; name: string };
	/** Every project in the workspace: a client user can be put on any of them. */
	projects: Project[];
	/** This client's tickets. */
	tickets: Ticket[];
	onOpenTicket: (key: string) => void;
}) {
	const live = isLiveApi();
	const access = useMyAccess(orgSlug);
	const actions = useTeamActions(orgSlug);
	const people = useTeamMembers().filter((m) => m.accessRole === 'client' && m.clientId === client.id);
	const [selected, setSelected] = useState<string>();
	const [inviting, setInviting] = useState(false);
	const [email, setEmail] = useState('');
	const [name, setName] = useState('');
	const [projectIds, setProjectIds] = useState<string[]>(() => projects.filter((p) => p.clientId === client.id).map((p) => p.id));
	const [sending, setSending] = useState(false);
	const canInvite = access.can('member.invite');
	const canStaff = access.can('project.update');
	const active = projects.filter((p) => !p.archived);

	if (!live) {
		return <Card className="mt-5"><EmptyState title="Client logins are available with the live API" /></Card>;
	}

	const invite = async () => {
		if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
			toast('Enter a valid email address.', { tone: 'danger' });
			return;
		}
		setSending(true);
		const refused = await actions.inviteLive([{ email: email.trim(), name: name.trim() || undefined, role: 'client', clientId: client.id, projectIds }]);
		setSending(false);
		if (refused.length) {
			toast(refused[0]!.message, { tone: 'danger' });
			return;
		}
		toast(`Invitation sent to ${email.trim()}`, { tone: 'success', description: 'They join when they sign in, and see only the tickets you share on their projects.' });
		setEmail('');
		setName('');
		setInviting(false);
	};

	const person = people.find((p) => p.id === selected);
	const raisedBy = (id: string) => tickets.filter((t) => t.createdById === id);

	return (
		<div className="mt-5 grid gap-4 lg:grid-cols-[1fr_1fr]">
			<Card className="p-5">
				<CardHeader
					title={`People at ${client.name}`}
					action={canInvite ? <Button size="sm" variant="primary" onClick={() => setInviting((v) => !v)}><UserPlus size={14} aria-hidden /> Invite person</Button> : undefined}
				/>
				{inviting ? (
					<div className="mt-3 space-y-2.5 rounded-[10px] border border-border p-3">
						<Input type="email" placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email" className="h-9" />
						<Input placeholder="Full name (optional)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" className="h-9" />
						<div>
							<span className="text-xs font-semibold text-t2">Projects they can see</span>
							<div className="mt-1.5 flex flex-wrap gap-1.5">
								{active.length === 0 ? <span className="text-xs text-t3">No projects yet.</span> : null}
								{active.map((p) => {
									const on = projectIds.includes(p.id);
									return (
										<button key={p.id} type="button" aria-pressed={on} onClick={() => setProjectIds((ids) => (on ? ids.filter((x) => x !== p.id) : [...ids, p.id]))} className={cn('rounded-full border px-2.5 py-1 text-xs', on ? 'border-brand-600 bg-brand-100 text-brand-900' : 'border-border-strong text-t2 hover:bg-muted')}>
											{p.name}
										</button>
									);
								})}
							</div>
						</div>
						<div className="flex justify-end gap-2">
							<Button size="sm" variant="ghost" onClick={() => setInviting(false)}>Cancel</Button>
							<Button size="sm" variant="primary" loading={sending} onClick={() => void invite()}>Send invitation</Button>
						</div>
					</div>
				) : null}
				{people.length === 0 ? (
					<p className="mt-3 text-[13px] text-t3">Nobody from {client.name} can sign in yet.{canInvite ? ' Invite someone to give them access to their projects.' : ''}</p>
				) : (
					<ul className="mt-2 divide-y divide-border">
						{people.map((m) => (
							<li key={m.id}>
								<button type="button" onClick={() => setSelected(m.id === selected ? undefined : m.id)} className={cn('flex w-full items-center gap-3 rounded-sm px-1 py-2.5 text-left text-[13px] hover:bg-muted', m.id === selected && 'bg-muted')}>
									<Avatar name={m.name} tint={m.tint} src={m.avatarUrl} size="sm" />
									<span className="min-w-0 flex-1">
										<b className="block truncate">{m.name}</b>
										<span className="block truncate text-xs text-t2">{m.email}</span>
									</span>
									{m.status === 'Invited' ? <Pill tone="pending">Invited</Pill> : m.status === 'Deactivated' ? <Pill tone="closed">Deactivated</Pill> : null}
									<span className="text-xs text-t2">{m.projectIds?.length ?? 0} project{m.projectIds?.length === 1 ? '' : 's'} · {raisedBy(m.id).length} raised</span>
								</button>
							</li>
						))}
					</ul>
				)}
			</Card>

			<Card className="p-5">
				{person ? (
					<>
						<CardHeader title={person.name} />
						<h3 className="mt-3 text-xs font-semibold tracking-wider text-t2 uppercase">Projects</h3>
						<ul className="mt-1 divide-y divide-border">
							{active.map((p) => {
								const on = Boolean(person.projectIds?.includes(p.id));
								if (!on && !canStaff) return null;
								return (
									<li key={p.id} className="flex items-center gap-2.5 py-2 text-[13px]">
										<FolderKanban size={15} className="text-t3" aria-hidden />
										<span className={cn('min-w-0 flex-1 truncate', !on && 'text-t2')}>{p.name}</span>
										{canStaff ? (
											<Button size="sm" variant={on ? 'ghost' : 'soft'} className={on ? 'text-danger-fg' : undefined} onClick={() => { if (!on || window.confirm(`Remove ${person.name} from ${p.name}?`)) void actions.setProject(person, p, !on); }}>
												{on ? 'Remove' : 'Add'}
											</Button>
										) : null}
									</li>
								);
							})}
						</ul>
						<h3 className="mt-4 text-xs font-semibold tracking-wider text-t2 uppercase">Tickets raised</h3>
						{raisedBy(person.id).length === 0 ? (
							<p className="mt-2 text-[13px] text-t3">{person.name.split(' ')[0]} hasn’t raised any tickets yet.</p>
						) : (
							<ul className="mt-1 divide-y divide-border">
								{raisedBy(person.id).map((t) => (
									<li key={t.key}>
										<button type="button" onClick={() => onOpenTicket(t.key)} className="flex w-full items-center gap-2.5 py-2.5 text-left text-[13px] hover:underline">
											<span className="font-mono text-xs text-t2">{t.key}</span>
											<span className="min-w-0 flex-1 truncate">{t.title}</span>
											<PriorityPill priority={t.priority} />
											<StatusPill status={t.status} />
										</button>
									</li>
								))}
							</ul>
						)}
					</>
				) : (
					<EmptyState title="Choose a person">See the projects they can see and the tickets they raised.</EmptyState>
				)}
			</Card>
		</div>
	);
}
