import { cn } from '@/shared/lib/cn';
import { initials } from '@/shared/lib/format';

export type Tint = 'teal' | 'tan' | 'green' | 'lavender' | 'grey' | 'dark' | 'blue' | 'purple' | 'orange' | 'pink' | 'info';
type Size = 'xs' | 'sm' | 'md' | 'lg';

const tints: Record<Tint, string> = {
	teal: 'bg-teal-bg text-teal-fg',
	tan: 'bg-tan-bg text-tan-fg',
	blue: 'bg-blue-bg text-blue-fg',
	purple: 'bg-purple-bg text-purple-fg',
	orange: 'bg-orange-bg text-orange-fg',
	pink: 'bg-pink-bg text-pink-fg',
	info: 'bg-info-bg text-info-fg',
	green: 'bg-green-bg text-green-fg',
	lavender: 'bg-lavender-bg text-lavender-fg',
	grey: 'bg-grey-bg text-grey-fg',
	dark: 'bg-brand-800 text-white border border-white/20',
};

const sizes: Record<Size, string> = {
	xs: 'size-5 text-[8px]',
	sm: 'size-6 text-[9px]',
	md: 'size-8 text-[11px]',
	lg: 'size-10 text-xs',
};

export function Avatar({ name, tint = 'teal', size = 'md', className, src }: { name: string; tint?: Tint; size?: Size; className?: string; src?: string }) {
	return (
		<span
			className={cn('inline-grid shrink-0 place-items-center overflow-hidden rounded-full font-bold select-none', tints[tint], sizes[size], className)}
			aria-hidden
			title={name}
		>
			{src ? <img src={src} alt="" className="size-full object-cover" /> : initials(name)}
		</span>
	);
}
