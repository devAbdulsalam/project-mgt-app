import { useState } from 'react';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { ChevronLeft, FolderKanban, Mail, MessageSquare, Phone, Plus } from 'lucide-react';
import { AppShell, MobileHeader } from '@/shared/layouts/AppShell';
import { Avatar, Button, Card, CardHeader, EmptyState, LineTabs, Pill, PriorityPill, StatusPill } from '@/shared/ui';
import { useAuthStore } from '@/shared/lib/auth-store';
import { memberById } from '@/mocks/db';
import { statusCategory } from '@/mocks/seed';
import type { ClientContact } from '@/mocks/types';
import { relativeTime, useNow } from '@/shared/lib/time';
import { TicketDetail } from '@/features/tickets/components/TicketDetail';
import { CreateTicketDialog } from '@/features/tickets/components/CreateTicketDialog';
import { useProjectList } from '@/features/projects/hooks/useProjectList';
import { useClientDetail } from '../api';
import type { ClientDetailSearch, ClientTab } from '../model';
import { AddContactDialog, NoteComposer } from '../components/ClientDialogs';
import { ClientPeople } from '../components/ClientPeople';

/** A real link for each way the contact can be reached. */
function ContactLinks({ contact }: { contact: ClientContact }) {
	const phone = contact.phone?.replace(/[^\d+]/g, '');
	return (
		<span className="flex shrink-0 items-center gap-1">
			{phone ? (
				<a href={`tel:${phone}`} className="grid size-8 place-items-center rounded-full text-t3 hover:bg-muted hover:text-t1" aria-label={`Call ${contact.name}`}>
					<Phone size={15} />
				</a>
			) : null}
			{phone && contact.channel === 'whatsapp' ? (
				<a href={`https://wa.me/${phone.replace(/^\+/, '')}`} target="_blank" rel="noreferrer" className="grid size-8 place-items-center rounded-full text-t3 hover:bg-muted hover:text-t1" aria-label={`WhatsApp ${contact.name}`}>
					<MessageSquare size={15} />
				</a>
			) : null}
			{contact.email ? (
				<a href={`mailto:${contact.email}`} className="grid size-8 place-items-center rounded-full text-t3 hover:bg-muted hover:text-t1" aria-label={`Email ${contact.name}`}>
					<Mail size={15} />
				</a>
			) : null}
		</span>
	);
}

function ContactRow({ contact }: { contact: ClientContact }) {
	return (
		<li className="flex items-center gap-3 py-3 text-[13px]">
			<Avatar name={contact.name} tint="teal" size="sm" />
			<div className="min-w-0 flex-1">
				<b className="block">
					{contact.name}
					{contact.primary ? <Pill tone="teal" className="ms-2">Primary</Pill> : null}
				</b>
				{contact.role ? <span className="text-xs text-t2">{contact.role}</span> : null}
				<div className="text-xs text-t2">{[contact.phone, contact.email].filter(Boolean).join(' · ')}</div>
			</div>
			<ContactLinks contact={contact} />
		</li>
	);
}

