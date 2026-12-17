// Clients, from whichever source is active.
//
// A client is a company: its name, where it is, the people to talk to, the
// team's notes about it, and its tickets. The API keeps contacts and notes as
// separate resources; this assembles them onto the mock `ClientAccount` shape
// the pages (and the older visits and assets pages) share. The commercial
// fields on that type (plan, contract, invoices, sites) are left empty.

import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/api';
import { useDb } from '@/mocks/db';
import { statusCategory } from '@/mocks/seed';
import { isLiveApi } from '@/shared/lib/live-api';
import { toast } from '@/shared/lib/toast-store';
import type { ClientAccount, ClientContact, ClientNote, Contract, Tint, Ticket } from '@/mocks/types';
import { useClientContacts, useClientNotes, useClientStats, type ClientStatsDto } from '@/api/resources';
import type { TicketPage } from '@/features/tickets/api/contracts';
import { ticketDtoToDomain } from '@/features/tickets/api/mapper';

const TINTS: Tint[] = ['teal', 'blue', 'purple', 'green', 'orange', 'pink', 'info', 'lavender'];

/** Stable per client, so a card does not change colour between renders. */
function tintFor(id: string): Tint {
	let hash = 0;
	for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
	return TINTS[hash % TINTS.length];
}

const initialsOf = (name: string) =>
	name
		.split(/\s+/)
		.slice(0, 2)
		.map((w) => w[0]?.toUpperCase() ?? '')
		.join('');

const EMPTY_CONTRACT: Contract = {
	plan: '—',
	termStart: 0,
	termEnd: 0,
	feeMonthly: 0,
	hoursIncluded: 0,
	overageRate: 0,
	coverage: '',
	slaSummary: '',
	scope: '',
	excluded: '',
	documents: [],
};

/** The city a client is in, from its profile. */
const cityOf = (dto: ClientStatsDto) => dto.profile?.city ?? '';

/** The list view: enough for a card, without fetching each client's detail. */
function toSummary(dto: ClientStatsDto): ClientAccount {
	return {
		id: dto.id,
		name: dto.name,
		initials: initialsOf(dto.name),
		rc: dto.profile?.rc ?? '',
		industry: dto.industry ?? '',
		city: cityOf(dto),
		plan: 'Trial',
		status: 'Active',
		siteList: [],
		// Just the primary contact's name, which is all the list shows.
		contacts: dto.primary_contact
			? [{ id: 'primary', name: dto.primary_contact, role: 'Primary contact', primary: true, channel: 'email' }]
			: [],
		assetsCount: 0,
		hoursUsed: 0,
		hoursIncluded: 0,
		mrr: 0,
		renewalAt: 0,
		since: Date.parse(dto.created_at),
		accountManagerId: dto.profile?.account_manager_id ?? '',
		invoices: [],
		notes: [],
		contract: EMPTY_CONTRACT,
		tint: tintFor(dto.id),
	};
}

/** Counts the list page shows next to each client. */
export interface ClientFigures {
	open: number;
	p1: number;
}

export function useClientList(orgSlug: string) {
	const live = isLiveApi();
	const mock = useDb((s) => s.clientAccounts);
	const tickets = useDb((s) => s.tickets);
	const query = useClientStats(orgSlug);

	const clients = useMemo(() => (query.data ?? []).map(toSummary), [query.data]);

	const figures = useMemo(() => {
		const map = new Map<string, ClientFigures>();
		if (live) {
			for (const dto of query.data ?? []) map.set(dto.id, { open: dto.open_tickets, p1: dto.p1_open });
		} else {
			for (const c of mock) {
				const open = tickets.filter((t) => t.clientId === c.id && statusCategory[t.status] !== 'done');
				map.set(c.id, { open: open.length, p1: open.filter((t) => t.priority === 'P1').length });
			}
		}
		return (id: string): ClientFigures => map.get(id) ?? { open: 0, p1: 0 };
	}, [live, query.data, mock, tickets]);

	if (!live) return { clients: mock, figures, loading: false, error: null, refetch: () => {} };
	return { clients, figures, loading: query.isPending, error: query.error, refetch: () => void query.refetch() };
}

/** Every ticket for one client, newest activity first. */
function useClientTickets(orgSlug: string, clientId: string | undefined) {
	const live = isLiveApi();
	const mock = useDb((s) => s.tickets);

	const query = useQuery({
		queryKey: ['org', orgSlug, 'client-tickets', clientId],
		queryFn: async ({ signal }): Promise<Ticket[]> => {
			const page = await api.get<TicketPage>(`/orgs/${orgSlug}/tickets`, {
				query: { client_id: clientId, sort: 'updated', limit: 100 },
				signal,
			});
			return page.data.map(ticketDtoToDomain);
		},
		enabled: live && Boolean(clientId),
		staleTime: 15_000,
	});

	const tickets = useMemo(
		() => (live ? (query.data ?? []) : mock.filter((t) => t.clientId === clientId)).slice().sort((a, b) => b.updatedAt - a.updatedAt),
		[live, query.data, mock, clientId],
	);

	return { tickets, query };
}

/**
 * One client, with everything the detail page shows.
 *
 * Several requests rather than one: the API models these as separate resources,
 * and a bespoke "everything about a client" endpoint would be a second shape to
 * keep correct. They run in parallel and the page renders as they land.
 */
