// What the signed-in person is in the current workspace. The API enforces all
// of this; the UI reads it only to avoid offering what would be refused.

import { useAuthStore } from './auth-store';
import { isLiveApi } from './live-api';

export interface WorkspaceRole {
	/** owner, admin, member, viewer or client. Mock data counts as admin. */
	role: string;
	/** Owners and admins: see every project, assign anyone, run org-wide reports. */
	isAdmin: boolean;
	/** A client's login: raises tickets, never sees who works them. */
	isClient: boolean;
	clientId: string | null;
	userId: string;
}

export function useWorkspaceRole(): WorkspaceRole {
	const org = useAuthStore((s) => s.org);
	const userId = useAuthStore((s) => s.user?.id ?? '');
	const role = isLiveApi() ? (org?.memberRole ?? 'member') : 'admin';
	return {
		role,
		isAdmin: role === 'owner' || role === 'admin',
		isClient: role === 'client',
		clientId: org?.clientId ?? null,
		userId,
	};
}
