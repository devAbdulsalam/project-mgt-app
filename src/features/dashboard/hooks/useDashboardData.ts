// The dashboard's numbers, from whichever source is active.
//
// Live, `GET /orgs/{org}/dashboard/overview` computes everything in SQL over
// every ticket in the workspace. In mock mode the figures are derived from the
// in-browser store, as the page always did. The page receives one `DashboardData`
// either way and never asks which.

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api';
import type { Channel, Kpi } from '@/mocks/data';
import { useDb } from '@/mocks/db';
import { isLiveApi } from '@/shared/lib/live-api';
import type { TicketDto } from '@/features/tickets/api/contracts';
import { ticketDtoToDomain } from '@/features/tickets/api/mapper';
import { getDashboardData, type DashboardData, type Range, type SeriesPoint } from '../model';

interface OverviewDto {
	kpis: {
		open: number;
		open_at_start: number;
		resolved: number;
		created: number;
		first_response_min: number | null;
		first_response_min_previous: number | null;
	};
	series: { bucket: string; whatsapp: number; email: number; phone: number; portal: number; internal: number }[];
	top_clients: { id: string; name: string; industry: string | null; open_tickets: number }[];
	client_total: number;
	workload: { user_id: string; name: string; open_count: number; points: number }[];
	needs_attention: (TicketDto & { client?: { id: string; name: string | null } | null })[];
}

const CHANNELS: Channel[] = ['whatsapp', 'email', 'phone', 'portal'];

/** Same labels the mock series uses, so the chart reads identically in both modes. */
function bucketLabel(iso: string, range: Range, timeZone: string) {
	const d = new Date(iso);
	if (range === 'today') return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone }).format(d);
	if (range === '90d') {
		const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', timeZone }).format(d);
		const month = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone }).format(d);
		return `w/c ${day} ${month}`;
	}
	return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', timeZone }).format(d);
}

function duration(min: number | null) {
	if (min === null) return '—';
	if (min < 60) return `${min} min`;
	return `${Math.floor(min / 60)}h ${min % 60}m`;
}

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n)}`;

function fromDto(dto: OverviewDto, range: Range, timeZone: string): DashboardData {
	const k = dto.kpis;

	const openDelta = k.open_at_start > 0 ? Math.round(((k.open - k.open_at_start) / k.open_at_start) * 100) : null;
	const frtDelta = k.first_response_min !== null && k.first_response_min_previous !== null ? k.first_response_min - k.first_response_min_previous : null;

	const kpis: Kpi[] = [
		{
			id: 'open',
			label: 'Open tickets',
			value: String(k.open),
			icon: 'ticket',
			tint: 'teal',
			...(openDelta === null
				? { note: `${k.created} created this period` }
				: { trend: { direction: openDelta > 0 ? 'up' : openDelta < 0 ? 'down' : 'flat', label: `${signed(openDelta)}% vs start of period`, good: openDelta <= 0 } }),
		},
		{
			id: 'frt',
			label: 'First response',
			value: duration(k.first_response_min),
			icon: 'clock',
			tint: 'blue',
			...(frtDelta === null
				? { note: k.first_response_min === null ? 'No replies in this period' : 'Median · no earlier period to compare' }
				: { trend: { direction: frtDelta > 0 ? 'up' : frtDelta < 0 ? 'down' : 'flat', label: `${signed(frtDelta)} min vs previous period`, good: frtDelta <= 0 } }),
		},
		{ id: 'resolved', label: 'Resolved', value: String(k.resolved), icon: 'check', tint: 'green', note: 'Closed out this period' },
		{ id: 'created', label: 'New tickets', value: String(k.created), icon: 'plus', tint: 'yellow', note: 'Raised this period' },
	];

	const series: SeriesPoint[] = dto.series.map((p) => ({
		day: bucketLabel(p.bucket, range, timeZone),
		whatsapp: p.whatsapp,
		email: p.email,
		phone: p.phone,
		portal: p.portal,
	}));

	// Share of the four customer-facing channels; internal tickets are not a channel a customer chose.
	const totals = CHANNELS.map((channel) => ({ channel, n: dto.series.reduce((sum, p) => sum + p[channel], 0) }));
	const total = totals.reduce((sum, t) => sum + t.n, 0);
	const share = totals.map((t) => ({ channel: t.channel, pct: total ? Math.round((t.n / total) * 100) : 0 }));

	const peak = series.reduce<SeriesPoint | undefined>((best, p) => {
		const sum = p.whatsapp + p.email + p.phone + p.portal;
		return !best || sum > best.whatsapp + best.email + best.phone + best.portal ? p : best;
	}, undefined);
	const peakTotal = peak ? peak.whatsapp + peak.email + peak.phone + peak.portal : 0;

	const clientNames: Record<string, string> = {};
	const needsAttention = dto.needs_attention.map((t) => {
		if (t.client?.name) clientNames[t.key] = t.client.name;
		return ticketDtoToDomain(t);
	});

	return {
		kpis,
		series,
		share,
		clients: dto.top_clients.map((c) => ({
			id: c.id,
			name: c.name,
			industry: c.industry ?? 'Client',
			openTickets: c.open_tickets,
		})),
		clientTotal: dto.client_total,
		needsAttention,
		clientNames,
		workload: dto.workload.map((w) => ({ id: w.user_id, name: w.name, openCount: w.open_count, points: w.points })),
		note: peakTotal > 0 && peak ? `Busiest: ${peak.day} · ${peakTotal} tickets` : '',
	};
}

const EMPTY: DashboardData = {
	kpis: [],
	series: [],
	share: [],
	clients: [],
	clientTotal: 0,
	needsAttention: [],
	clientNames: {},
	note: '',
};

export interface DashboardState {
	data: DashboardData;
	loading: boolean;
	error: Error | null;
	refetch: () => Promise<unknown>;
}

export function useDashboardData(orgSlug: string, timeZone: string, range: Range, now: number): DashboardState {
	const live = isLiveApi();
	const tickets = useDb((s) => s.tickets);

	const query = useQuery({
		queryKey: ['dashboard-overview', orgSlug, range, timeZone],
		queryFn: ({ signal }) => api.get<OverviewDto>(`/orgs/${orgSlug}/dashboard/overview`, { query: { range, tz: timeZone }, signal }),
		enabled: live && Boolean(orgSlug),
		staleTime: 30_000,
	});

	const liveData = useMemo(() => (query.data ? fromDto(query.data, range, timeZone) : undefined), [query.data, range, timeZone]);
	const mockData = useMemo(() => (live ? undefined : getDashboardData(range, tickets, now)), [live, range, tickets, now]);

	if (!live) return { data: mockData!, loading: false, error: null, refetch: async () => {} };
	return { data: liveData ?? EMPTY, loading: query.isPending, error: (query.error as Error | null) ?? null, refetch: query.refetch };
}
