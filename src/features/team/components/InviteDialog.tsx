import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { useState } from 'react';
import { useClients, useProjects } from '@/api/resources';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, X } from 'lucide-react';
import { Button, Dialog, Input, Select } from '@/shared/ui';
import { useDb } from '@/mocks/db';
import { useAuthStore } from '@/shared/lib/auth-store';
import { isLiveApi } from '@/shared/lib/live-api';
import { inviteBases } from '@/mocks/data';
import { cn } from '@/shared/lib/cn';
import { toast } from '@/shared/lib/toast-store';
import type { MemberRole } from '@/mocks/types';
import { useMyAccess, useTeamActions, useTeamMembers, type AccessRole } from '../hooks/useTeam';

const roles: MemberRole[] = ['Admin', 'Support agent', 'Field engineer', 'Developer', 'Viewer'];
const teamsByRole: Record<string, string> = { Admin: 'Operations', 'Support agent': 'Service desk', 'Field engineer': 'Field · Lagos', Developer: 'PayBridge', Viewer: 'Management' };

const schema = z.object({
	invites: z.array(z.object({ email: z.string().trim().email('Enter a valid email').or(z.literal('')), name: z.string().optional(), role: z.string(), base: z.string(), clientId: z.string().optional() })).min(1),
});
type V = z.infer<typeof schema>;

