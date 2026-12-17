// The parts of Settings that read and write the backend.
//
// Everything here is inert in mock mode: `SettingsPage` only reaches for these
// when `isLiveApi()` is true, and the mock sections keep using the in-browser
// store. The split follows what the backend can honour today — workspace
// identity and branding, business hours, API keys. The rest of the
// page (channels, automation, billing, webhooks…) has no server model yet.

import { cn } from '@/shared/lib/cn';
import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { KeyRound, Copy, Trash2 } from 'lucide-react';
import { api } from '@/api';
import { Button, Card, CardHeader, Dialog, Field, Input, LabelChip, Switch } from '@/shared/ui';
import { useAuthStore } from '@/shared/lib/auth-store';
import { isLiveApi } from '@/shared/lib/live-api';
import { toast } from '@/shared/lib/toast-store';
import { relativeTime, useNow } from '@/shared/lib/time';
import { useMyAccess } from '@/features/team/hooks/useTeam';
import { errorMessage, useServerSettings } from './hooks/useLiveSettings';

/** Holds a live settings section back until the server has answered, so demo values never flash. */
export function SettingsGate({ children }: { children: ReactNode }) {
	const orgSlug = useAuthStore((s) => s.org?.slug ?? '');
	const query = useServerSettings(orgSlug);
	if (!isLiveApi() || query.isSuccess) return <>{children}</>;
	return <Card className="p-6 text-[13px] text-t2">{query.isError ? 'Could not load settings.' : 'Loading settings…'}</Card>;
}

/** Shown above the sections that have no server model yet. */
export function NotConnectedNotice() {
	return (
		<div className="mb-4 rounded-[10px] border border-border bg-muted px-4 py-3 text-[13px] text-t2" role="note">
			<b className="text-t1">Preview only.</b> This section is not connected to the server yet; changes stay in this browser.
		</div>
	);
}

// -- API keys ------------------------------------------------------------------

interface ApiKeyDto {
	id: string;
	name: string;
	prefix: string;
	scopes: string[];
	created_by_name: string;
	last_used_at: string | null;
	created_at: string;
}

const SCOPES: readonly { id: string; label: string; sub: string }[] = [
	{ id: 'tickets:read', label: 'tickets:read', sub: 'Read tickets and comments' },
	{ id: 'tickets:write', label: 'tickets:write', sub: 'Create, edit, assign, transition, comment' },
	{ id: 'projects:read', label: 'projects:read', sub: 'Read projects' },
	{ id: 'clients:read', label: 'clients:read', sub: 'Read clients' },
	{ id: 'assets:read', label: 'assets:read', sub: 'Read assets' },
];

const keysKey = (org: string) => ['org', org, '/api-keys'] as const;

