import { useEffect, useMemo, useState } from 'react';
import { useForm, useWatch, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
	AlertTriangle,
	ChevronDown,
	Lock,
	Paperclip,
	Plus,
	Shield,
	X,
} from 'lucide-react';
import {
	Button,
	Checkbox,
	Dialog,
	Field,
	Input,
	Kbd,
	LabelChip,
	Menu,
	ProgressBar,
	Select,
	Textarea,
} from '@/shared/ui';
import { typeMeta } from '@/shared/ui/meta';
import { priorityLabel } from '@/shared/ui/meta';
import { cn } from '@/shared/lib/cn';
import { fromDateInputValue } from '@/shared/lib/time';
import {
	clients,
	epics,
	team,
	useDb,
	type CreateTicketInput,
} from '@/mocks/db';
import { allPriorities } from '@/mocks/seed';
import { toast } from '@/shared/lib/toast-store';
import { formatBytes } from '../api/mapper';
import type { Impact, TicketType } from '@/mocks/types';
import { useActor } from '../hooks/useActor';
import { useAttachmentUploads } from '../hooks/useAttachmentUploads';
import { useProjectList } from '@/features/projects/hooks/useProjectList';
import { useAuthStore } from '@/shared/lib/auth-store';
import { isLiveApi } from '@/shared/lib/live-api';
import { useClientStats, useEpics, useMembers } from '@/api/resources';
import { createTicketMutation } from '../api/mutations';
import type { TicketChoiceDto } from '../api/contracts';
import { useWorkspaceRole } from '@/shared/lib/workspace-role';
import { LinkCollector } from './AttachmentBits';
import { ATTACHMENT_ICON } from './attachments';
import { ChoiceRow, TicketPicker } from './TicketPicker';
import { useTicketChoices } from '../hooks/useTicketChoices';

const impacts: Impact[] = [
	'S1 · Branch down',
	'S2 · Degraded',
	'S3 · Single user',
	'S4 · Cosmetic',
];
const types: TicketType[] = ['task', 'bug', 'story', 'epic', 'support'];

const templates: { id: string; name: string; values: Partial<FormValues> }[] = [
	{ id: 'none', name: 'No template', values: {} },
	{
		id: 'vpn',
		name: 'VPN / connectivity',
		values: {
			type: 'support',
			priority: 'P2',
			impact: 'S2 · Degraded',
			labels: 'vpn',
			title: 'VPN drops for remote staff',
			description: 'Who is affected:\nSince when:\nNetwork / ISP:\n\nImpact: ',
		},
	},
	{
		id: 'power',
		name: 'Power / UPS',
		values: {
			type: 'support',
			priority: 'P2',
			impact: 'S2 · Degraded',
			labels: 'power, ups',
			title: 'UPS not holding load during outage',
		},
	},
	{
		id: 'onboard',
		name: 'New hire onboarding',
		values: {
			type: 'task',
			priority: 'P3',
			labels: 'onboarding',
			title: 'Onboard new hires',
			description: 'Number of users:\nStart date:\nDevices:\nLicences: ',
		},
	},
	{
		id: 'bug',
		name: 'Software bug',
		values: {
			type: 'bug',
			priority: 'P3',
			description: 'Steps to reproduce:\n1.\n2.\n\nExpected:\nActual:',
		},
	},
];

const schema = z.object({
	type: z.enum(['task', 'bug', 'story', 'epic', 'subtask', 'support']),
	projectKey: z.string().min(1, 'Choose a project'),
	clientId: z.string().optional(),
	title: z.string().trim().min(4, 'Give the ticket a short summary').max(200),
	description: z.string().optional(),
	asset: z.string().optional(),
	impact: z.string().optional(),
	priority: z.enum(['P1', 'P2', 'P3', 'P4']),
	assigneeId: z.string().optional(),
	reporterName: z.string().optional(),
	labels: z.string().optional(),
	dueDate: z.string().optional(),
	sprint: z.string().optional(),
	epicId: z.string().optional(),
	/** "epic:<id>" for a project epic, "ticket:<id>" for an existing ticket. */
	parent: z.string().optional(),
	storyPoints: z.string().optional(),
	createAnother: z.boolean(),
});
type FormValues = z.infer<typeof schema>;

