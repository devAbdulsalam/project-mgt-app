import type { LucideIcon } from 'lucide-react';
import { LayoutGrid, Inbox, Ticket, Folder, Columns3, Building2, BarChart3, Bell, Users, Settings, BookOpen, Home, User, GraduationCap, Receipt, Contact, SlidersHorizontal } from 'lucide-react';

export interface NavItem {
	to: string; // relative to /$org
	label: string;
	icon: LucideIcon;
	badge?: number;
}

/**
 * Icon colour per section in the sidebar: a light shade that reads on the
 * navy rail, and the solid shade for when the item is active (on canvas).
 * Literal class names so Tailwind keeps them.
 */
export const navAccent: Record<string, { idle: string; active: string }> = {
	dashboard: { idle: 'text-blue-border', active: 'group-data-[status=active]:text-blue' },
	inbox: { idle: 'text-teal-border', active: 'group-data-[status=active]:text-teal' },
	tickets: { idle: 'text-purple-border', active: 'group-data-[status=active]:text-purple' },
	projects: { idle: 'text-warning-border', active: 'group-data-[status=active]:text-orange' },
	boards: { idle: 'text-info-border', active: 'group-data-[status=active]:text-info' },
	customers: { idle: 'text-green-border', active: 'group-data-[status=active]:text-green' },
	programs: { idle: 'text-orange-border', active: 'group-data-[status=active]:text-orange' },
	expenses: { idle: 'text-red-border', active: 'group-data-[status=active]:text-red' },
	kb: { idle: 'text-teal-border', active: 'group-data-[status=active]:text-teal' },
	reports: { idle: 'text-blue-border', active: 'group-data-[status=active]:text-blue' },
	notifications: { idle: 'text-warning-border', active: 'group-data-[status=active]:text-warning' },
	users: { idle: 'text-purple-border', active: 'group-data-[status=active]:text-purple' },
}

export const sidebarNav: NavItem[] = [
	{ to: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
	{ to: 'inbox', label: 'My Work', icon: Inbox },
	{ to: 'tickets', label: 'Tickets', icon: Ticket },
	{ to: 'projects', label: 'Projects', icon: Folder },
	{ to: 'boards', label: 'Boards', icon: Columns3 },
	{ to: 'customers', label: 'Clients', icon: Building2 },
	{ to: 'programs', label: 'Programmes', icon: GraduationCap },
	{ to: 'expenses', label: 'Expenses', icon: Receipt },
	{ to: 'kb', label: 'Knowledge base', icon: BookOpen },
	{ to: 'reports', label: 'Reports', icon: BarChart3 },
	{ to: 'notifications', label: 'Notifications', icon: Bell, badge: 1 },
	{ to: 'users', label: 'Team', icon: Users },
	{ to: 'settings', label: 'Settings', icon: Settings },
];

export const mobileTabs: NavItem[] = [
	{ to: 'dashboard', label: 'Home', icon: Home },
	{ to: 'tickets', label: 'Tickets', icon: Ticket },
	{ to: 'boards', label: 'Boards', icon: Columns3 },
	{ to: 'notifications', label: 'Inbox', icon: Bell, badge: 1 },
	{ to: 'me', label: 'Profile', icon: User },
];

/** A client login's menu: only what the API lets a client reach. */
export const clientSidebarNav: NavItem[] = [
	{ to: 'tickets', label: 'Tickets', icon: Ticket },
	{ to: 'projects', label: 'Projects', icon: Folder },
	{ to: 'notifications', label: 'Notifications', icon: Bell, badge: 1 },
	{ to: 'client-team', label: 'My team', icon: Contact },
	{ to: 'settings/notifications', label: 'Notification settings', icon: SlidersHorizontal },
];

export const clientMobileTabs: NavItem[] = [
	{ to: 'tickets', label: 'Tickets', icon: Ticket },
	{ to: 'projects', label: 'Projects', icon: Folder },
	{ to: 'notifications', label: 'Inbox', icon: Bell, badge: 1 },
	{ to: 'client-team', label: 'Team', icon: Contact },
];
