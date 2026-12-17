import { z } from 'zod';

export const clientsSearchSchema = z.object({
	q: z.string().optional(),
	industry: z.string().optional(),
	city: z.string().optional(),
	sort: z.enum(['name', 'open']).catch('name').default('name'),
});
export type ClientsSearch = z.infer<typeof clientsSearchSchema>;

export const clientTabs = ['overview', 'people', 'tickets', 'contacts', 'notes'] as const;
export type ClientTab = (typeof clientTabs)[number];
export const clientDetailSearchSchema = z.object({ tab: z.enum(clientTabs).catch('overview').default('overview'), panel: z.string().optional() });
export type ClientDetailSearch = z.infer<typeof clientDetailSearchSchema>;
