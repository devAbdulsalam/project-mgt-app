// Team reads and writes, from whichever source is active.
//
// Live, the workspace's people come from the API (already loaded into the
// member directory by `MemberDirectoryGate`) and every change is a request;
// in mock mode the same calls go to the in-browser store, as they always did.
// Pages receive one shape and never ask which.

import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/api';
import { useDashboard } from '@/api/resources';
import { useDb } from '@/mocks/db';
import { statusCategory } from '@/mocks/seed';
import { isLiveApi } from '@/shared/lib/live-api';
import { useMemberDirectory } from '@/shared/lib/member-directory';
import { toast } from '@/shared/lib/toast-store';
import type { TeamMember } from '@/mocks/types';

export type AccessRole = NonNullable<TeamMember['accessRole']>;

export const accessRoles: readonly { id: AccessRole; label: string }[] = [
	{ id: 'owner', label: 'Owner' },
	{ id: 'admin', label: 'Admin' },
	{ id: 'member', label: 'Member' },
	{ id: 'viewer', label: 'Viewer' },
	{ id: 'client', label: 'Client' },
];

export const accessRoleLabel = (role: string | undefined) => accessRoles.find((r) => r.id === role)?.label ?? role ?? '';

const RANK: Record<AccessRole, number> = { client: 0, viewer: 0, member: 1, admin: 2, owner: 3 };

/** The people in the workspace, in the app's `TeamMember` shape. */
export function useTeamMembers(): TeamMember[] {
	const mock = useDb((s) => s.members);
	const directory = useMemberDirectory((s) => s.members);
	return isLiveApi() ? directory : mock;
}

interface MeResponse {
	permissions: string[];
	active_org: { role: string } | null;
}

/** What the signed-in person may do here, so the UI can hide what would only be refused. */
export function useMyAccess(orgSlug: string) {
	const live = isLiveApi();
	const query = useQuery({
		queryKey: ['auth', 'me', orgSlug],
		queryFn: ({ signal }) => api.get<MeResponse>('/auth/me', { query: { org: orgSlug }, signal }),
		enabled: live && Boolean(orgSlug),
		staleTime: 60_000,
	});
	const role = (query.data?.active_org?.role ?? 'viewer') as AccessRole;
	const effective = live ? role : ('owner' as AccessRole);
	return {
		/** Mock mode has no permissions to enforce. */
		can: (permission: string) => (live ? Boolean(query.data?.permissions.includes(permission)) : true),
		role: effective,
		/**
		 * Roles this person may hand out. There is one owner, so never that; and
		 * only the owner gives admin access.
		 */
		grantable: accessRoles.filter((r) => r.id !== 'owner' && (r.id !== 'admin' || effective === 'owner') && (!live || RANK[r.id] <= RANK[role])),
		/** Whether this person may change `target`: admins and the owner are the owner's to manage. */
		mayManage: (target: TeamMember) =>
			!live || ((target.accessRole !== 'admin' && target.accessRole !== 'owner') || effective === 'owner') && target.accessRole !== 'owner',
	};
}

/** Open tickets per person: the dashboard's workload live, the store's tickets in mock mode. */
export function useOpenCounts(orgSlug: string): (memberId: string) => number | undefined {
	const live = isLiveApi();
	const tickets = useDb((s) => s.tickets);
	const dashboard = useDashboard(orgSlug);
	return useCallback(
		(id) => {
			if (live) return dashboard.data ? (dashboard.data.workload.find((w) => w.user_id === id)?.open_count ?? 0) : undefined;
			return tickets.filter((t) => t.assigneeId === id && statusCategory[t.status] !== 'done').length;
		},
		[live, dashboard.data, tickets],
	);
}

/**
 * Whether an invitation can be resent yet. The server waits 10 minutes after
 * the first email and 30 after each resend, because an invitation that "never
 * came" is nearly always sitting in a spam folder; this only mirrors that so
 * the button can say how long is left.
 */
export function resendState(member: TeamMember, now: number): { ready: boolean; label: string; waitMin: number } {
	const at = member.resendAvailableAt;
	if (!at || at <= now) return { ready: true, label: 'Resend invite', waitMin: 0 };
	const waitMin = Math.max(1, Math.ceil((at - now) / 60_000));
	return { ready: false, label: `Resend in ${waitMin} min`, waitMin };
}

export const CHECK_SPAM_HINT = 'Ask them to check their inbox and their spam or junk folder for an email from us.';

export interface InviteRow {
	email: string;
	name?: string;
	role: AccessRole;
	/** For a client: the company they log in for (else taken from a chosen project's client). */
	clientId?: string;
	/** Projects they join straight away. */
	projectIds?: string[];
}