export function ClientDetailPage() {
	const org = useAuthStore((s) => s.org)!;
	const { clientId } = useParams({ from: '/authed/$org/customers/$clientId' });
	const search = useSearch({ from: '/authed/$org/customers/$clientId' });
	const navigate = useNavigate();
	const { client, tickets, loading, error, sectionError, refetch } = useClientDetail(org.slug, clientId);
	const { projects } = useProjectList(org.slug);
	const now = useNow(60_000);
	const [creating, setCreating] = useState(false);
	const [contactDialog, setContactDialog] = useState(false);

	const setSearch = (patch: Partial<ClientDetailSearch>) => navigate({ to: '/$org/customers/$clientId', params: { org: org.slug, clientId }, search: { ...search, ...patch }, replace: true });

	if (loading) {
		return <AppShell meta={{ title: 'Client' }}><Card><EmptyState title="Loading client…" /></Card></AppShell>;
	}

	if (error) {
		return <AppShell meta={{ title: 'Client' }}><Card><EmptyState title="Could not load this client" action={<Button variant="primary" onClick={refetch}>Try again</Button>}>{error instanceof Error ? error.message : 'Something went wrong.'}</EmptyState></Card></AppShell>;
	}

	if (!client) {
		return (
			<AppShell meta={{ title: 'Client not found' }}><Card><EmptyState title="No client with that id" action={<Link to="/$org/customers" params={{ org: org.slug }} search={{}}><Button variant="primary">Back to clients</Button></Link>} /></Card></AppShell>
		);
	}

	const open = tickets.filter((t) => statusCategory[t.status] !== 'done');
	const manager = memberById(client.accountManagerId);
	const clientProjects = projects.filter((p) => p.clientId === client.id && !p.archived);
	const place = [client.industry, client.city].filter(Boolean).join(' · ');
	const tabs: { key: ClientTab; label: string; count?: number }[] = [
		{ key: 'overview', label: 'Overview' },
		{ key: 'people', label: 'People' },
		{ key: 'tickets', label: 'Tickets', count: open.length },
		{ key: 'contacts', label: 'Contacts', count: client.contacts.length },
		{ key: 'notes', label: 'Notes', count: client.notes.length },
	];

	const header = (
		<div className="flex flex-wrap items-start gap-4">
			<Avatar name={client.name} tint={client.tint} size="lg" className="size-16 text-lg" />
			<div className="min-w-0 flex-1">
				<h2 className="text-[22px] font-semibold">{client.name}</h2>
				<p className="text-[13px] text-t2">
					{[place, manager ? `Account manager: ${manager.name}` : '', client.since ? `Client since ${new Date(client.since).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}` : ''].filter(Boolean).join(' · ')}
				</p>
			</div>
			<Button variant="primary" onClick={() => setCreating(true)}><Plus size={15} aria-hidden /> New ticket</Button>
		</div>
	);

	const ticketList = (list: typeof tickets) => (
		<ul className="mt-2 divide-y divide-border">
			{list.map((t) => (
				<li key={t.key}>
					<button type="button" onClick={() => setSearch({ panel: t.key })} className="flex w-full items-center gap-2.5 py-2.5 text-left text-[13px] hover:underline">
						<span className="font-mono text-xs text-t2">{t.key}</span>
						<span className="min-w-0 flex-1 truncate">{t.title}</span>
						<PriorityPill priority={t.priority} />
						<StatusPill status={t.status} />
					</button>
				</li>
			))}
		</ul>
	);

	return (
		<AppShell meta={{ title: client.name, subtitle: place ? `Clients › ${place}` : 'Clients' }} mobileHeader={<MobileHeader className={search.panel ? 'hidden' : undefined}><Link to="/$org/customers" params={{ org: org.slug }} search={{}} className="flex items-center gap-1 text-[13px] text-on-dark-muted"><ChevronLeft size={16} /> Clients</Link><h1 className="mt-1 text-xl font-semibold">{client.name}</h1><p className="text-xs text-on-dark-muted">{[client.city, `${open.length} open`].filter(Boolean).join(' · ')}</p></MobileHeader>}>
			<div className="hidden lg:block">{header}</div>
			{sectionError ? <div role="alert" className="mt-4 flex items-center gap-3 rounded-sm bg-danger-bg px-4 py-2.5 text-[13px] text-danger-fg">Some of this client's details did not load, so they may look empty.<Button size="sm" onClick={refetch}>Try again</Button></div> : null}
			<LineTabs items={tabs} value={search.tab} onChange={(tab) => setSearch({ tab })} className="mt-5" ariaLabel="Client sections" />

			{search.tab === 'overview' ? (
				<div className="mt-5 grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">
					<div className="space-y-4">
						<Card className="p-5">
							<CardHeader title="Contacts" action={<button type="button" className="text-[13px] text-brand-600 hover:underline" onClick={() => setContactDialog(true)}>+ Add</button>} />
							{client.contacts.length === 0 ? <p className="mt-3 text-[13px] text-t3">No contacts yet.</p> : <ul className="mt-1 divide-y divide-border">{client.contacts.slice(0, 4).map((k) => <ContactRow key={k.id} contact={k} />)}</ul>}
						</Card>
						<Card className="p-5">
							<CardHeader title="Projects" />
							{clientProjects.length === 0 ? (
								<p className="mt-3 text-[13px] text-t3">No projects for this client.</p>
							) : (
								<ul className="mt-2 divide-y divide-border">
									{clientProjects.map((p) => (
										<li key={p.id}>
											<Link to="/$org/projects/$projectKey/overview" params={{ org: org.slug, projectKey: p.key }} className="flex items-center gap-2.5 py-2.5 text-[13px] hover:underline">
												<FolderKanban size={15} className="text-t3" aria-hidden />
												<span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
												<span className="font-mono text-xs text-t2">{p.key}</span>
											</Link>
										</li>
									))}
								</ul>
							)}
						</Card>
					</div>
					<div className="space-y-4">
						<Card className="p-5">
							<CardHeader title="Recent tickets" action={tickets.length ? <button type="button" className="text-[13px] text-brand-600 hover:underline" onClick={() => setSearch({ tab: 'tickets' })}>All {tickets.length}</button> : undefined} />
							{tickets.length === 0 ? <p className="mt-3 text-[13px] text-t3">No tickets for this client yet.</p> : ticketList(tickets.slice(0, 5))}
						</Card>
						<Card className="p-5">
							<CardHeader title="Latest note" action={<button type="button" className="text-[13px] text-brand-600 hover:underline" onClick={() => setSearch({ tab: 'notes' })}>{client.notes.length ? 'All notes' : 'Add a note'}</button>} />
							{client.notes[0] ? (
								<div className="mt-3 rounded-[10px] bg-muted px-3.5 py-3 text-[13px]"><div className="mb-1 text-xs text-t2"><b className="text-t1">{client.notes[0].authorName}</b> · {relativeTime(client.notes[0].at, now)}</div>{client.notes[0].body}</div>
							) : (
								<p className="mt-3 text-[13px] text-t3">No notes yet.</p>
							)}
						</Card>
					</div>
				</div>
			) : null}

			{search.tab === 'people' ? (
				<ClientPeople orgSlug={org.slug} client={client} projects={projects} tickets={tickets} onOpenTicket={(key) => setSearch({ panel: key })} />
			) : null}

			{search.tab === 'tickets' ? (
				<Card className="mt-5 overflow-x-auto">
					{tickets.length === 0 ? <EmptyState title="No tickets for this client" action={<Button variant="primary" onClick={() => setCreating(true)}>New ticket</Button>} /> : (
						<table className="w-full text-[13px]"><thead><tr className="bg-muted text-left text-[11px] font-semibold tracking-wider text-t2 uppercase"><th className="px-4 py-3">Key</th><th className="px-4 py-3">Subject</th><th className="px-4 py-3">Priority</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Assignee</th><th className="px-4 py-3">Updated</th></tr></thead>
							<tbody>{tickets.map((t) => <tr key={t.key} className="cursor-pointer border-t border-border hover:bg-[#fafbfc]" onClick={() => setSearch({ panel: t.key })}><td className="px-4 py-3 font-mono text-xs text-t2">{t.key}</td><td className="px-4 py-3"><b>{t.title}</b><div className="text-xs text-t2">{t.category}</div></td><td className="px-4 py-3"><PriorityPill priority={t.priority} /></td><td className="px-4 py-3"><StatusPill status={t.status} /></td><td className="px-4 py-3">{memberById(t.assigneeId)?.name ?? <span className="text-t2">Unassigned</span>}</td><td className="px-4 py-3 text-t2">{relativeTime(t.updatedAt, now)}</td></tr>)}</tbody></table>
					)}
				</Card>
			) : null}

			{search.tab === 'contacts' ? (
				<Card className="mt-5 p-5">
					<CardHeader title="Contacts" action={<Button size="sm" onClick={() => setContactDialog(true)}><Plus size={13} /> Add contact</Button>} />
					{client.contacts.length === 0 ? <p className="mt-3 text-[13px] text-t3">No contacts yet.</p> : <ul className="mt-1 divide-y divide-border">{client.contacts.map((k) => <ContactRow key={k.id} contact={k} />)}</ul>}
				</Card>
			) : null}

			{search.tab === 'notes' ? (
				<div className="mt-5 grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px] [&>*]:min-w-0">
					<Card className="p-5"><CardHeader title="Notes" sub="Internal, never shown to the client" /><ul className="mt-3 space-y-3">{client.notes.length === 0 ? <li className="text-[13px] text-t3">No notes yet.</li> : client.notes.map((n) => <li key={n.id} className="rounded-[10px] bg-muted px-3.5 py-3 text-[13px]"><div className="mb-1 text-xs text-t2"><b className="text-t1">{n.authorName}</b> · {relativeTime(n.at, now)}</div>{n.body}</li>)}</ul></Card>
					<Card className="p-5"><CardHeader title="Add a note" /><div className="mt-3"><NoteComposer clientId={client.id} /></div></Card>
				</div>
			) : null}

			<AddContactDialog open={contactDialog} onClose={() => setContactDialog(false)} clientId={client.id} />
			<CreateTicketDialog open={creating} onClose={() => setCreating(false)} defaultProjectKey={clientProjects[0]?.key} defaults={{ clientId: client.id }} onCreated={(key) => setSearch({ panel: key })} />
			{search.panel ? <TicketDetail ticketKey={search.panel} orgSlug={org.slug} onClose={() => setSearch({ panel: undefined })} /> : null}
		</AppShell>
	);
}
