// Helpers for files and links on tickets, shared by the components that draw them.

import {
	Archive,
	File,
	FileAudio,
	FileSpreadsheet,
	FileText,
	FileVideo,
	Image as ImageIcon,
	Presentation,
	ScrollText,
	type LucideIcon,
} from 'lucide-react';
import type { Attachment } from '@/mocks/types';

export const ATTACHMENT_ICON: Record<Attachment['kind'], LucideIcon> = {
	image: ImageIcon,
	log: ScrollText,
	pdf: FileText,
	sheet: FileSpreadsheet,
	slides: Presentation,
	video: FileVideo,
	audio: FileAudio,
	archive: Archive,
	other: File,
};

/** Only http(s): no javascript:, data: or file: links, which the API refuses too. */
export function normaliseUrl(raw: string): string | null {
	const text = raw.trim();
	if (!text) return null;
	const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
	try {
		const url = new URL(withScheme);
		return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
	} catch {
		return null;
	}
}

/** `#KS-12` in free text, as a list of keys. Mirrors the server's reading. */
export function referencedKeys(text: string): string[] {
	return [...new Set([...text.matchAll(/(?:^|[^\w/])#([A-Za-z][A-Za-z0-9]{0,9}-\d+)\b/g)].map((m) => m[1].toUpperCase()))];
}
