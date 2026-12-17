import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';
import type { EngineerStatus } from '@/mocks/data';
import type { Priority, Status } from '@/mocks/types';
import { priorityLabel, priorityTone, statusTone } from './meta';

/** The colour families from tokens.css, usable directly as pill tones. */
export type ColorTone = 'green' | 'blue' | 'purple' | 'red' | 'teal' | 'warning' | 'info' | 'orange' | 'pink' | 'grey';

export type PillTone = ColorTone | 'new' | 'open' | 'progress' | 'pending' | 'review' | 'blocked' | 'done' | 'closed' | 'low' | 'medium' | 'high' | 'critical';

const family: Record<ColorTone, { pill: string; dot: string }> = {
	green: { pill: 'bg-green-bg text-green-fg', dot: 'bg-green' },
	blue: { pill: 'bg-blue-bg text-blue-fg', dot: 'bg-blue' },
	purple: { pill: 'bg-purple-bg text-purple-fg', dot: 'bg-purple' },
	red: { pill: 'bg-red-bg text-red-fg', dot: 'bg-red' },
	teal: { pill: 'bg-teal-bg text-teal-fg', dot: 'bg-teal' },
	warning: { pill: 'bg-warning-bg text-warning-fg', dot: 'bg-warning' },
	info: { pill: 'bg-info-bg text-info-fg', dot: 'bg-info' },
	orange: { pill: 'bg-orange-bg text-orange-fg', dot: 'bg-orange' },
	pink: { pill: 'bg-pink-bg text-pink-fg', dot: 'bg-pink' },
	grey: { pill: 'bg-grey-bg text-grey-fg', dot: 'bg-t3' },
};

/** Ticket states and priorities, each mapped onto one family. */
const alias: Record<Exclude<PillTone, ColorTone>, ColorTone> = {
	new: 'info',
	open: 'blue',
	progress: 'purple',
	pending: 'warning',
	review: 'teal',
	blocked: 'red',
	done: 'green',
	closed: 'grey',
	low: 'teal',
	medium: 'warning',
	high: 'orange',
	critical: 'red',
};

const toneFamily = (tone: PillTone): ColorTone => (tone in family ? (tone as ColorTone) : alias[tone as keyof typeof alias]);

export function Pill({ tone, children, className, dot }: { tone: PillTone; children: ReactNode; className?: string; dot?: boolean }) {
	const f = family[toneFamily(tone)];
	return (
		<span className={cn('inline-flex h-[22px] items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[11px] font-semibold', f.pill, className)}>
			{dot ? <span className={cn('size-1.5 shrink-0 rounded-full', f.dot)} aria-hidden /> : null}
			{children}
		</span>
	);
}

export function StatusPill({ status, className }: { status: Status; className?: string }) {
	return (
		<Pill tone={statusTone[status]} className={className} dot>
			{status}
		</Pill>
	);
}

export function PriorityPill({ priority, long, className }: { priority: Priority; long?: boolean; className?: string }) {
	return (
		<Pill tone={priorityTone[priority]} className={className}>
			{long ? priorityLabel[priority] : priority}
		</Pill>
	);
}

const engineerTone: Record<EngineerStatus, PillTone> = { 'On site': 'done', 'En route': 'teal', Remote: 'progress', Available: 'new', Break: 'closed' };

export function EngineerStatusPill({ status }: { status: EngineerStatus }) {
	return <Pill tone={engineerTone[status]}>{status}</Pill>;
}