export function LiveApiKeys() {
	const orgSlug = useAuthStore((s) => s.org!.slug);
	const queryClient = useQueryClient();
	const access = useMyAccess(orgSlug);
	const allowed = access.can('settings.manage');
	const now = useNow(60_000);
	const query = useQuery({
		queryKey: keysKey(orgSlug),
		queryFn: async ({ signal }) => (await api.get<{ data: ApiKeyDto[] }>(`/orgs/${orgSlug}/api-keys`, { signal })).data,
		enabled: isLiveApi() && allowed,
		staleTime: 15_000,
	});
	const [creating, setCreating] = useState(false);
	const [name, setName] = useState('');
	const [scopes, setScopes] = useState<string[]>(['tickets:read']);
	const [error, setError] = useState<string>();
	const [secret, setSecret] = useState<string>();

	const create = async () => {
		if (!name.trim()) return setError('Give the key a name');
		if (scopes.length === 0) return setError('Choose at least one scope');
		try {
			const key = await api.post<{ secret: string }>(`/orgs/${orgSlug}/api-keys`, { json: { name: name.trim(), scopes } });
			setSecret(key.secret);
			setCreating(false);
			setName('');
			setScopes(['tickets:read']);
			setError(undefined);
			await queryClient.invalidateQueries({ queryKey: keysKey(orgSlug) });
		} catch (err) {
			setError(errorMessage(err, 'Could not create the key.'));
		}
	};

	const revoke = async (key: ApiKeyDto) => {
		if (!window.confirm(`Revoke ${key.name}? Anything using it stops working immediately.`)) return;
		try {
			await api.del(`/orgs/${orgSlug}/api-keys/${key.id}`);
			toast('Key revoked');
			await queryClient.invalidateQueries({ queryKey: keysKey(orgSlug) });
		} catch (err) {
			toast(errorMessage(err, 'Could not revoke the key.'), { tone: 'danger' });
		}
	};

	const keys = query.data ?? [];
	return (
		<Card className="p-6">
			<CardHeader
				title="API keys"
				sub="Server-to-server access. A key acts as you, limited to the scopes you choose; it can never manage people, settings or other keys. Shown once."
				action={allowed ? <Button size="sm" onClick={() => setCreating(true)}><KeyRound size={13} /> Create key</Button> : undefined}
			/>
			{secret ? (
				<div className="mt-3 flex flex-wrap items-center gap-2 rounded-[10px] border border-warning bg-warning-bg/60 px-3.5 py-3 text-[13px]">
					<span>Copy this key now — it won't be shown again:</span>
					<code className="rounded bg-white px-2 py-1 font-mono text-xs break-all">{secret}</code>
					<Button size="sm" onClick={() => { navigator.clipboard?.writeText(secret).catch(() => {}); toast('Key copied'); }}><Copy size={13} /> Copy</Button>
					<button type="button" className="ms-auto text-xs text-t2 hover:underline" onClick={() => setSecret(undefined)}>Dismiss</button>
				</div>
			) : null}
			{!allowed ? <p className="mt-3 text-[13px] text-t2">Only admins can manage API keys.</p> : (
				<ul className="mt-3 divide-y divide-border text-[13px]">
					{query.isPending ? <li className="py-3 text-t3">Loading…</li> : keys.length === 0 ? <li className="py-3 text-t3">No API keys.</li> : keys.map((k) => (
						<li key={k.id} className="flex flex-wrap items-center gap-3 py-3">
							<b className="w-48">{k.name}</b>
							<code className="font-mono text-xs text-t2">{k.prefix}…</code>
							<span className="flex flex-wrap gap-1">{k.scopes.map((s) => <LabelChip key={s}>{s}</LabelChip>)}</span>
							<span className="ms-auto text-xs text-t2">by {k.created_by_name} · created {relativeTime(Date.parse(k.created_at), now)}{k.last_used_at ? ` · used ${relativeTime(Date.parse(k.last_used_at), now)}` : ' · never used'}</span>
							<Button size="sm" variant="ghost" className="text-danger-fg" onClick={() => { void revoke(k); }}><Trash2 size={13} /> Revoke</Button>
						</li>
					))}
				</ul>
			)}
			<Dialog open={creating} onClose={() => setCreating(false)} title="Create API key" width="max-w-[520px]" footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setCreating(false)}>Cancel</Button><Button variant="primary" onClick={() => { void create(); }}>Create key</Button></div>}>
				<div className="space-y-4 px-5 py-5">
					<Field label="Name" error={error && !name.trim() ? error : undefined}>{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Monitoring bridge" />}</Field>
					<fieldset>
						<legend className="mb-1.5 text-xs font-semibold text-t2">Scopes</legend>
						<div className="space-y-2">
							{SCOPES.map((s) => (
								<label key={s.id} className="flex items-start gap-2.5 text-[13px]">
									<input type="checkbox" className="mt-0.5 size-4 accent-brand-900" checked={scopes.includes(s.id)} onChange={(e) => setScopes(e.target.checked ? [...scopes, s.id] : scopes.filter((x) => x !== s.id))} />
									<span><code className="font-mono text-xs">{s.label}</code><span className="block text-xs text-t2">{s.sub}</span></span>
								</label>
							))}
						</div>
						{error && name.trim() ? <p role="alert" className="mt-2 text-xs text-danger">{error}</p> : null}
					</fieldset>
				</div>
			</Dialog>
		</Card>
	);
}

// -- Notification preferences --------------------------------------------------

interface NotifPrefsDto {
	in_app: Record<string, boolean>;
	email: Record<string, boolean>;
	digest: 'off' | 'daily' | 'weekly';
}

