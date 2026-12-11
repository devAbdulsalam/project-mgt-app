import { useEffect, type ReactNode } from 'react';
import { useMembers } from '@/api/resources';
import { isLiveApi } from '@/shared/lib/live-api';
import { useAuthStore } from '@/shared/lib/auth-store';
import { memberDtoToDomain, useMemberDirectory } from '@/shared/lib/member-directory';

/**
 * Loads the workspace's members before the pages that name them render.
 *
 * Assignees, leads and authors arrive from the API as ids; without the
 * directory every one of them would render as "unassigned". If the request
 * fails the app still renders — names degrade, nothing else does. A client
 * login never sees the team, so for one there is nothing to load.
 */
export function MemberDirectoryGate({ orgSlug, children }: { orgSlug: string; children: ReactNode }) {
	const live = isLiveApi();
	const isClient = useAuthStore((s) => s.org?.memberRole === 'client');
	const query = useMembers(isClient ? '' : orgSlug);
	const set = useMemberDirectory((s) => s.set);

	useEffect(() => {
		if (query.data) set(query.data.map(memberDtoToDomain));
	}, [query.data, set]);

	if (live && !isClient && query.isPending) return null;
	return <>{children}</>;
}
