// Turns anything an auth call can throw into words a person can act on.
//
// The server's problem+json `detail` is already written for people, but it is
// one sentence with no sense of what to do next, and it is missing entirely when
// the request never reached the server (offline, timeout, proxy page). This is
// the one place that decides what each failure says — forms, inline banners and
// toasts all read from it, so the same failure reads the same everywhere.

import { ApiError, fieldMessage } from '@/api';

export type AuthField = 'email' | 'password' | 'code' | 'slug';

/** What kind of failure this was, for screens that change shape on some of them. */
export type AuthErrorKind =
	| 'offline'
	| 'timeout'
	| 'server'
	| 'rate_limited'
	| 'link_expired'
	| 'link_used'
	/** The code can no longer be used; only a new one will do. */
	| 'code_dead'
	| 'session_ended'
	| 'invalid'
	| 'unknown';

export interface AuthErrorInfo {
	/** Short headline, for a toast title. */
	title: string;
	/** The sentence to show: what happened and what to do next. */
	message: string;
	/** The input the message belongs under, when there is one. */
	field?: AuthField;
	kind: AuthErrorKind;
}

/** "30 seconds", "a minute", "5 minutes". */
export function waitLabel(ms: number | undefined): string | undefined {
	if (ms == null || ms <= 0) return undefined;
	const seconds = Math.ceil(ms / 1000);
	if (seconds < 60) return `${seconds} second${seconds === 1 ? '' : 's'}`;
	const minutes = Math.ceil(seconds / 60);
	return minutes === 1 ? 'a minute' : `${minutes} minutes`;
}

function tryAgain(ms: number | undefined, otherwise = 'Try again in a few minutes.'): string {
	const wait = waitLabel(ms);
	return wait ? `Try again in ${wait}.` : otherwise;
}

export function describeAuthError(err: unknown, fallback = 'Something went wrong. Please try again.'): AuthErrorInfo {
	if (!(err instanceof ApiError)) {
		// The request never got an answer: fetch rejects with a TypeError when the
		// network is down and an AbortError when our own timeout fires.
		if (typeof navigator !== 'undefined' && navigator.onLine === false) {
			return {
				kind: 'offline',
				title: "You're offline",
				message: "You're offline. Check your internet connection, then try again.",
			};
		}
		if (err instanceof DOMException && err.name === 'AbortError') {
			return {
				kind: 'timeout',
				title: 'That took too long',
				message: 'The connection is slow and the request timed out. Try again.',
			};
		}
		if (err instanceof TypeError) {
			return {
				kind: 'offline',
				title: "Can't reach Steamlog",
				message: "We couldn't reach Steamlog. Check your connection and try again.",
			};
		}
		return { kind: 'unknown', title: 'Something went wrong', message: fallback };
	}

	switch (err.code) {
		case 'invalid_credentials':
			return {
				kind: 'invalid',
				title: "Couldn't sign you in",
				message: 'That email or password is not right. Check both and try again, or reset your password.',
				field: 'password',
			};
		case 'account_locked':
			return {
				kind: 'rate_limited',
				title: 'Sign-in paused',
				message: `Too many failed attempts, so we've paused sign-in for this account. ${tryAgain(err.retryAfterMs)}`,
				field: 'password',
			};
		case 'account_disabled':
			return {
				kind: 'invalid',
				title: 'Account deactivated',
				message: 'This account has been deactivated. Ask your workspace administrator to restore it.',
			};
		case 'invalid_code':
			return {
				kind: 'invalid',
				title: 'Wrong code',
				message: "That code isn't right. Check the latest message we sent and try again.",
				field: 'code',
			};
		case 'code_expired':
			return {
				kind: 'code_dead',
				title: 'Code expired',
				message: 'That code has expired. Ask for a new one below.',
				field: 'code',
			};
		case 'too_many_attempts':
			return {
				kind: 'code_dead',
				title: 'Too many attempts',
				message: 'Too many wrong codes. Ask for a new code and use that one.',
				field: 'code',
			};
		case 'rate_limited':
			return {
				kind: 'rate_limited',
				title: 'Slow down a little',
				message: `You've made a lot of requests in a short time. ${tryAgain(err.retryAfterMs, 'Wait a moment, then try again.')}`,
			};
		case 'email_taken':
			return {
				kind: 'invalid',
				title: 'Email already registered',
				message: 'An account with this email already exists. Sign in instead, or reset your password if you forgot it.',
				field: 'email',
			};
		case 'slug_taken':
			return {
				kind: 'invalid',
				title: 'Address taken',
				message: 'That workspace address is already taken. Try a variation, such as adding your city.',
				field: 'slug',
			};
		case 'link_expired':
			// The server uses one code for both; only the detail tells them apart.
			return /already been used/i.test(err.detail ?? '')
				? {
						kind: 'link_used',
						title: 'Link already used',
						message: 'This link has already been used. Each link works once. Request a new one if you still need it.',
					}
				: {
						kind: 'link_expired',
						title: 'Link expired',
						message: 'This link has expired or is no longer valid. Request a new one. Links last 30 minutes.',
					};
		case 'session_invalid':
		case 'session_revoked':
		case 'session_expired':
		case 'session_reused':
		case 'unauthenticated':
			return {
				kind: 'session_ended',
				title: 'Session ended',
				message: 'Your session has ended. Sign in again to continue.',
			};
		case 'user_not_found':
			return { kind: 'invalid', title: 'Account not found', message: 'That account no longer exists.' };
		case 'invitation_not_found':
			return {
				kind: 'invalid',
				title: 'Invitation closed',
				message: 'That invitation is no longer open. It may have been withdrawn or already answered.',
			};
		case 'org_not_found':
			return { kind: 'invalid', title: 'No access', message: "You're not a member of that workspace." };
		case 'validation_failed': {
			// The server names the field it rejected; show that rather than a
			// generic message the form cannot attach to an input.
			const field: AuthField | undefined = err.fieldErrors.password
				? 'password'
				: err.fieldErrors.email
					? 'email'
					: err.fieldErrors.code
						? 'code'
						: undefined;
			return {
				kind: 'invalid',
				title: 'Check your details',
				message:
					fieldMessage(err, 'password') ??
					fieldMessage(err, 'email') ??
					fieldMessage(err, 'code') ??
					fieldMessage(err, 'name') ??
					(err.message || fallback),
				field,
			};
		}
	}

	if (err.status === 429) {
		return {
			kind: 'rate_limited',
			title: 'Slow down a little',
			message: `Too many requests. ${tryAgain(err.retryAfterMs, 'Wait a moment, then try again.')}`,
		};
	}
	if (err.status >= 500) {
		return {
			kind: 'server',
			title: 'Something went wrong on our side',
			message: "Something went wrong on our side. It isn't your fault. Try again in a moment.",
		};
	}
	// Unknown code from the server: its detail is still written for people.
	return { kind: 'unknown', title: 'Something went wrong', message: err.detail || fallback };
}
