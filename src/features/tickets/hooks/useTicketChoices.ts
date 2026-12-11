import { useQuery } from '@tanstack/react-query';
import { api } from '@/api';
import { isLiveApi } from '@/shared/lib/live-api';
import { useAuthStore } from '@/shared/lib/auth-store';
import type { TicketChoiceDto } from '../api/contracts';

/** Existing tickets to choose from, optionally within one project and narrowed by a search. */
export function useTicketChoices(projectKey: string | undefined, search = '', enabled = true) {
	const org = useAuthStore((s) => s.org?.slug) ?? '';
	const q = search.trim();
	return useQuery({
		queryKey: ['tickets', 'choices', org, projectKey ?? '', q],
		queryFn: async ({ signal }) =>
			(
				await api.get<{ data: TicketChoiceDto[] }>(`/orgs/${org}/ticket-choices`, {
					query: { project: projectKey || undefined, q: q || undefined, limit: 50 },
					signal,
				})
			).data,
		enabled: isLiveApi() && enabled && Boolean(org),
		staleTime: 15_000,
	});
}
