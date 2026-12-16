import { Avatar } from '@/shared/ui';
import { cn } from '@/shared/lib/cn';
import { memberById } from '@/mocks/db';

export function AssigneeCell({ assigneeId, size = 'sm', short }: { assigneeId?: string; size?: 'sm' | 'md'; short?: boolean }) {
	const m = memberById(assigneeId);
	if (!m) return <span className="text-[13px] text-t2">Unassigned</span>;
	const [first, last] = m.name.split(' ');
	return (
		<span className="inline-flex items-center gap-2 text-[13px]">
			<Avatar name={m.name} tint={m.tint} src={m.avatarUrl} size={size} />
			<span className="truncate">{short ? `${first} ${last?.[0] ?? ''}.` : m.name}</span>
		</span>
	);
}

export function KeyText({ children, className }: { children: string; className?: string }) {
	return <span className={cn('font-mono text-xs text-t2', className)}>{children}</span>;
}
