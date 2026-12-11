// A client's own people: the colleagues at their company who can raise and
// follow tickets. Backed by /client-team, which only ever touches the signed-in
// client's company and only ever grants the client role.

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus, UserX } from 'lucide-react';
import { api, ApiError } from '@/api';
import type { MemberDto } from '@/api/resources';
import { AppShell, MobileHeader } from '@/shared/layouts/AppShell';
import { Avatar, Button, Card, Input } from '@/shared/ui';
import { useAuthStore } from '@/shared/lib/auth-store';
import { toast } from '@/shared/lib/toast-store';

const messageOf = (err: unknown, fallback: string) => {
	if (!(err instanceof ApiError)) return fallback;
	return Object.values(err.fieldErrors)[0]?.[0] ?? err.message;
};

export function ClientTeamPage() {
	const org = useAuthStore((s) => s.org)!;
	const me = useAuthStore((s) => s.user?.id);
	const queryClient = useQueryClient();
	const key = ['org', org.slug, '/client-team'] as const;
	const [email, setEmail] = useState('');
	const [name, setName] = useState('');

	const team = useQuery({
		queryKey: key,
		queryFn: async ({ signal }) => (await api.get<{ data: MemberDto[] }>(`/orgs/${org.slug}/client-team`, { signal })).data,
	});
	const invite = useMutation({
		mutationFn: () => api.post(`/orgs/${org.slug}/client-team`, { json: { email: email.trim(), name: name.trim() || undefined } }),
		onSuccess: () => {
			toast('Invitation sent', { tone: 'success', description: `${email.trim()} gets an email with a link to join.` });
			setEmail('');
			setName('');
			void queryClient.invalidateQueries({ queryKey: key });
		},
		onError: (err) => toast(messageOf(err, 'Could not send that invitation.'), { tone: 'danger' }),
	});
	const remove = useMutation({
		mutationFn: (m: MemberDto) => api.del(`/orgs/${org.slug}/client-team/${m.id}`),
		onSuccess: (_r, m) => {
			toast(`${m.name || m.email} no longer has access`);
			void queryClient.invalidateQueries({ queryKey: key });
		},
		onError: (err) => toast(messageOf(err, 'Could not remove that person.'), { tone: 'danger' }),
	});

	const people = (team.data ?? []).filter((m) => m.status !== 'deactivated');
	const company = team.data?.find((m) => m.client_name)?.client_name;

	return (
		<AppShell
			meta={{ title: 'My team', subtitle: company ? `People at ${company} who can raise and follow tickets` : undefined }}
			mobileHeader={
				<MobileHeader>
					<h1 className="text-xl font-semibold">My team</h1>
				</MobileHeader>
			}
		>
			<div className="grid max-w-[880px] gap-4">
				<Card className="p-5">
					<h2 className="text-[15px] font-semibold">Add a colleague</h2>
					<p className="mt-1 text-[13px] text-t2">
						They can raise tickets, follow your company's tickets and reply on them — the same access you have.
					</p>
					<form
						className="mt-4 grid gap-2.5 sm:grid-cols-[1fr_1fr_auto]"
						onSubmit={(e) => {
							e.preventDefault();
							if (email.trim()) invite.mutate();
						}}
					>
						<Input type="email" required placeholder="colleague@company.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email" />
						<Input placeholder="Full name (optional)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" />
						<Button variant="primary" type="submit" loading={invite.isPending}>
							<UserPlus size={14} aria-hidden /> Invite
						</Button>
					</form>
				</Card>

				<Card className="overflow-hidden">
					{team.isPending ? (
						<p className="p-5 text-[13px] text-t2">Loading…</p>
					) : team.isError ? (
						<p className="p-5 text-[13px] text-t2">Could not load your team.</p>
					) : (
						<ul className="divide-y divide-border">
							{people.map((m) => (
								<li key={m.id} className="flex items-center gap-3 px-5 py-3 text-[13px]">
									<Avatar name={m.name || m.email} src={m.avatar_url ?? undefined} size="sm" />
									<span className="min-w-0 flex-1">
										<b className="block truncate">
											{m.name || m.email}
											{m.id === me ? <span className="ms-1.5 font-normal text-t3">(you)</span> : null}
										</b>
										<span className="text-xs text-t2">
											{m.email}
											{m.status === 'invited' ? ' · invitation sent' : ''}
										</span>
									</span>
									{m.id === me ? null : (
										<Button
											size="sm"
											variant="ghost"
											className="text-danger-fg"
											onClick={() => {
												if (window.confirm(`Remove ${m.name || m.email}? They lose access straight away.`)) remove.mutate(m);
											}}
										>
											<UserX size={14} aria-hidden /> Remove
										</Button>
									)}
								</li>
							))}
						</ul>
					)}
				</Card>
			</div>
		</AppShell>
	);
}