const DRAFT_KEY = 'steamlog.ticketDraft';

export function CreateTicketDialog({
	open,
	onClose,
	onCreated,
	defaultProjectKey,
	lockProject = false,
	defaults,
}: {
	open: boolean;
	onClose: () => void;
	onCreated?: (key: string) => void;
	defaultProjectKey?: string;
	/** Opened from inside a project: the ticket goes there and the project is not offered as a choice. */
	lockProject?: boolean;
	defaults?: Partial<
		Pick<FormValues, 'clientId' | 'asset' | 'title' | 'priority' | 'type'>
	>;
}) {
	const actor = useActor();
	const live = isLiveApi();
	const who = useWorkspaceRole();
	const locked = lockProject && Boolean(defaultProjectKey);
	const [related, setRelated] = useState<TicketChoiceDto[]>([]);
	const [links, setLinks] = useState<{ url: string; title?: string }[]>([]);
	const orgSlug = useAuthStore((s) => s.org?.slug ?? '');
	const { projects: availableProjects, loading: projectsLoading } =
		useProjectList(orgSlug);
	const projects = useMemo(
		() => availableProjects.filter((p) => !p.archived),
		[availableProjects],
	);
	const allTickets = useDb((s) => s.tickets);
	const createTicket = useDb((s) => s.createTicket);
	const queryClient = useQueryClient();
	const [template, setTemplate] = useState('none');

	// Files upload as they are chosen, so the wait overlaps with typing the rest
	// of the form. On live data they are stored server-side and claimed by the
	// create call; on mock data they stay in the browser.
	const uploads = useAttachmentUploads('ticket_attachment');
	const [dragging, setDragging] = useState(false);

	const savedDraft = useMemo(() => {
		try {
			const raw = localStorage.getItem(DRAFT_KEY);
			return raw ? (JSON.parse(raw) as Partial<FormValues>) : undefined;
		} catch {
			/* storage unavailable */
			return undefined;
		}
	}, []);

	const form = useForm<FormValues>({
		resolver: zodResolver(schema),
		defaultValues: {
			type:
				defaultProjectKey && defaultProjectKey !== 'KS' ? 'task' : 'support',
			projectKey: defaultProjectKey ?? 'KS',
			priority: 'P3',
			title: '',
			description: '',
			labels: '',
			createAnother: false,
			...(savedDraft ?? {}),
			...(defaultProjectKey ? { projectKey: defaultProjectKey } : {}),
			...(defaults ?? {}),
			// A parent belongs to one project; a restored draft may name another.
			parent: '',
		},
	});
	// Re-apply caller defaults whenever the dialog is opened for a new context (e.g. a different asset).
	const [prevDefaults, setPrevDefaults] = useState(defaults);
	if (prevDefaults !== defaults) {
		setPrevDefaults(defaults);
		if (defaults)
			Object.entries(defaults).forEach(([k, v]) =>
				form.setValue(k as keyof FormValues, v as never),
			);
	}
	const { register, control, handleSubmit, setValue, reset, formState } = form;
	const type = useWatch({ control, name: 'type' });
	// projectKey must be declared before any hook that depends on it (e.g. useEpics).
	const projectKey = useWatch({ control, name: 'projectKey' });

	// Client logins cannot list the client book, the team or the epics; the
	// server sets their company and leaves assignment to the team.
	const staffOrg = who.isClient ? '' : orgSlug;
	const clientQuery = useClientStats(staffOrg);
	const memberQuery = useMembers(staffOrg);
	// useEpics is called after projectKey is declared — avoids TDZ crash.
	const epicQuery = useEpics(staffOrg, projectKey || undefined);
	const parentQuery = useTicketChoices(projectKey || undefined, '', open);
	const parentChoices = useMemo(
		() => (parentQuery.data ?? []).filter((t) => t.status !== 'closed'),
		[parentQuery.data],
	);
	const clientChoices = useMemo(
		() =>
			live
				? (clientQuery.data ?? []).map((c) => ({
						id: c.id,
						name: c.name,
						tier: c.tier ?? 'Standard',
						sites: c.profile?.sites ?? [],
						contactName: c.primary_contact ?? '',
					}))
				: clients.map((c) => ({
						id: c.id,
						name: c.name,
						tier: c.tier,
						sites: c.sites,
						contactName: c.contact.name,
					})),
		[live, clientQuery.data],
	);
	const project = projects.find((p) => p.key === projectKey);
	// Admins and the project's lead hand work to anyone on the team; everyone
	// else can take it themselves or leave it for triage.
	const canAssignAnyone =
		who.isAdmin || (!!project && project.leadId === who.userId);
	const memberChoices = useMemo(() => {
		const all = live
			? (memberQuery.data ?? [])
					.filter(
						(m) =>
							m.role !== 'client' &&
							m.status !== 'deactivated' &&
							m.status !== 'suspended',
					)
					.map((m) => ({ id: m.id, name: m.name }))
			: team.filter((m) => m.id !== 'u_amr');
		if (canAssignAnyone) return all;
		const me = all.find((m) => m.id === who.userId);
		return [me ?? { id: who.userId, name: `${actor.name} (me)` }];
	}, [live, memberQuery.data, canAssignAnyone, who.userId, actor.name]);
	const epicChoices = useMemo(
		() =>
			live
				? (epicQuery.data ?? [])
						.filter((e) => e.status !== 'Done')
						.map((e) => ({
							id: e.id,
							name: e.name,
							projectKey: e.key.split('-')[0],
						}))
				: epics.filter(
						(e) => e.projectKey === projectKey && e.status !== 'Done',
					),
		[live, epicQuery.data, projectKey],
	);
	const clientId = useWatch({ control, name: 'clientId' });
	const title = useWatch({ control, name: 'title' });
	const priority = useWatch({ control, name: 'priority' });
	const labels = useWatch({ control, name: 'labels' });
	const isService = project ? project.kind !== 'software' : type === 'support';

	// Parent and related tickets belong to the project; a new project starts clean.
	const [prevProject, setPrevProject] = useState(projectKey);
	if (prevProject !== projectKey) {
		setPrevProject(projectKey);
		setValue('parent', '');
		setRelated((r) => r.filter((t) => t.project_key === projectKey));
	}
	const client = clientChoices.find((c) => c.id === clientId);
	const liveCreate = useMutation(
		createTicketMutation(queryClient, { org: orgSlug }, projectKey || ''),
	);

	useEffect(() => {
		if (
			projectsLoading ||
			projects.length === 0 ||
			projects.some((p) => p.key === projectKey)
		)
			return;
		const preferred =
			defaultProjectKey && projects.some((p) => p.key === defaultProjectKey)
				? defaultProjectKey
				: projects[0].key;
		setValue('projectKey', preferred);
	}, [defaultProjectKey, projectKey, projects, projectsLoading, setValue]);

	// Duplicate detection on the summary
	const duplicate = useMemo(() => {
		const words = (title ?? '')
			.toLowerCase()
			.split(/\s+/)
			.filter((w) => w.length > 3);
		if (words.length < 2) return undefined;
		if (live) return undefined;
		return allTickets.find(
			(t) =>
				t.status !== 'Closed' &&
				t.status !== 'Resolved' &&
				words.filter((w) => t.title.toLowerCase().includes(w)).length >=
					Math.min(3, words.length),
		);
	}, [title, allTickets, live]);

	// Suggested assignee: on-call for the client's region
	const suggested = useMemo(() => {
		if (!client) return undefined;
		if (live) return undefined;
		const region = client.sites[0]?.split(' ')[0];
		return (
			team.find(
				(m) =>
					m.role === 'Field engineer' && region && m.base.startsWith(region),
			) ?? team.find((m) => m.role === 'Support agent')
		);
	}, [client, live]);

	// Draft autosave
	const values = useWatch({ control });
	useEffect(() => {
		if (!open || !formState.isDirty) return;
		try {
			localStorage.setItem(DRAFT_KEY, JSON.stringify(values));
		} catch {
			/* storage unavailable */
		}
	}, [open, values, formState.isDirty]);

	const applyTemplate = (id: string) => {
		setTemplate(id);
		const t = templates.find((x) => x.id === id);
		if (!t) return;
		Object.entries(t.values).forEach(([k, v]) =>
			setValue(k as keyof FormValues, v as never, { shouldDirty: true }),
		);
	};

	const clearDraft = () => {
		try {
			localStorage.removeItem(DRAFT_KEY);
		} catch {
			/* storage unavailable */
		}
	};

	const submit = handleSubmit(async (v) => {
		// Submitting now would create the ticket without the file that is still
		// going out, and there would be nothing to tell the person so.
		if (uploads.uploading) {
			toast('Wait for the attachments to finish uploading.', {
				tone: 'danger',
			});
			return;
		}

		const input: CreateTicketInput = {
			projectKey: v.projectKey,
			title: v.title,
			type: v.type,
			priority: v.priority,
			channel: isService ? 'internal' : 'internal',
			clientId: isService && !who.isClient ? v.clientId : undefined,
			site: client?.sites[0],
			assigneeId: who.isClient ? undefined : v.assigneeId || undefined,
			reporterName: who.isClient ? undefined : v.reporterName || undefined,
			reporterIsClient: who.isClient || (!!v.reporterName && !!client),
			labels: (v.labels ?? '')
				.split(',')
				.map((s) => s.trim().toLowerCase().replace(/\s+/g, '-'))
				.filter(Boolean),
			description: v.description,
			dueAt: fromDateInputValue(v.dueDate ?? ''),
			sprint: v.sprint || undefined,
			epicId: v.parent?.startsWith('epic:') ? v.parent.slice(5) : undefined,
			parentId: v.parent?.startsWith('ticket:') ? v.parent.slice(7) : undefined,
			relatedKeys: related.map((t) => t.key),
			webLinks: links,
			asset: v.asset || undefined,
			impact: (v.impact as Impact) || undefined,
			storyPoints: v.storyPoints ? Number(v.storyPoints) : undefined,
			category: v.asset
				? `${typeMeta[v.type].label} · ${v.asset.split(' · ')[0]}`
				: typeMeta[v.type].label,
			attachments: uploads.attachments,
			// Ids of files already stored by the API. The create call claims them;
			// the mock store ignores them and keeps `attachments` above.
			attachmentIds: uploads.attachmentIds,
		};
		let created;
		try {
			created = live
				? await liveCreate.mutateAsync(input)
				: createTicket(input, actor);
		} catch (error) {
			toast(
				error instanceof Error ? error.message : 'Could not create the ticket.',
				{ tone: 'danger' },
			);
			return;
		}
		clearDraft();
		toast(`${created.key} created`, {
			tone: 'success',
			description: created.title,
		});
		setRelated([]);
		setLinks([]);
		if (v.createAnother) {
			reset({ ...v, title: '', description: '', createAnother: true });
			uploads.reset();
		} else {
			onCreated?.(created.key);
			onClose();
		}
	});

	const projectEpics = epicChoices;
	const typeChoices = who.isClient ? types.filter((t) => t !== 'epic') : types;

	const parentPending =
		live && (parentQuery.isPending || (!who.isClient && epicQuery.isPending));
	const parentField = (
		<Field label="Parent / Epic" hint="an existing ticket in this project">
			{(id) => (
				<Select id={id} {...register('parent')} disabled={parentPending}>
					<option value="">
						{parentPending ? 'Loading tickets…' : 'None'}
					</option>
					{projectEpics.length ? (
						<optgroup label="Epics">
							{projectEpics.map((e) => (
								<option key={e.id} value={`epic:${e.id}`}>
									{e.name}
								</option>
							))}
						</optgroup>
					) : null}
					{parentChoices.length ? (
						<optgroup label="Tickets">
							{parentChoices.map((t) => (
								<option key={t.id} value={`ticket:${t.id}`}>
									{t.key} · {t.title}
								</option>
							))}
						</optgroup>
					) : null}
				</Select>
			)}
		</Field>
	);

	return (
		<Dialog
			open={open}
			onClose={onClose}
			title="Create ticket"
			header={
				<>
					<Menu
						width="w-56"
						trigger={({ toggle, buttonProps }) => (
							<Button size="md" onClick={toggle} {...buttonProps}>
								Template: {templates.find((t) => t.id === template)?.name}{' '}
								<ChevronDown size={13} aria-hidden />
							</Button>
						)}
						items={templates.map((t) => ({
							key: t.id,
							label: t.name,
							selected: t.id === template,
							onSelect: () => applyTemplate(t.id),
						}))}
					/>
					<span className="ms-auto hidden text-xs text-t3 sm:inline">
						{formState.isDirty
							? 'Draft saved · just now'
							: savedDraft
								? 'Draft restored'
								: ''}
					</span>
				</>
			}
			footer={
				<div className="flex flex-wrap items-center gap-3">
					<Checkbox label="Create another" {...register('createAnother')} />
					<div className="ms-auto flex items-center gap-2">
						<Button variant="ghost" onClick={onClose}>
							Cancel
						</Button>
						<Button
							onClick={() => {
								toast('Draft saved', {
									description:
										'It will be restored next time you open Create ticket.',
								});
								onClose();
							}}
						>
							Save draft
						</Button>
						<Button
							variant="primary"
							onClick={submit}
							loading={formState.isSubmitting || uploads.uploading}
						>
							{uploads.uploading ? (
								'Uploading files…'
							) : (
								<>
									Create ticket <Kbd>⌘↵</Kbd>
								</>
							)}
						</Button>
					</div>
				</div>
			}
		>
			<form
				onSubmit={submit}
				onKeyDown={(e) => {
					if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') submit();
				}}
				className="grid lg:grid-cols-[1fr_340px]"
			>
				<div className="space-y-4 px-5 py-5 sm:px-7">
					<fieldset>
						<legend className="mb-1.5 text-xs font-semibold text-t2">
							Type <em className="not-italic text-danger">*</em>
						</legend>
						<div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
							{typeChoices.map((t) => {
								const m = typeMeta[t];
								const on = type === t;
								return (
									<label
										key={t}
										className={cn(
											'flex cursor-pointer items-center gap-2.5 rounded-[10px] border px-3 py-2.5 text-[13px] font-medium',
											on
												? 'border-brand-600 bg-brand-100'
												: 'border-border-strong bg-white hover:bg-muted',
										)}
									>
										<input
											type="radio"
											value={t}
											className="sr-only"
											{...register('type')}
										/>
										<span
											className={cn('size-4 rounded-[4px]', m.color)}
											aria-hidden
										/>
										{m.label.replace(' request', '')}
									</label>
								);
							})}
						</div>
					</fieldset>

					<div className="grid gap-3.5 sm:grid-cols-2">
						<Field
							label="Project"
							required
							error={formState.errors.projectKey?.message}
						>
							{(id) =>
								locked ? (
									<div
										id={id}
										className="flex h-9 items-center gap-2 rounded-sm border border-border bg-muted px-3 text-[13px] text-t1"
										title="Opened from this project"
									>
										<Lock size={13} className="text-t3" aria-hidden />
										<span className="truncate">
											{project
												? `${project.name} (${project.key})`
												: defaultProjectKey}
										</span>
									</div>
								) : (
									<Select id={id} {...register('projectKey')}>
										{projects.map((p) => (
											<option key={p.key} value={p.key}>
												{p.name} ({p.key})
											</option>
										))}
									</Select>
								)
							}
						</Field>
						{isService && !who.isClient ? (
							<Field label="Client" required>
								{(id) => (
									<Select
										id={id}
										{...register('clientId')}
										disabled={live && clientQuery.isPending}
									>
										<option value="">
											{live && clientQuery.isPending
												? 'Loading clients…'
												: 'Choose a client'}
										</option>
										{clientChoices.map((c) => (
											<option key={c.id} value={c.id}>
												{c.name}
											</option>
										))}
									</Select>
								)}
							</Field>
						) : (
							parentField
						)}
					</div>
					{isService && !who.isClient ? (
						<div className="grid gap-3.5 sm:grid-cols-2">{parentField}</div>
					) : null}

					<Field
						label="Summary"
						required
						error={formState.errors.title?.message}
					>
						{(id, d) => (
							<>
								<Input
									id={id}
									aria-describedby={d}
									invalid={!!formState.errors.title || !!duplicate}
									placeholder="What's wrong, in one line"
									trailing={
										<span className="text-xs text-t3">
											{(title ?? '').length} / 200
										</span>
									}
									{...register('title')}
								/>
								{duplicate ? (
									<p
										className="mt-1.5 flex items-center gap-1.5 text-xs text-high-fg"
										role="status"
									>
										<AlertTriangle size={13} /> A similar open ticket exists:{' '}
										<b>
											{duplicate.key} {duplicate.title}
										</b>
									</p>
								) : null}
							</>
						)}
					</Field>

					<Field label="Description">
						{(id) => (
							<Textarea
								id={id}
								rows={6}
								placeholder="What happened, what was tried, who is affected… Markdown **bold** supported."
								{...register('description')}
							/>
						)}
					</Field>

					{who.isClient ? null : (
						<div className="grid gap-3.5 sm:grid-cols-2">
							{isService ? (
								<Field label="Asset">
									{(id) => (
										<Input
											id={id}
											placeholder="e.g. FortiGate 60F · AH-NET-0007"
											{...register('asset')}
										/>
									)}
								</Field>
							) : (
								<Field label="Sprint">
									{(id) => (
										<Select id={id} {...register('sprint')}>
											<option value="">None</option>
											{project?.sprint ? (
												<option>{project.sprint.name}</option>
											) : null}
											<option>Sprint 25</option>
											<option>Backlog</option>
										</Select>
									)}
								</Field>
							)}
							{isService ? (
								<Field label="Impact">
									{(id) => (
										<Select id={id} {...register('impact')}>
											<option value="">Choose impact</option>
											{impacts.map((i) => (
												<option key={i}>{i}</option>
											))}
										</Select>
									)}
								</Field>
							) : (
								<Field label="Story points">
									{(id) => (
										<Input
											id={id}
											type="number"
											min={0}
											placeholder="e.g. 3"
											{...register('storyPoints')}
										/>
									)}
								</Field>
							)}
						</div>
					)}

					<Field label="Attachments">
						{(id) => (
							<div>
								<div
									className={cn(
										'rounded-[10px] border border-dashed  text-center text-[13px] text-t2 transition-colors pb-2',
										dragging
											? 'border-brand-600 bg-info-bg'
											: 'border-border-strong',
									)}
									onDragOver={(e) => {
										e.preventDefault();
										setDragging(true);
									}}
									onDragLeave={() => setDragging(false)}
									onDrop={(e) => {
										e.preventDefault();
										setDragging(false);
										uploads.add(e.dataTransfer.files);
									}}
								>
									<label className="cursor-pointer  px-4 py-5">
										<Paperclip
											size={18}
											className="mx-auto mb-1.5 text-t3"
											aria-hidden
										/>
										<span className="text-brand-600">
											Drop files or { }
											<span className=" hover:underline">
												browse
												<input
													id={id}
													type="file"
													multiple
													className="sr-only"
													accept={uploads.policy.extensions
														.map((e) => `.${e}`)
														.join(',')}
													onChange={(e) => {
														uploads.add(e.target.files ?? []);
														// Cleared so choosing the same file twice still fires.
														e.target.value = '';
													}}
												/>
											</span>
										</span>
									</label>{' '}
									{/* Read from the API's upload policy, not hard-coded here. */}
									· up to {formatBytes(uploads.policy.maxBytes)} ·{' '}
									{uploads.policy.maxFiles} files
									{uploads.policy.scanned ? ' · scanned on upload' : ''}
								</div>

								{uploads.items.length ? (
									<ul className="mt-2.5 space-y-1.5">
										{uploads.items.map((f) => (
											<li
												key={f.localId}
												className={cn(
													'flex items-center gap-2.5 rounded-[8px] border px-2.5 py-2 text-[12px]',
													f.status === 'error'
														? 'border-danger-fg/30 bg-danger-bg'
														: 'border-border',
												)}
											>
												{(() => {
													const Icon = ATTACHMENT_ICON[f.kind] ?? Paperclip;
													return (
														<Icon
															size={16}
															className="shrink-0 text-t3"
															aria-hidden
														/>
													);
												})()}
												<span className="min-w-0 flex-1">
													<span className="flex items-center gap-1.5">
														<span className="truncate font-medium">
															{f.name}
														</span>
														{f.status === 'ready' ? (
															<span
																className="text-success-fg"
																aria-label="Uploaded"
															>
																✓
															</span>
														) : null}
													</span>
													<span
														className={cn(
															'text-[11px]',
															f.status === 'error'
																? 'text-danger-fg'
																: 'text-t3',
														)}
													>
														{f.status === 'error'
															? f.error
															: f.status === 'uploading'
																? `Uploading… ${Math.round(f.progress * 100)}%`
																: f.size}
													</span>
													{f.status === 'uploading' ? (
														<ProgressBar
															value={f.progress * 100}
															className="mt-1"
															label={`Uploading ${f.name}`}
														/>
													) : null}
												</span>
												<button
													type="button"
													className="shrink-0 rounded-sm p-1 text-t3 hover:bg-muted hover:text-t1"
													onClick={() => uploads.remove(f.localId)}
													aria-label={`Remove ${f.name}`}
												>
													<X size={12} />
												</button>
											</li>
										))}
									</ul>
								) : null}
							</div>
						)}
					</Field>

					<Field label="Related tickets" hint="linked as “relates to”">
						{() => (
							<div className="flex flex-wrap items-center gap-1.5">
								{related.map((t) => (
									<span
										key={t.id}
										className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-white py-0.5 ps-2 pe-1 text-[12px]"
									>
										<span className="min-w-0 max-w-[260px]">
											<ChoiceRow t={t} />
										</span>
										<button
											type="button"
											className="rounded-full p-0.5 text-t3 hover:bg-muted hover:text-t1"
											onClick={() =>
												setRelated((r) => r.filter((x) => x.id !== t.id))
											}
											aria-label={`Remove ${t.key}`}
										>
											<X size={11} />
										</button>
									</span>
								))}
								{live ? (
									<TicketPicker
										projectKey={undefined}
										side="bottom"
										header="Link an existing ticket"
										exclude={related.map((t) => t.key)}
										onPick={(t) =>
											setRelated((r) =>
												r.some((x) => x.id === t.id) ? r : [...r, t],
											)
										}
										trigger={({ toggle, buttonProps }) => (
											<Button
												size="sm"
												variant="ghost"
												onClick={toggle}
												{...buttonProps}
											>
												<Plus size={13} aria-hidden /> Add ticket
											</Button>
										)}
									/>
								) : (
									<span className="text-xs text-t3">
										Available with live data.
									</span>
								)}
							</div>
						)}
					</Field>

					<Field label="Links" hint="docs, sheets, recordings">
						{() => <LinkCollector links={links} onChange={setLinks} />}
					</Field>
				</div>

				<div className="space-y-4 border-t border-border bg-[#fafbfc] px-5 py-5 sm:px-6 lg:border-t-0 lg:border-l">
					<Field label="Priority">
						{(id) => (
							<Select id={id} {...register('priority')}>
								{allPriorities.map((p) => (
									<option key={p} value={p}>
										{p} · {priorityLabel[p]}
									</option>
								))}
							</Select>
						)}
					</Field>
					{who.isClient ? (
						<p className="rounded-sm bg-info-bg px-3 py-2 text-xs text-info-fg">
							The support team picks up and assigns your ticket. You'll be
							notified when it's completed.
						</p>
					) : null}
					{who.isClient ? null : (
						<Field
							label="Assignee"
							hint={canAssignAnyone ? undefined : '(you or unassigned)'}
						>
							{(id) => (
								<>
									<Select id={id} {...register('assigneeId')}>
										<option value="">Unassigned</option>
										{memberChoices.map((m) => (
											<option key={m.id} value={m.id}>
												{m.name}
											</option>
										))}
									</Select>
									{suggested ? (
										<button
											type="button"
											className="mt-1.5 text-xs text-brand-600 hover:underline"
											onClick={() =>
												setValue('assigneeId', suggested.id, {
													shouldDirty: true,
												})
											}
										>
											Suggested: {suggested.name} · on-call for{' '}
											{client?.sites[0]?.split(' ')[0]}
										</button>
									) : null}
								</>
							)}
						</Field>
					)}
					{who.isClient ? null : (
						<Field
							label="Reporter"
							hint={isService ? '(client contact)' : undefined}
						>
							{(id) => (
								<Input
									id={id}
									placeholder={client?.contactName || actor.name}
									{...register('reporterName')}
								/>
							)}
						</Field>
					)}
					<Field label="Labels" hint="comma separated">
						{(id) => (
							<>
								<Input
									id={id}
									placeholder="vpn, abuja"
									{...register('labels')}
								/>
								{labels?.trim() ? (
									<div className="mt-1.5 flex flex-wrap gap-1">
										{labels
											.split(',')
											.map((l) => l.trim())
											.filter(Boolean)
											.map((l) => (
												<LabelChip key={l}>
													{l.toLowerCase().replace(/\s+/g, '-')}
												</LabelChip>
											))}
									</div>
								) : null}
							</>
						)}
					</Field>
					<Field
						label="Due date"
						hint={isService ? '(defaults to SLA)' : undefined}
					>
						{(id) => <Input id={id} type="date" {...register('dueDate')} />}
					</Field>
					{isService && client ? (
						<div className="text-xs text-t2">
							<div className="mb-1 font-semibold">SLA policy</div>
							<span className="inline-flex items-center gap-1.5 text-t1">
								<Shield size={13} className="text-success" aria-hidden />
								{client.tier.split(' ')[0]} · response{' '}
								{{ P1: '15m', P2: '1h', P3: '4h', P4: '8h' }[priority]} ·
								resolve {{ P1: '4h', P2: '8h', P3: '2d', P4: '5d' }[priority]}
							</span>
						</div>
					) : null}
					<Controller
						control={control}
						name="createAnother"
						render={() => <span className="sr-only" />}
					/>
				</div>
			</form>
		</Dialog>
	);
}