export function InviteDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
	const live = isLiveApi();
	const orgSlug = useAuthStore((s) => s.org)!.slug;
	const invite = useDb((s) => s.inviteMember);
	const members = useTeamMembers();
	const actions = useTeamActions(orgSlug);
	const access = useMyAccess(orgSlug);
	const liveRole = (r: string): AccessRole => (access.grantable.some((g) => g.id === r) ? (r as AccessRole) : 'member');
	const form = useForm<V>({ resolver: zodResolver(schema), defaultValues: { invites: [{ email: '', name: '', role: live ? 'Member' : 'Support agent', base: inviteBases[0]! }, { email: '', name: '', role: live ? 'Viewer' : 'Field engineer', base: inviteBases[1]! }] } });
	const { fields, append, remove } = useFieldArray({ control: form.control, name: 'invites' });
	const rowsNow = useWatch({ control: form.control, name: 'invites' });
	const wantsClient = live && rowsNow.some((r) => r.role === 'Client');
	const clientsQuery = useClients(wantsClient ? orgSlug : '');
	const projectsQuery = useProjects(live ? orgSlug : '');
	const [projectIds, setProjectIds] = useState<string[]>([]);
	const chosenProjects = (projectsQuery.data ?? []).filter((p) => projectIds.includes(p.id));
	/** A client's company can come from the project, when the project belongs to a client. */
	const projectClient = chosenProjects.find((p) => p.client_id)?.client_id ?? undefined;

	const submit = form.handleSubmit(async (v) => {
		const rows = v.invites.filter((i) => i.email);
		if (rows.length === 0) return form.setError('invites.0.email', { message: 'Add at least one email' });
		const dup = rows.find((r) => members.some((m) => m.email.toLowerCase() === r.email.toLowerCase()));
		if (dup) return form.setError(`invites.${v.invites.indexOf(dup)}.email`, { message: 'Already on the team' });
		if (live) {
			const missing = rows.find((r) => r.role === 'Client' && !r.clientId && !projectClient);
			if (missing) return form.setError(`invites.${v.invites.indexOf(missing)}.email`, { message: 'Choose the client company, or a project that belongs to a client' });
			const refused = await actions.inviteLive(rows.map((r) => ({ email: r.email, name: r.name, role: liveRole(r.role.toLowerCase()), clientId: r.clientId || undefined, projectIds })));
			refused.forEach((f) => form.setError(`invites.${v.invites.findIndex((i) => i.email === f.email)}.email`, { message: f.message }));
			const sent = rows.length - refused.length;
			if (sent) toast(`${sent} invite${sent === 1 ? '' : 's'} sent`, { tone: 'success', description: 'Invitees get an email with a link to join.' });
			if (refused.length === 0) { form.reset(); setProjectIds([]); onClose(); }
			return;
		}
		rows.forEach((r) => invite({ email: r.email, name: r.name ?? '', role: r.role as MemberRole, base: r.base, team: teamsByRole[r.role] ?? 'Operations' }));
		toast(`${rows.length} invite${rows.length === 1 ? '' : 's'} sent`, { tone: 'success', description: 'Invitees get an email and a WhatsApp message with the link.' });
		form.reset();
		onClose();
	});

	return (
		<Dialog open={open} onClose={onClose} title="Invite people" width="max-w-[820px]" footer={<div className="flex items-center justify-between"><span className="text-xs text-t2">{live ? 'Members see every ticket on their projects · clients see only what you share, and only admins by name' : 'Everyone is free during the trial · roles can be changed later'}</span><div className="flex gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>Send invites</Button></div></div>}>
			<form onSubmit={submit} className="space-y-3 px-5 py-5 sm:px-7">
				<div className={cn('hidden gap-2.5 text-xs font-semibold text-t2 sm:grid', live ? 'grid-cols-[1fr_1fr_160px_36px]' : 'grid-cols-[1fr_1fr_160px_160px_36px]')}><span>Email</span><span>Name (optional)</span><span>Role</span>{live ? null : <span>Base</span>}<span /></div>
				{fields.map((f, i) => {
					const err = form.formState.errors.invites?.[i]?.email?.message;
					return (
						<div key={f.id} className={cn('grid grid-cols-[1fr_36px] gap-2.5', live ? 'sm:grid-cols-[1fr_1fr_160px_36px]' : 'sm:grid-cols-[1fr_1fr_160px_160px_36px]')}>
							<div className="min-w-0"><Input type="email" placeholder="colleague@company.ng" className="h-9" invalid={!!err} aria-label={`Invite ${i + 1} email`} {...form.register(`invites.${i}.email`)} />{err ? <p role="alert" className="mt-1 text-xs text-danger">{err}</p> : null}</div>
							<button type="button" onClick={() => remove(i)} className="grid size-9 place-items-center rounded-sm text-t3 hover:bg-muted hover:text-t1 sm:order-last" aria-label={`Remove row ${i + 1}`}><X size={15} /></button>
							<Input placeholder="Full name" className="col-span-2 h-9 sm:col-span-1" aria-label={`Invite ${i + 1} name`} {...form.register(`invites.${i}.name`)} />
							<Select className="col-span-2 h-9 sm:col-span-1" aria-label={`Invite ${i + 1} role`} {...form.register(`invites.${i}.role`)}>{live ? access.grantable.map((r) => <option key={r.id}>{r.label}</option>) : roles.map((r) => <option key={r}>{r}</option>)}</Select>
							{live ? null : <Select className="col-span-2 h-9 sm:col-span-1" aria-label={`Invite ${i + 1} base`} {...form.register(`invites.${i}.base`)}>{inviteBases.map((b) => <option key={b}>{b}</option>)}</Select>}
							{live && rowsNow[i]?.role === 'Client' ? (
								<div className="col-span-2 flex items-center gap-2 sm:col-span-4">
									<span className="shrink-0 text-xs text-t2">Client company</span>
									<Select className="h-9 flex-1" aria-label={`Invite ${i + 1} client company`} {...form.register(`invites.${i}.clientId`)}>
										<option value="">{clientsQuery.isPending ? 'Loading clients…' : projectClient ? 'Same as the project’s client' : 'Choose a client'}</option>
										{(clientsQuery.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
									</Select>
								</div>
							) : null}
						</div>
					);
				})}
				{live ? (
					<fieldset className="rounded-[10px] border border-border p-3">
						<legend className="px-1 text-xs font-semibold text-t2">Add to projects</legend>
						{projectsQuery.isPending ? (
							<p className="text-xs text-t3">Loading projects…</p>
						) : (projectsQuery.data ?? []).length === 0 ? (
							<p className="text-xs text-t3">No projects yet. You can add people to projects later from their profile.</p>
						) : (
							<div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
								{(projectsQuery.data ?? []).map((p) => {
									const on = projectIds.includes(p.id);
									return (
										<button
											key={p.id}
											type="button"
											aria-pressed={on}
											onClick={() => setProjectIds((ids) => (on ? ids.filter((x) => x !== p.id) : [...ids, p.id]))}
											className={cn('rounded-full border px-2.5 py-1 text-xs', on ? 'border-brand-600 bg-brand-100 text-brand-900' : 'border-border-strong text-t2 hover:bg-muted')}
										>
											{p.name}
										</button>
									);
								})}
							</div>
						)}
						<p className="mt-2 text-[11px] text-t3">Everyone invited here joins the selected projects. Members see all tickets on them; clients see the tickets you share.</p>
					</fieldset>
				) : null}
				<button type="button" onClick={() => append({ email: '', name: '', role: 'Support agent', base: inviteBases[0]! })} className="flex items-center gap-1.5 text-xs text-brand-600 hover:underline"><Plus size={13} /> Add another</button>
			</form>
		</Dialog>
	);
}
