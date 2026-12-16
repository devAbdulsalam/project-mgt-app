import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { ArrowUpDown, ChevronDown, ChevronRight, Download, Plus, Search } from 'lucide-react';
import { AppShell, MobileHeader } from '@/shared/layouts/AppShell';
import { Avatar, Button, Card, EmptyState, FilterChip, Menu } from '@/shared/ui';
import { useAuthStore } from '@/shared/lib/auth-store';
import { downloadCsv } from '@/shared/lib/csv';
import { toast } from '@/shared/lib/toast-store';
import type { ClientsSearch } from '../model';
import { AddClientDialog } from '../components/ClientDialogs';
import { useClientList } from '../api';

const sortLabel: Record<ClientsSearch['sort'], string> = { name: 'Name', open: 'Open tickets' };

export function ClientsPage() {
	const org = useAuthStore((s) => s.org)!;
	const navigate = useNavigate();
	const search = useSearch({ from: '/authed/$org/customers' });
	const { clients, figures, loading, error, refetch } = useClientList(org.slug);
	const [adding, setAdding] = useState(false);
	const setSearch = (patch: Partial<ClientsSearch>) => navigate({ to: '/$org/customers', params: { org: org.slug }, search: { ...search, ...patch }, replace: true });

	const openCount = (id: string) => figures(id).open;
	const primaryContact = (c: (typeof clients)[number]) => c.contacts.find((k) => k.primary) ?? c.contacts[0];
	const list = useMemo(
		() =>
			clients
				.filter((c) => !search.q || `${c.name} ${c.contacts.map((k) => k.name).join(' ')}`.toLowerCase().includes(search.q.toLowerCase()))
				.filter((c) => !search.industry || c.industry === search.industry)
				.filter((c) => !search.city || c.city === search.city)
				.sort((a, b) => (search.sort === 'open' ? openCount(b.id) - openCount(a.id) : a.name.localeCompare(b.name))),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[clients, search, figures],
	);
	const industries = Array.from(new Set(clients.map((c) => c.industry).filter(Boolean)));
	const cities = Array.from(new Set(clients.map((c) => c.city).filter(Boolean)));

	const exportCsv = () => {
		downloadCsv('clients.csv', [
			['Client', 'Industry', 'City', 'Primary contact', 'Open tickets'],
			...list.map((c) => [c.name, c.industry, c.city, primaryContact(c)?.name ?? '', openCount(c.id)]),
		]);
		toast(`Exported ${list.length} clients`, { tone: 'success' });
	};

	return (
		<AppShell
			meta={{ title: 'Clients', subtitle: `${clients.length} client${clients.length === 1 ? '' : 's'}` }}
			mobileHeader={<MobileHeader><div className="flex items-center justify-between"><h1 className="text-xl font-semibold">Clients</h1><button type="button" onClick={() => setAdding(true)} className="flex h-8 items-center gap-1 rounded-full bg-white px-3 text-[13px] font-semibold text-brand-900"><Plus size={14} /> Add</button></div><label className="input mt-3 h-10 border-transparent bg-white/10 text-white"><Search size={15} className="text-on-dark-muted" aria-hidden /><input value={search.q ?? ''} onChange={(e) => setSearch({ q: e.target.value || undefined })} placeholder="Search clients" className="min-w-0 flex-1 bg-transparent text-white outline-none placeholder:text-on-dark-muted" aria-label="Search clients" /></label></MobileHeader>}
		>
			<div className="hidden flex-wrap items-start justify-between gap-4 lg:flex">
				<div><h2 className="text-[22px] font-semibold">Clients</h2><p className="text-[13px] text-t2">The companies you work for, the people to talk to, and their tickets.</p></div>
				<div className="flex items-center gap-2.5">
					<Button onClick={exportCsv}><Download size={15} aria-hidden /> Export</Button>
					<Button variant="primary" onClick={() => setAdding(true)}><Plus size={15} aria-hidden /> Add client</Button>
				</div>
			</div>

			<div className="mt-0 hidden flex-wrap items-center gap-2 lg:mt-4 lg:flex">
				<label className="input h-[30px] w-[360px] text-xs"><Search size={13} className="text-t2" aria-hidden /><input value={search.q ?? ''} onChange={(e) => setSearch({ q: e.target.value || undefined })} placeholder="Search by name or contact…" className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-t3" aria-label="Search clients" /></label>
				<Menu width="w-48" trigger={({ toggle, buttonProps }) => <FilterChip label="Industry" value={search.industry ?? 'All'} active={!!search.industry} onClick={toggle} onClear={() => setSearch({ industry: undefined })} buttonProps={buttonProps} />} items={industries.map((i) => ({ key: i, label: i, selected: search.industry === i, onSelect: () => setSearch({ industry: search.industry === i ? undefined : i }) }))} />
				<Menu width="w-44" trigger={({ toggle, buttonProps }) => <FilterChip label="City" value={search.city ?? 'All'} active={!!search.city} onClick={toggle} onClear={() => setSearch({ city: undefined })} buttonProps={buttonProps} />} items={cities.map((c) => ({ key: c, label: c, selected: search.city === c, onSelect: () => setSearch({ city: search.city === c ? undefined : c }) }))} />
				<Menu align="end" width="w-44" className="ms-auto" trigger={({ toggle, buttonProps }) => <Button size="sm" onClick={toggle} {...buttonProps}><ArrowUpDown size={12} aria-hidden /> Sort: {sortLabel[search.sort]} <ChevronDown size={12} aria-hidden /></Button>} items={(['name', 'open'] as const).map((s) => ({ key: s, label: sortLabel[s], selected: search.sort === s, onSelect: () => setSearch({ sort: s }) }))} />
			</div>

			{loading ? <Card className="mt-4"><EmptyState title="Loading clients…" /></Card> : null}
			{error ? <Card className="mt-4"><EmptyState title="Could not load clients" action={<Button variant="primary" onClick={refetch}>Try again</Button>}>{error instanceof Error ? error.message : 'Something went wrong.'}</EmptyState></Card> : null}
			{!loading && !error && clients.length === 0 ? <Card className="mt-4"><EmptyState title="No clients yet" action={<Button variant="primary" onClick={() => setAdding(true)}>Add the first client</Button>}>Add the companies you work for to keep their contacts, notes and tickets together.</EmptyState></Card> : null}
			{!loading && !error && clients.length > 0 && list.length === 0 ? <Card className="mt-4"><EmptyState title="No clients match" /></Card> : null}

			<Card className="mt-4 hidden overflow-x-auto lg:block" data-tour="clients-table">
				{list.length ? (
					<table className="w-full text-[13px]">
						<thead><tr className="bg-muted text-left text-[11px] font-semibold tracking-wider text-t2 uppercase"><th className="px-4 py-3">Client</th><th className="px-4 py-3">Industry · City</th><th className="px-4 py-3">Primary contact</th><th className="px-4 py-3">Open tickets</th><th className="w-8" /></tr></thead>
						<tbody>
							{list.map((c) => {
								const open = openCount(c.id);
								const p1 = figures(c.id).p1;
								const contact = primaryContact(c);
								return (
									<tr key={c.id} className="cursor-pointer border-t border-border hover:bg-[#fafbfc]" onClick={() => navigate({ to: '/$org/customers/$clientId', params: { org: org.slug, clientId: c.id }, search: {} })}>
										<td className="px-4 py-3"><div className="flex items-center gap-3"><Avatar name={c.name} tint={c.tint} size="lg" /><b className="block">{c.name}</b></div></td>
										<td className="px-4 py-3"><div>{c.industry || '—'}</div><div className="text-xs text-t2">{c.city}</div></td>
										<td className="px-4 py-3">{contact ? <><div>{contact.name}</div><div className="text-xs text-t2">{contact.phone ?? contact.email ?? ''}</div></> : <span className="text-t3">—</span>}</td>
										<td className="tabular px-4 py-3"><b>{open}</b>{p1 ? <span className="ms-1 text-xs text-danger-fg">{p1} P1</span> : null}</td>
										<td className="px-2 py-3 text-t3"><ChevronRight size={16} /></td>
									</tr>
								);
							})}
						</tbody>
					</table>
				) : null}
			</Card>

			<div className="space-y-3 lg:hidden" data-tour="m-clients">
				{list.map((c) => (
					<Link key={c.id} to="/$org/customers/$clientId" params={{ org: org.slug, clientId: c.id }} search={{}} className="flex items-center gap-3 rounded-md bg-white p-3.5 shadow-card"><Avatar name={c.name} tint={c.tint} size="lg" /><div className="min-w-0 flex-1"><b className="block truncate text-[15px]">{c.name}</b><span className="block truncate text-xs text-t2">{[c.industry, c.city, `${openCount(c.id)} open`].filter(Boolean).join(' · ')}</span></div><ChevronRight size={16} className="text-t3" aria-hidden /></Link>
				))}
			</div>

			<AddClientDialog open={adding} onClose={() => setAdding(false)} onCreated={(id) => navigate({ to: '/$org/customers/$clientId', params: { org: org.slug, clientId: id }, search: {} })} />
		</AppShell>
	);
}
