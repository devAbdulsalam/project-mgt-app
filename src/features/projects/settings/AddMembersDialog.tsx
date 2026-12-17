// Adding people to a project: pick from the workspace's members and pending
// invitations who are not on it yet, or invite someone new straight onto it.
//
// Admins and the owner are not offered: they already see every project.

import { useMemo, useState } from 'react';
import { Check, Mail, Search, UserPlus } from 'lucide-react';
import { Avatar, Button, Dialog, Input, Pill } from '@/shared/ui';
import { cn } from '@/shared/lib/cn';
import { isLiveApi } from '@/shared/lib/live-api';
import { toast } from '@/shared/lib/toast-store';
import type { Project, TeamMember } from '@/mocks/types';
import { accessRoleLabel, useMyAccess, useTeamActions } from '@/features/team/hooks/useTeam';

const EMAIL = /^\S+@\S+\.\S+$/;

export function AddMembersDialog({
	open,
	onClose,
	project,
	orgSlug,
	people,
	onAdd,
}: {
	open: boolean;
	onClose: () => void;
	project: Project;
	orgSlug: string;
	/** Everyone in the workspace. */
	people: TeamMember[];
	/** Adds these people to the project; resolves false when it failed (and said why). */
	onAdd: (ids: string[]) => Promise<boolean>;
}) {
	const live = isLiveApi();
	const access = useMyAccess(orgSlug);
	const team = useTeamActions(orgSlug);
	const [q, setQ] = useState('');
	const [picked, setPicked] = useState<Set<string>>(new Set());
	const [saving, setSaving] = useState(false);
	const [email, setEmail] = useState('');
	const [name, setName] = useState('');
	const [inviting, setInviting] = useState(false);

	const sorted = useMemo(() => {
		const needle = q.trim().toLowerCase();
		return people
			.filter((m) => !project.memberIds.includes(m.id))
			.filter((m) => m.status !== 'Deactivated')
			// Admins see every project already; adding them changes nothing.
			.filter((m) => !live || (m.accessRole !== 'admin' && m.accessRole !== 'owner'))
			.filter((m) => !needle || `${m.name} ${m.email} ${m.clientName ?? ''}`.toLowerCase().includes(needle))
			.sort((a, b) => a.name.localeCompare(b.name));
	}, [people, project.memberIds, q, live]);
	const active = sorted.filter((m) => m.status !== 'Invited');
	const pending = sorted.filter((m) => m.status === 'Invited');

	const reset = () => {
		setQ('');
		setPicked(new Set());
		setEmail('');
		setName('');
	};
	const close = () => {
		reset();
		onClose();
	};
	const toggle = (id: string) =>
		setPicked((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});

	const add = async () => {
		if (!picked.size) return;
		setSaving(true);
		const ok = await onAdd([...picked]);
		setSaving(false);
		if (!ok) return;
		toast(`${picked.size} ${picked.size === 1 ? 'person' : 'people'} added to ${project.name}`, { tone: 'success' });
		close();
	};

	const invite = async () => {
		if (!EMAIL.test(email.trim())) {
			toast('Enter a valid email address.', { tone: 'danger' });
			return;
		}
		if (people.some((m) => m.email.toLowerCase() === email.trim().toLowerCase())) {
			toast('That person is already in the workspace', { description: 'Find them in the list below and tick them instead.' });
			setQ(email.trim());
			return;
		}
		setInviting(true);
		const refused = await team.inviteLive([{ email: email.trim(), name: name.trim() || undefined, role: 'member', projectIds: [project.id] }]);
		setInviting(false);
		if (refused.length) {
			toast(refused[0]!.message, { tone: 'danger' });
			return;
		}
		toast(`Invitation sent to ${email.trim()}`, { tone: 'success', description: `They join ${project.name} as soon as they sign in.` });
		setEmail('');
		setName('');
	};

	const row = (m: TeamMember) => {
		const on = picked.has(m.id);
		const role = live ? accessRoleLabel(m.accessRole) : m.role;
		const detail = [m.email, m.accessRole === 'client' ? m.clientName : undefined].filter(Boolean).join(' · ');
		return (
			<li key={m.id}>
				<button
					type="button"
					onClick={() => toggle(m.id)}
					aria-pressed={on}
					className={cn('flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-left text-[13px] transition-colors', on ? 'bg-brand-100' : 'hover:bg-muted')}
				>
					<span className={cn('grid size-5 shrink-0 place-items-center rounded-[6px] border', on ? 'border-brand-600 bg-brand-600 text-white' : 'border-border-strong bg-white')} aria-hidden>
						{on ? <Check size={13} /> : null}
					</span>
					<Avatar name={m.name} tint={m.tint} src={m.avatarUrl} size="sm" />
					<span className="min-w-0 flex-1">
						<b className="block truncate font-semibold">{m.name}</b>
						<span className="block truncate text-xs text-t2">{detail}</span>
					</span>
					{role ? <Pill tone={m.accessRole === 'client' ? 'teal' : 'open'}>{role}</Pill> : null}
				</button>
			</li>
		);
	};

	return (
		<Dialog
			open={open}
			onClose={close}
			title={`Add people to ${project.name}`}
			width="max-w-[560px]"
			footer={
				<div className="flex items-center justify-between gap-3">
					<span className="text-xs text-t2">{picked.size ? `${picked.size} selected` : 'Tick the people to add'}</span>
					<div className="flex gap-2">
						<Button variant="ghost" onClick={close}>Cancel</Button>
						<Button variant="primary" disabled={!picked.size} loading={saving} onClick={() => void add()}>
							{picked.size ? `Add ${picked.size} ${picked.size === 1 ? 'person' : 'people'}` : 'Add people'}
						</Button>
					</div>
				</div>
			}
		>
			<div className="space-y-5 px-5 py-5 sm:px-6">
				{live && access.can('member.invite') ? (
					<section className="rounded-[12px] border border-border bg-muted/50 p-4">
						<h3 className="flex items-center gap-2 text-[13px] font-semibold"><UserPlus size={15} aria-hidden /> Invite someone new</h3>
						<p className="mt-0.5 text-xs text-t2">They get an email, join the workspace as a member and land on this project.</p>
						<div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
							<Input type="email" placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} leading={<Mail size={14} />} aria-label="Email to invite" className="h-9" />
							<Input placeholder="Full name (optional)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" className="h-9" />
							<Button variant="soft" loading={inviting} onClick={() => void invite()} disabled={!email.trim()}>Send invite</Button>
						</div>
					</section>
				) : null}

				<section>
					<Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or email" leading={<Search size={14} />} aria-label="Search people" className="h-10" autoFocus />
					<div className="mt-3 max-h-[340px] space-y-4 overflow-y-auto">
						{active.length ? (
							<div>
								<h4 className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-t3 uppercase">Team members · {active.length}</h4>
								<ul className="space-y-0.5">{active.map(row)}</ul>
							</div>
						) : null}
						{pending.length ? (
							<div>
								<h4 className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-t3 uppercase">Invited, not signed in yet · {pending.length}</h4>
								<ul className="space-y-0.5">{pending.map(row)}</ul>
							</div>
						) : null}
						{sorted.length === 0 ? (
							<p className="rounded-[10px] border border-dashed border-border px-4 py-6 text-center text-[13px] text-t2">
								{q ? `No one matching “${q}” who isn’t already on ${project.name}.` : `Everyone in the workspace is already on ${project.name}.`}
								{live && access.can('member.invite') ? ' Invite someone new above.' : ''}
							</p>
						) : null}
					</div>
					{live ? <p className="mt-3 text-xs text-t3">Admins aren’t listed: they already see every project.</p> : null}
				</section>
			</div>
		</Dialog>
	);
}