/** Every toggle the UI shows, with a human label. */
// Ids are the server's notification kinds: GET/PUT /notifications/prefs is
// keyed by them, and dispatch reads them back when deciding what to send.
const NOTIF_EVENTS: { id: string; label: string; sub: string; staffOnly?: boolean }[] = [
	{ id: 'ticket_created',   label: 'New ticket',                     sub: 'A ticket is raised in a project you lead. Emailed at once if you are away, otherwise in your daily summary', staffOnly: true },
	{ id: 'assigned',         label: 'Ticket assigned to me',          sub: 'When a ticket is assigned to you directly', staffOnly: true },
	{ id: 'mention',          label: 'Mentioned in a comment',         sub: 'When someone @-mentions you on a ticket' },
	{ id: 'commented',        label: 'New reply',                      sub: 'A new reply on a ticket you raised or are following' },
	{ id: 'status_changed',   label: 'Status changed',                 sub: 'A ticket you own or follow moves on' },
	{ id: 'ticket_completed', label: 'Ticket completed',               sub: 'A ticket raised by you or your company is completed' },
	{ id: 'reminder',         label: 'Reminders',                      sub: 'Tickets nobody has touched for a while, on the schedule below', staffOnly: true },
]

const prefsKey = (org: string) => ['org', org, '/notifications/prefs'] as const;

/**
 * Live notification preferences panel.
 *
 * Reads and writes GET/PUT /orgs/:org/notifications/prefs.
 * Each row has an in-app toggle and an email toggle.
 * The digest selector controls how often unread notifications are batched.
 */
