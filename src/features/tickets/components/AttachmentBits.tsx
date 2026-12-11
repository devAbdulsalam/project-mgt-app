// Files and links, drawn the same way on a ticket, on a comment and in the
// create form: an icon per kind of file, a thumbnail for images, and links that
// say where they go before you click them.

import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
	File,
	Link2,
	Plus,
	X,
} from 'lucide-react';
import { Button, Input } from '@/shared/ui';
import { cn } from '@/shared/lib/cn';
import type { Attachment, WebLink } from '@/mocks/types';
import { ATTACHMENT_ICON, normaliseUrl } from './attachments';

/** A colour per kind, so a spreadsheet and a PDF are told apart before the name is read. */
const ICON_TONE: Record<Attachment['kind'], string> = {
	image: 'bg-info-bg text-info-fg',
	log: 'bg-muted text-t2',
	pdf: 'bg-danger-bg text-danger-fg',
	sheet: 'bg-success-bg text-success-fg',
	slides: 'bg-warning-bg text-warning-fg',
	video: 'bg-brand-100 text-brand-600',
	audio: 'bg-brand-100 text-brand-600',
	archive: 'bg-muted text-t2',
	other: 'bg-muted text-t2',
};

/** One stored file. Images show a thumbnail; anything else, its icon. */
export function FileTile({ file, compact }: { file: Attachment; compact?: boolean }) {
	const Icon = ATTACHMENT_ICON[file.kind] ?? File;
	// A file the scanner flagged is listed but not offered: the link is what
	// makes it dangerous, and the row is what makes it accountable.
	const infected = file.scanStatus === 'infected';
	const [broken, setBroken] = useState(false);
	const thumb = file.kind === 'image' && file.url && !infected && !broken;

	const body = (
		<>
			{thumb ? (
				<img
					src={file.url}
					alt=""
					loading="lazy"
					onError={() => setBroken(true)}
					className={cn('shrink-0 rounded-sm object-cover', compact ? 'size-7' : 'size-9')}
				/>
			) : (
				<span className={cn('grid shrink-0 place-items-center rounded-sm', compact ? 'size-7' : 'size-9', ICON_TONE[file.kind])}>
					<Icon size={compact ? 13 : 16} aria-hidden />
				</span>
			)}
			<span className="min-w-0 flex-1 text-left">
				<span className="block truncate">{file.name}</span>
				<span className="text-xs text-t3">{infected ? 'Blocked by the virus scanner' : file.size}</span>
			</span>
		</>
	);

	const shell = cn('flex items-center gap-2.5 rounded-sm border text-[13px]', compact ? 'px-2 py-1.5' : 'px-3 py-2');

	return file.url && !infected ? (
		// Opened in a new tab rather than fetched: the link is signed and
		// short-lived, and the API decides inline vs download.
		<a
			href={file.url}
			target="_blank"
			rel="noreferrer"
			className={cn(shell, 'border-border bg-white hover:border-border-strong hover:bg-muted/50')}
			title={`Open ${file.name}`}
		>
			{body}
		</a>
	) : (
		<span className={cn(shell, infected ? 'border-danger-fg/30 bg-danger-bg' : 'border-border')}>{body}</span>
	);
}

const hostOf = (url: string) => {
	try {
		return new URL(url).host.replace(/^www\./, '');
	} catch {
		return url;
	}
};

/** A web link: its title (or the page's address), and the site it goes to. */
export function LinkTile({ link, onRemove }: { link: Pick<WebLink, 'url' | 'title'> & { id?: string }; onRemove?: () => void }) {
	return (
		<span className="flex items-center gap-2.5 rounded-sm border border-border bg-white px-3 py-2 text-[13px]">
			<span className="grid size-9 shrink-0 place-items-center rounded-sm bg-info-bg text-info-fg">
				<Link2 size={15} aria-hidden />
			</span>
			<a href={link.url} target="_blank" rel="noreferrer noopener" className="min-w-0 flex-1 hover:underline" title={link.url}>
				<span className="block truncate">{link.title || link.url}</span>
				<span className="block truncate text-xs text-t3">{hostOf(link.url)}</span>
			</a>
			{onRemove ? (
				<button type="button" onClick={onRemove} className="shrink-0 rounded-sm p-1 text-t3 hover:bg-muted hover:text-t1" aria-label={`Remove ${link.title || link.url}`}>
					<X size={12} />
				</button>
			) : null}
		</span>
	);
}

/**
 * Collects web links for a form: a URL, an optional title, and the list so
 * far. The parent owns the list, so it is submitted with everything else.
 */
export function LinkCollector({
	links,
	onChange,
	max = 20,
}: {
	links: { url: string; title?: string }[];
	onChange: (links: { url: string; title?: string }[]) => void;
	max?: number;
}) {
	const [url, setUrl] = useState('');
	const [title, setTitle] = useState('');
	const [error, setError] = useState<string | null>(null);

	const add = () => {
		const clean = normaliseUrl(url);
		if (!clean) {
			setError('Enter a web address starting with http:// or https://');
			return;
		}
		if (links.some((l) => l.url === clean)) {
			setError('That link is already added.');
			return;
		}
		onChange([...links, { url: clean, title: title.trim() || undefined }]);
		setUrl('');
		setTitle('');
		setError(null);
	};

	return (
		<div className="space-y-2">
			{links.length ? (
				<ul className="grid gap-1.5">
					{links.map((l) => (
						<li key={l.url}>
							<LinkTile link={l} onRemove={() => onChange(links.filter((x) => x.url !== l.url))} />
						</li>
					))}
				</ul>
			) : null}
			{links.length < max ? (
				<div className="flex flex-wrap items-start gap-2">
					<Input
						className="min-w-[180px] flex-[2]"
						placeholder="https://… (Google Sheet, Figma, docs)"
						value={url}
						invalid={!!error}
						onChange={(e) => setUrl(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === 'Enter') {
								e.preventDefault();
								add();
							}
						}}
						aria-label="Link address"
					/>
					<Input
						className="min-w-[120px] flex-1"
						placeholder="Title (optional)"
						value={title}
						onChange={(e) => setTitle(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === 'Enter') {
								e.preventDefault();
								add();
							}
						}}
						aria-label="Link title"
					/>
					<Button type="button" onClick={add} disabled={!url.trim()}>
						<Plus size={13} aria-hidden /> Add link
					</Button>
				</div>
			) : null}
			{error ? <p className="text-xs text-danger-fg" role="alert">{error}</p> : null}
		</div>
	);
}

/** A referenced ticket, as a link to it. */
export function TicketRefChip({ org, refKey, title, status }: { org: string; refKey: string; title?: string; status?: string }) {
	return (
		<Link
			to="/$org/tickets/$key"
			params={{ org, key: refKey }}
			search={{}}
			className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-white px-2 py-0.5 text-[12px] hover:border-border-strong"
			title={title ? `${refKey} · ${title}${status ? ` (${status})` : ''}` : refKey}
		>
			<span className="font-mono text-t2">{refKey}</span>
			{title ? <span className="truncate text-t1">{title}</span> : null}
		</Link>
	);
}
