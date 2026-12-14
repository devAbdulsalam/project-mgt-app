import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useState } from 'react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { LinkIcon } from 'lucide-react';
import { AuthShell, PanelHeadline } from '@/shared/layouts/AuthShell';
import { Button, Field } from '@/shared/ui';
import { toast } from '@/shared/lib/toast-store';
import { resetPassword } from '../live';
import { useAuthStore } from '@/shared/lib/auth-store';
import { describeAuthError } from '../lib/auth-errors';
import {
	PasswordInput,
	PasswordStrengthMeter,
} from '../components/PasswordInput';
import { PASSWORD_HINT, passwordField } from '../lib/password-policy';
import { AuthHeading, FormError } from '../components/AuthHeading';

const schema = z
	.object({
		password: passwordField,
		confirm: z.string(),
	})
	.refine((v) => v.password === v.confirm, {
		path: ['confirm'],
		message: 'Passwords do not match',
	});
type FormValues = z.infer<typeof schema>;

export function ResetPasswordPage() {
	const { token } = useSearch({ from: '/reset-password' });
	const navigate = useNavigate();
	const hydrate = useAuthStore((s) => s.hydrate);
	const form = useForm<FormValues>({
		resolver: zodResolver(schema),
		defaultValues: { password: '', confirm: '' },
	});
	const password = useWatch({ control: form.control, name: 'password' });
	/** Set once the server says the link cannot be used: the form is then pointless. */
	const [deadLink, setDeadLink] = useState<'expired' | 'used'>();
	const tokenMissing = !token || token.length < 16 || token.length > 256;
	const linkUnusable = tokenMissing || !!deadLink;

	const onSubmit = form.handleSubmit(async ({ password }) => {
		form.clearErrors('root');
		try {
			const session = await resetPassword(token!, password);
			// An invitation link: the password was the last step. They are signed
			// in and in the workspace, so open its dashboard.
			if (session?.org) {
				hydrate(session);
				toast(`Welcome to ${session.org.name}`, {
					tone: 'success',
					description: 'Your password is set. Use it with your email next time you sign in.',
				});
				navigate({ to: '/$org/dashboard', params: { org: session.org.slug }, replace: true, search: {} });
				return;
			}
			toast('Password updated', {
				tone: 'success',
				description: "Sign in with your new password. You've been signed out on your other devices.",
			});
			navigate({ to: '/login', search: {}, replace: true });
		} catch (error) {
			const info = describeAuthError(error, "We couldn't reset your password. Try again.");
			if (info.kind === 'link_expired' || info.kind === 'link_used') {
				const used = info.kind === 'link_used';
				toast(used ? 'This reset link was already used' : 'This reset link has expired', {
					tone: 'danger',
					description: used
						? 'Each link works once. Request a new link to choose a password.'
						: 'Reset links last 30 minutes. Request a new link and use it straight away.',
				});
				setDeadLink(used ? 'used' : 'expired');
				return;
			}
			if (info.field !== 'password') {
				toast(info.title, { tone: 'danger', description: info.message });
			}
			if (info.field === 'password') {
				form.setError('password', { message: info.message }, { shouldFocus: true });
				return;
			}
			form.setError('root', { message: info.message });
		}
	});

	if (linkUnusable) {
		const used = deadLink === 'used';
		return (
			<AuthShell
				panel={
					<PanelHeadline title="Reset links are short-lived.">
						For your security, each link works once and expires after 30 minutes. A new one takes a few seconds.
					</PanelHeadline>
				}
			>
				<div className="text-center">
					<span className="mx-auto mb-4 grid size-12 place-items-center rounded-full bg-warning-bg text-warning-fg">
						<LinkIcon size={22} aria-hidden />
					</span>
					<AuthHeading title={used ? 'This link has already been used' : tokenMissing ? 'This link is not valid' : 'This link has expired'}>
						{used
							? 'Each reset link works once. If you already changed your password, sign in with it. Otherwise, request a new link.'
							: tokenMissing
								? 'The link looks incomplete. Open it straight from the email, or request a new one.'
								: 'Reset links expire after 30 minutes. Request a new one and use it straight away.'}
					</AuthHeading>
					<Button variant="primary" size="lg" block onClick={() => navigate({ to: '/forgot-password' })}>
						Request a new link
					</Button>
					<p className="mt-5 text-[13px] text-t2">
						<Link to="/login" search={{}} className="text-brand-600 hover:underline">
							Back to sign in
						</Link>
					</p>
				</div>
			</AuthShell>
		);
	}

	return (
		<AuthShell
			panel={
				<PanelHeadline title="Choose a new password.">
					{PASSWORD_HINT} You'll be signed out of other devices.
				</PanelHeadline>
			}
		>
			<AuthHeading title="Set a new password">
				Choose a password you don't use anywhere else. Your reset link is valid for 30 minutes.
			</AuthHeading>
				<form onSubmit={onSubmit} noValidate className="space-y-3.5">
					<FormError message={form.formState.errors.root?.message} />
					<Field
						label="New password"
						error={form.formState.errors.password?.message}
					>
						{(id, d) => (
							<>
								<PasswordInput
									id={id}
									autoComplete="new-password"
									aria-describedby={d}
									invalid={!!form.formState.errors.password}
									{...form.register('password')}
								/>
								<PasswordStrengthMeter password={password} />
							</>
						)}
					</Field>
					<Field
						label="Confirm password"
						error={form.formState.errors.confirm?.message}
					>
						{(id, d) => (
							<PasswordInput
								id={id}
								autoComplete="new-password"
								aria-describedby={d}
								invalid={!!form.formState.errors.confirm}
								{...form.register('confirm')}
							/>
						)}
					</Field>
					<Button
						type="submit"
						variant="primary"
						size="lg"
						block
						loading={form.formState.isSubmitting}
					>
						Update password
					</Button>
				</form>
			<p className="mt-5 text-center text-[13px] text-t2">
				<Link
					to="/login"
					search={{}}
					className="text-brand-600 hover:underline"
				>
					Back to sign in
				</Link>
			</p>
		</AuthShell>
	);
}