export function LiveNotificationPrefs() {
	const orgSlug = useAuthStore((s) => s.org!.slug);
	const isClient = useAuthStore((s) => s.org?.memberRole === 'client');
	const queryClient = useQueryClient();

	const query = useQuery({
		queryKey: prefsKey(orgSlug),
		queryFn: ({ signal }) =>
			api.get<NotifPrefsDto>(`/orgs/${orgSlug}/notifications/prefs`, { signal }),
		enabled: isLiveApi(),
		staleTime: 60_000,
	});

	const mutation = useMutation({
		mutationFn: (prefs: NotifPrefsDto) =>
			api.put<NotifPrefsDto>(`/orgs/${orgSlug}/notifications/prefs`, { json: prefs }),
		onSuccess: (saved) => {
			queryClient.setQueryData(prefsKey(orgSlug), saved);
			toast('Notification preferences saved', { tone: 'success' });
		},
		onError: (err) => {
			toast(errorMessage(err, 'Could not save notification preferences.'), { tone: 'danger' });
		},
	});

	if (query.isPending) {
		return <Card className="p-6 text-[13px] text-t2">Loading preferences…</Card>;
	}
	if (query.isError) {
		return <Card className="p-6 text-[13px] text-t2">Could not load notification preferences.</Card>;
	}

	const prefs = query.data;

	const setInApp = (id: string, value: boolean) => {
		mutation.mutate({ ...prefs, in_app: { ...prefs.in_app, [id]: value } });
	};

	const setEmail = (id: string, value: boolean) => {
		mutation.mutate({ ...prefs, email: { ...prefs.email, [id]: value } });
	};

	const setDigest = (digest: NotifPrefsDto['digest']) => {
		mutation.mutate({ ...prefs, digest });
	};

	// Default: on unless explicitly set to false.
	const inApp = (id: string) => prefs.in_app[id] !== false;
	const email = (id: string) => prefs.email[id] !== false;

	const events = NOTIF_EVENTS.filter((ev) => !isClient || !ev.staffOnly);
	const digestOptions = [
		{ id: 'off', label: 'Right away', sub: 'One email per event' },
		{ id: 'daily', label: 'Daily', sub: 'One summary a day' },
		{ id: 'weekly', label: 'Weekly', sub: 'One summary a week' },
	] as const;

	return (
		<div className="space-y-4">
			<Card className="p-0">
				<div className="flex items-center gap-3 border-b border-border px-5 py-4">
					<div className="min-w-0 flex-1">
						<h3 className="text-[15px] font-semibold">What you hear about</h3>
						<p className="mt-0.5 text-xs text-t2">Changes save as you switch them.</p>
					</div>
					<div className="hidden w-[132px] shrink-0 grid-cols-2 text-center text-[11px] font-semibold tracking-wider text-t3 uppercase sm:grid">
						<span>In app</span>
						<span>Email</span>
					</div>
				</div>
				<ul className="divide-y divide-border">
					{events.map((ev) => (
						<li key={ev.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
							<div className="min-w-0 flex-1">
								<b className="block text-[13px] font-semibold">{ev.label}</b>
								<span className="mt-0.5 block text-xs leading-relaxed text-t2">{ev.sub}</span>
							</div>
							<div className="flex shrink-0 gap-6 sm:grid sm:w-[132px] sm:grid-cols-2 sm:gap-0 sm:justify-items-center">
								<label className="flex items-center gap-2 text-xs text-t2 sm:block">
									<Switch size="sm" on={inApp(ev.id)} onChange={(v: boolean) => setInApp(ev.id, v)} label={`In app: ${ev.label}`} />
									<span className="sm:hidden">In app</span>
								</label>
								<label className="flex items-center gap-2 text-xs text-t2 sm:block">
									<Switch size="sm" on={email(ev.id)} onChange={(v: boolean) => setEmail(ev.id, v)} label={`Email: ${ev.label}`} />
									<span className="sm:hidden">Email</span>
								</label>
							</div>
						</li>
					))}
				</ul>
			</Card>

			<Card className="p-5">
				<h3 className="text-[15px] font-semibold">When emails arrive</h3>
				<p className="mt-0.5 text-xs text-t2">Get each email as it happens, or bundle them into one summary.</p>
				<div className="mt-4 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Email frequency">
					{digestOptions.map((opt) => {
						const on = prefs.digest === opt.id;
						return (
							<button
								key={opt.id}
								type="button"
								role="radio"
								aria-checked={on}
								onClick={() => setDigest(opt.id)}
								disabled={mutation.isPending}
								className={cn(
									'rounded-[10px] border px-4 py-3 text-left transition-colors disabled:opacity-60',
									on ? 'border-brand-900 bg-brand-100 ring-1 ring-brand-900' : 'border-border hover:bg-muted',
								)}
							>
								<b className={cn('block text-[13px] font-semibold', on ? 'text-brand-900' : 'text-t1')}>{opt.label}</b>
								<span className="mt-0.5 block text-xs text-t2">{opt.sub}</span>
							</button>
						);
					})}
				</div>
			</Card>

			{isClient ? null : <ReminderSettingsCard path="/notifications/reminders" />}
		</div>
	);
}

// ---------- ticket reminders ----------

interface ReminderSettingsDto {
	enabled: boolean;
	/** Server-side only now: tickets no longer carry due dates in the UI, so this is passed back untouched. */
	due_soon_hours?: number;
	overdue: boolean;
	stale_days: number;
	hour: number;
	daily_summary: boolean;
	summary_hour: number;
	timezone: string;
	set_by: { id: string; name: string | null } | null;
	defaults: Omit<ReminderSettingsDto, 'timezone' | 'set_by' | 'defaults'>;
}

const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`;

/**
 * Reminder and daily-summary settings: one person's own (path
 * /notifications/reminders) or, for an admin, a teammate's
 * (/members/:id/reminders).
 */
export function ReminderSettingsCard({ path, who }: { path: string; who?: string }) {
	const orgSlug = useAuthStore((s) => s.org!.slug);
	const me = useAuthStore((s) => s.user?.id);
	const queryClient = useQueryClient();
	const key = ['org', orgSlug, path] as const;
	const query = useQuery({
		queryKey: key,
		queryFn: ({ signal }) => api.get<ReminderSettingsDto>(`/orgs/${orgSlug}${path}`, { signal }),
		enabled: isLiveApi(),
	});
	const save = useMutation({
		mutationFn: (patch: Partial<ReminderSettingsDto>) => {
			const next = { ...query.data!, ...patch };
			const body = {
				enabled: next.enabled,
				...(next.due_soon_hours !== undefined ? { due_soon_hours: next.due_soon_hours } : {}),
				overdue: next.overdue,
				stale_days: next.stale_days,
				hour: next.hour,
				daily_summary: next.daily_summary,
				summary_hour: next.summary_hour,
			};
			return api.put<ReminderSettingsDto>(`/orgs/${orgSlug}${path}`, { json: body });
		},
		onSuccess: (saved) => {
			queryClient.setQueryData(key, saved);
			toast('Reminder settings saved', { tone: 'success' });
		},
		onError: (err) => toast(errorMessage(err, 'Could not save reminder settings.'), { tone: 'danger' }),
	});

	if (query.isPending) return <Card className="p-6 text-[13px] text-t2">Loading reminders…</Card>;
	if (query.isError) return <Card className="p-6 text-[13px] text-t2">Could not load reminder settings.</Card>;
	const r = query.data;
	const set = (patch: Partial<ReminderSettingsDto>) => save.mutate(patch);
	const hours = Array.from({ length: 24 }, (_, h) => h);
	const select = 'h-8 rounded-sm border border-border-strong bg-white px-2 text-[13px]';

	return (
		<Card className="p-6">
			<CardHeader
				title={who ? `Ticket reminders for ${who}` : 'Ticket reminders'}
				sub={`Sent by email and in the app, at the hours below in ${r.timezone}.`}
			/>
			{r.set_by && r.set_by.id !== me ? (
				<p className="mt-2 rounded-sm bg-info-bg px-3 py-2 text-xs text-info-fg">
					Last set by {r.set_by.name ?? 'an admin'}. {who ? '' : 'You can change them.'}
				</p>
			) : null}
			<div className="mt-4 divide-y divide-border text-[13px]">
				<label className="flex items-center justify-between gap-4 py-3">
					<span>
						<b className="block">Remind about my open tickets</b>
						<span className="text-xs text-t2">One email a day listing what needs attention.</span>
					</span>
					<Switch size="sm" on={r.enabled} onChange={(v: boolean) => set({ enabled: v })} label="Reminders" />
				</label>
				<div className={`grid gap-3 py-3 sm:grid-cols-2 ${r.enabled ? '' : 'pointer-events-none opacity-50'}`}>
					<label className="flex items-center justify-between gap-3">
						<span>Untouched for</span>
						<select className={select} value={r.stale_days} onChange={(e) => set({ stale_days: Number(e.target.value) })}>
							{[0, 1, 2, 3, 5, 7, 14].map((d) => (
								<option key={d} value={d}>
									{d === 0 ? 'Don’t remind' : `${d} day${d > 1 ? 's' : ''}`}
								</option>
							))}
						</select>
					</label>
					<label className="flex items-center justify-between gap-3">
						<span>Send at</span>
						<select className={select} value={r.hour} onChange={(e) => set({ hour: Number(e.target.value) })}>
							{hours.map((h) => (
								<option key={h} value={h}>
									{hourLabel(h)}
								</option>
							))}
						</select>
					</label>
				</div>
				<label className="flex items-center justify-between gap-4 py-3">
					<span>
						<b className="block">Daily summary</b>
						<span className="text-xs text-t2">
							Your workload, new tickets and what was completed — skipped when there is nothing to report. While you are
							in the app, new tickets wait for this summary; when you are away, they are emailed as they arrive.
						</span>
					</span>
					<Switch size="sm" on={r.daily_summary} onChange={(v: boolean) => set({ daily_summary: v })} label="Daily summary" />
				</label>
				<label className={`flex items-center justify-between gap-3 py-3 ${r.daily_summary ? '' : 'pointer-events-none opacity-50'}`}>
					<span>Summary at</span>
					<select className={select} value={r.summary_hour} onChange={(e) => set({ summary_hour: Number(e.target.value) })}>
						{hours.map((h) => (
							<option key={h} value={h}>
								{hourLabel(h)}
							</option>
						))}
					</select>
				</label>
			</div>
			<div className="mt-3 flex justify-end">
				<Button size="sm" variant="ghost" onClick={() => set({ ...r.defaults })} disabled={save.isPending}>
					Restore defaults
				</Button>
			</div>
		</Card>
	);
}