export function useClientDetail(orgSlug: string, clientId: string | undefined) {
	const live = isLiveApi();
	const mock = useDb((s) => s.clientAccounts.find((c) => c.id === clientId));

	const list = useClientStats(orgSlug);
	const contacts = useClientContacts(orgSlug, clientId);
	const notes = useClientNotes(orgSlug, clientId);
	const { tickets, query: ticketQuery } = useClientTickets(orgSlug, clientId);

	const client = useMemo<ClientAccount | undefined>(() => {
		if (!live) return mock;

		const base = (list.data ?? []).find((c) => c.id === clientId);
		if (!base) return undefined;

		const contactList = contacts.data ?? [];

		return {
			...toSummary(base),
			contacts: contactList.map<ClientContact>((c) => ({
				id: c.id,
				name: c.name,
				role: c.role ?? '',
				primary: c.is_primary,
				// The API does not record a preferred channel; infer the one we
				// actually have a way to reach them on.
				channel: c.phone ? 'phone' : 'email',
				phone: c.phone ?? undefined,
				email: c.email ?? undefined,
			})),

			notes: (notes.data ?? []).map<ClientNote>((n) => ({
				id: n.id,
				authorName: n.author_name ?? 'Someone',
				body: n.body,
				at: Date.parse(n.created_at),
			})),
		};
	}, [live, mock, list.data, clientId, contacts.data, notes.data]);

	// The client itself failing is fatal to the page; a section failing is not,
	// but must not read as "nothing there".
	const sectionError = [contacts, notes, ticketQuery].find((q) => q.error)?.error ?? null;

	return {
		client,
		tickets,
		loading: live && list.isPending,
		error: live ? list.error : null,
		sectionError: live ? sectionError : null,
		refetch: () => {
			void list.refetch();
			void contacts.refetch();
			void notes.refetch();
			void ticketQuery.refetch();
		},
	};
}

// -- Writes -----------------------------------------------------------------

export interface NewClientInput {
	name: string;
	rc: string;
	industry: string;
	city: string;
	contactName: string;
	contactPhone?: string;
	accountManagerId: string;
}

export function useClientActions(orgSlug: string) {
	const live = isLiveApi();
	const db = useDb();
	const queryClient = useQueryClient();

	const invalidate = () => queryClient.invalidateQueries({ queryKey: ['org', orgSlug] });

	const report = (err: unknown, fallback: string) =>
		toast(err instanceof ApiError ? err.message : fallback, { tone: 'danger' });

	return {
		/** Resolves to the new client, or undefined after telling the person why not. */
		async addClient(input: NewClientInput): Promise<{ id: string; name: string } | undefined> {
			if (!live) {
				// The mock store still models a plan; a new client starts without one.
				const c = db.addClient({ ...input, plan: 'Trial' });
				return { id: c.id, name: c.name };
			}
			try {
				const created = await api.post<{ id: string }>(`/orgs/${orgSlug}/clients`, {
					json: { name: input.name, industry: input.industry },
					idempotencyKey: crypto.randomUUID(),
				});

				// The API's client is thin; the rest of what the form collected
				// lives in its profile, and the person to call is a contact.
				await api.patch(`/orgs/${orgSlug}/clients/${created.id}`, {
					json: { profile: { rc: input.rc, city: input.city, account_manager_id: input.accountManagerId || null } },
				});
				try {
					await api.post(`/orgs/${orgSlug}/clients/${created.id}/contacts`, {
						json: { name: input.contactName, phone: input.contactPhone || undefined, role: 'Primary contact', is_primary: true },
					});
				} catch (err) {
					// The client exists; do not pretend the whole thing failed.
					report(err, 'The client was added, but its primary contact was not.');
				}

				await invalidate();
				return { id: created.id, name: input.name };
			} catch (err) {
				report(err, 'Could not add that client.');
				return undefined;
			}
		},

		async addContact(
			clientId: string,
			input: { name: string; role: string; channel: ClientContact['channel']; phone?: string; email?: string },
		): Promise<boolean> {
			if (!live) {
				db.addContact(clientId, { name: input.name, role: input.role, channel: input.channel, phone: input.phone, email: input.email, primary: false });
				return true;
			}
			try {
				await api.post(`/orgs/${orgSlug}/clients/${clientId}/contacts`, {
					// The API has no preferred channel; what it records is how to reach them.
					json: { name: input.name, role: input.role, phone: input.phone || undefined, email: input.email || undefined },
				});
				await invalidate();
				return true;
			} catch (err) {
				report(err, 'Could not add that contact.');
				return false;
			}
		},

		async addNote(clientId: string, body: string, actor: { id: string; name: string }): Promise<boolean> {
			if (!live) {
				db.addClientNote(clientId, body, actor);
				return true;
			}
			try {
				await api.post(`/orgs/${orgSlug}/clients/${clientId}/notes`, { json: { body: body.trim() } });
				await invalidate();
				return true;
			} catch (err) {
				report(err, 'Could not add that note.');
				return false;
			}
		},

	};
}

export function useAddClientMutation(orgSlug: string) {
	const actions = useClientActions(orgSlug);
	return useMutation({ mutationFn: actions.addClient });
}
