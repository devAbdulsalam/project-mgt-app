import { ArrowDownRight, ArrowUpRight, CheckCircle2, Clock, Plus, Ticket } from 'lucide-react';
import { Card } from '@/shared/ui';
import { cn } from '@/shared/lib/cn';
import type { Kpi } from '@/mocks/data';

const icons = { ticket: Ticket, clock: Clock, check: CheckCircle2, plus: Plus };
// Each card owns one colour family: a solid icon badge and a matching top edge.
const tints = {
	teal: { well: 'bg-teal text-white', edge: 'before:bg-teal' },
	blue: { well: 'bg-blue text-white', edge: 'before:bg-blue' },
	green: { well: 'bg-green text-white', edge: 'before:bg-green' },
	yellow: { well: 'bg-warning text-warning-fg', edge: 'before:bg-warning' },
};

export function KpiCard({ kpi }: { kpi: Kpi }) {
	const Icon = icons[kpi.icon];
	const trend = kpi.trend;
	const TrendIcon = trend?.direction === 'down' ? ArrowDownRight : ArrowUpRight;
	return (
		<Card className={cn("relative overflow-hidden p-5 before:absolute before:inset-x-0 before:top-0 before:h-1 before:content-['']", tints[kpi.tint].edge)}>
			<div className="flex items-center justify-between text-[11px] font-semibold tracking-wider text-t2 uppercase">
				{kpi.label}
				<span className={cn('grid size-9 place-items-center rounded-[10px] shadow-sm', tints[kpi.tint].well)} aria-hidden>
					<Icon size={15} />
				</span>
			</div>
			<div className="tabular mt-4 text-[32px] leading-none font-semibold text-t1">
				{kpi.value}
				{kpi.suffix ? <span className="text-base text-t3">{kpi.suffix}</span> : null}
			</div>
			{trend ? (
				<div className={cn('mt-3 flex items-center gap-1 text-xs', trend.good ? 'text-green-fg' : 'text-red-fg')}>
					<TrendIcon size={12} aria-hidden />
					{trend.label}
				</div>
			) : (
				<div className="mt-3 text-xs text-t2">{kpi.note}</div>
			)}
		</Card>
	);
}

export function KpiCardSkeleton() {
	return (
		<Card className="p-5">
			<div className="skeleton h-3 w-24" />
			<div className="skeleton mt-4 h-8 w-20" />
			<div className="skeleton mt-3 h-3 w-32" />
		</Card>
	);
}