export interface TeamActions {
	/** Live only. Resolves to the rows the server refused, with why. */
	inviteLive: (rows: InviteRow[]) => Promise<{ email: string; message: string }[]>;
	setStatus: (member: TeamMember, status: 'Active' | 'Deactivated') => Promise<boolean>;
	setRole: (member: TeamMember, role: AccessRole, clientId?: string) => Promise<boolean>;
	resendInvite: (member: TeamMember) => Promise<void>;
	resetPassword: (member: TeamMember) => Promise<void>;
	/** Adds the person to a project, or takes them off it. */
	setProject: (member: TeamMember, project: { key: string; name: string }, on: boolean) => Promise<boolean>;
}

const messageOf = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

export function useTeamActions(orgSlug: string): TeamActions {
	const live = isLiveApi();
	const queryClient = useQueryClient();
	const setMockStatus = useDb((s) => s.setMemberStatus);
	const mockResend = useDb((s) => s.resendInvite);

	const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: ['org', orgSlug] }), [queryClient, orgSlug]);

	return {
		async inviteLive(rows) {
			const refused: { email: string; message: string }[] = [];
			for (const row of rows) {
				try {
					await api.post(`/orgs/${orgSlug}/members`, {
						json: {
							email: row.email,
							name: row.name || undefined,
							role: row.role,
							client_id: row.role === 'client' ? row.clientId || undefined : undefined,
							project_ids: row.projectIds?.length ? row.projectIds : undefined,
						},
					});
				} catch (err) {
					const fieldMessage = err instanceof ApiError ? Object.values(err.fieldErrors)[0]?.[0] : undefined;
					refused.push({ email: row.email, message: fieldMessage ?? messageOf(err, 'Could not send that invitation.') });
				}
			}
			await refresh();
			return refused;
		},

		async setStatus(member, status) {
			if (!live) {
				setMockStatus(member.id, status);
				return true;
			}
			try {
				await api.patch(`/orgs/${orgSlug}/members/${member.id}`, { json: { status: status === 'Active' ? 'active' : 'deactivated' } });
				await refresh();
				return true;
			} catch (err) {
				toast(messageOf(err, `Could not update ${member.name}.`), { tone: 'danger' });
				return false;
			}
		},

		async setRole(member, role, clientId) {
			try {
				await api.patch(`/orgs/${orgSlug}/members/${member.id}`, { json: role === 'client' ? { role, client_id: clientId } : { role } });
				await refresh();
				return true;
			} catch (err) {
				toast(messageOf(err, `Could not change ${member.name}'s role.`), { tone: 'danger' });
				return false;
			}
		},

		async resendInvite(member) {
			if (!live) {
				mockResend(member.id);
				toast('Invite resent', { tone: 'success' });
				return;
			}
			try {
				// No automatic retry: a 429 here means "wait several minutes", not "try again in a second".
				await api.post(`/orgs/${orgSlug}/members/${member.id}/resend-invite`, { retries: 0 });
				toast(`Invite resent to ${member.email}`, {
					tone: 'success',
					description: `${CHECK_SPAM_HINT} You can resend again in 30 minutes.`,
				});
			} catch (err) {
				if (err instanceof ApiError && err.code === 'resend_too_soon') {
					// The server's message already says who to ask, what to check and how long is left.
					toast('Invitation sent recently', { description: err.message });
				} else {
					toast(messageOf(err, 'Could not resend the invite.'), { tone: 'danger' });
				}
			}
			await refresh();
		},

		async setProject(member, project, on) {
			try {
				if (on) await api.put(`/orgs/${orgSlug}/projects/${project.key}/members/${member.id}`, { json: { role: 'contributor' } });
				else await api.del(`/orgs/${orgSlug}/projects/${project.key}/members/${member.id}`);
				await refresh();
				toast(on ? `${member.name} added to ${project.name}` : `${member.name} removed from ${project.name}`, { tone: 'success' });
				return true;
			} catch (err) {
				toast(messageOf(err, `Could not update ${member.name}'s projects.`), { tone: 'danger' });
				return false;
			}
		},

		async resetPassword(member) {
			if (live) {
				try {
					await api.post(`/orgs/${orgSlug}/members/${member.id}/password-reset`);
				} catch (err) {
					toast(messageOf(err, 'Could not send the reset link.'), { tone: 'danger' });
					return;
				}
			}
			toast('Password reset link sent', { tone: 'success', description: `Emailed to ${member.email}` });
		},
	};
}

export interface RolesDto {
	roles: { id: AccessRole; label: string; description: string; member_count: number; permissions: string[] }[];
	permissions: { id: string; group: string; label: string }[];
}

/** The fixed roles and what each may do. Live only: the mock matrix is its own toy. */
export const useRoles = (orgSlug: string) =>
	useQuery({
		queryKey: ['org', orgSlug, '/roles'],
		queryFn: ({ signal }) => api.get<RolesDto>(`/orgs/${orgSlug}/roles`, { signal }),
		enabled: isLiveApi() && Boolean(orgSlug),
		staleTime: 60_000,
	});
