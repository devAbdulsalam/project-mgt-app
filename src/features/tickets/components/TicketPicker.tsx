// Picking an existing ticket: a parent, an epic, a related ticket, or a
// reference in a comment. Backed by GET /ticket-choices, which only returns
// what the signed-in person can see, epics first.

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { TypeDot } from '@/shared/ui';
import type { TicketType } from '@/mocks/types';
import type { TicketChoiceDto } from '../api/contracts';
import { statusToLabel } from '../api/mapper';
import { useTicketChoices } from '../hooks/useTicketChoices';

/** One ticket in a list: its type, key, title and status. */
export function ChoiceRow({ t }: { t: Pick<TicketChoiceDto, 'key' | 'title' | 'type' | 'status'> }) {
	return (
		<span className="flex min-w-0 items-center gap-2">
			<TypeDot type={t.type as TicketType} size="sm" />
			<span className="shrink-0 font-mono text-[12px] text-t2">{t.key}</span>
			<span className="min-w-0 flex-1 truncate">{t.title}</span>
			<span className="shrink-0 text-[11px] text-t3">{statusToLabel(t.status)}</span>
		</span>
	);
}

/**
 * A popover listing tickets to pick from, with a search box. The trigger is
 * the caller's, so it can be an icon in a toolbar or a field in a form.
 */
export function TicketPicker({
	projectKey,
	exclude = [],
	onPick,
	trigger,
	align = 'start',
	side = 'top',
	header = 'Reference a ticket',
}: {
	projectKey?: string;
	exclude?: string[];
	onPick: (ticket: TicketChoiceDto) => void;
	trigger: (props: { open: boolean; toggle: () => void; buttonProps: Record<string, unknown> }) => ReactNode;
	align?: 'start' | 'end';
	/** Which way the list opens: up suits a composer at the foot of a page, down a form field. */
	side?: 'top' | 'bottom';
	header?: string;
}) {
	const [open, setOpen] = useState(false);
	const [search, setSearch] = useState('');
	const ref = useRef<HTMLDivElement>(null);
	const id = useId();
	const choices = useTicketChoices(projectKey, search, open);
	const rows = (choices.data ?? []).filter((t) => !exclude.includes(t.key));

	useEffect(() => {
		if (!open) return;
		const onDoc = (e: MouseEvent) => {
			if (!ref.current?.contains(e.target as Node)) setOpen(false);
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') setOpen(false);
		};
		document.addEventListener('mousedown', onDoc);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('mousedown', onDoc);
			document.removeEventListener('keydown', onKey);
		};
	}, [open]);

	return (
		<div ref={ref} className="relative inline-block">
			{trigger({
				open,
				toggle: () => setOpen((o) => !o),
				buttonProps: { 'aria-haspopup': 'listbox', 'aria-expanded': open, 'aria-controls': id },
			})}
			{open ? (
				<div
					id={id}
					className={cn(
						'absolute z-40 w-[min(420px,85vw)] rounded-[10px] border border-border bg-white p-1 shadow-pop',
						side === 'top' ? 'bottom-full mb-1' : 'top-full mt-1',
						align === 'end' ? 'right-0' : 'left-0',
					)}
				>
					<div className="px-2.5 py-1.5 text-[11px] font-semibold tracking-wider text-t3 uppercase">{header}</div>
					<label className="mx-1 mb-1 flex items-center gap-2 rounded-sm border border-border px-2 py-1.5">
						<Search size={13} className="text-t3" aria-hidden />
						<input
							autoFocus
							value={search}
							onChange={(e) => setSearch(e.target.value)}
							placeholder="Search by key or title"
							className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-t3"
							aria-label="Search tickets"
						/>
					</label>
					<ul role="listbox" className="max-h-64 overflow-y-auto">
						{choices.isPending ? <li className="px-2.5 py-2 text-xs text-t3">Loading…</li> : null}
						{!choices.isPending && rows.length === 0 ? <li className="px-2.5 py-2 text-xs text-t3">No matching tickets</li> : null}
						{rows.map((t) => (
							<li key={t.id}>
								<button
									type="button"
									role="option"
									aria-selected={false}
									className="w-full rounded-sm px-2.5 py-2 text-left text-[13px] hover:bg-muted"
									onClick={() => {
										onPick(t);
										setOpen(false);
										setSearch('');
									}}
								>
									<ChoiceRow t={t} />
								</button>
							</li>
						))}
					</ul>
				</div>
			) : null}
		</div>
	);
}
