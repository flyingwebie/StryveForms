import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import { Input } from "@StryveForms/ui/components/input";
import { Label } from "@StryveForms/ui/components/label";
import { useForm } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import z from "zod";

import PasswordInput from "@/components/app/auth/password-input";
import PasswordStrengthMeter from "@/components/app/auth/password-strength-meter";
import { authClient } from "@/lib/auth-client";

export default function SignUpForm({
	email,
	redirectTo = "/dashboard",
}: {
	/** An invited address: pre-filled and read-only, since only it may register. */
	email?: string;
	redirectTo?: string;
}) {
	const navigate = useNavigate();

	const form = useForm({
		defaultValues: {
			email: email ?? "",
			password: "",
			name: "",
		},
		onSubmit: async ({ value }) => {
			await authClient.signUp.email(
				{
					email: value.email,
					password: value.password,
					name: value.name,
				},
				{
					onSuccess: () => {
						navigate({ to: redirectTo });
						toast.success(t("Account created"));
					},
					onError: (error) => {
						toast.error(error.error.message || error.error.statusText);
					},
				}
			);
		},
		validators: {
			onSubmit: z.object({
				name: z.string().min(2, t("Name must be at least 2 characters")),
				email: z.email(t("Invalid email address")),
				password: z
					.string()
					.min(8, t("Password must be at least 8 characters")),
			}),
		},
	});

	return (
		<form
			className="space-y-4"
			onSubmit={(e) => {
				e.preventDefault();
				e.stopPropagation();
				form.handleSubmit();
			}}
		>
			<form.Field name="name">
				{(field) => (
					<div className="space-y-2">
						<Label htmlFor={field.name}>{t("Name")}</Label>
						<Input
							autoComplete="name"
							id={field.name}
							name={field.name}
							onBlur={field.handleBlur}
							onChange={(e) => field.handleChange(e.target.value)}
							value={field.state.value}
						/>
						{field.state.meta.errors.map((error) => (
							<p className="text-destructive text-sm" key={error?.message}>
								{error?.message}
							</p>
						))}
					</div>
				)}
			</form.Field>

			<form.Field name="email">
				{(field) => (
					<div className="space-y-2">
						<Label htmlFor={field.name}>{t("Email")}</Label>
						<Input
							autoComplete="email"
							id={field.name}
							name={field.name}
							onBlur={field.handleBlur}
							onChange={(e) => field.handleChange(e.target.value)}
							readOnly={Boolean(email)}
							type="email"
							value={field.state.value}
						/>
						{field.state.meta.errors.map((error) => (
							<p className="text-destructive text-sm" key={error?.message}>
								{error?.message}
							</p>
						))}
					</div>
				)}
			</form.Field>

			<form.Field name="password">
				{(field) => (
					<div className="space-y-2">
						<Label htmlFor={field.name}>{t("Password")}</Label>
						<PasswordInput
							autoComplete="new-password"
							id={field.name}
							name={field.name}
							onBlur={field.handleBlur}
							onChange={field.handleChange}
							value={field.state.value}
						/>
						<PasswordStrengthMeter password={field.state.value} />
						{field.state.meta.errors.map((error) => (
							<p className="text-destructive text-sm" key={error?.message}>
								{error?.message}
							</p>
						))}
					</div>
				)}
			</form.Field>

			<form.Subscribe
				selector={(state) => ({
					canSubmit: state.canSubmit,
					isSubmitting: state.isSubmitting,
				})}
			>
				{({ canSubmit, isSubmitting }) => (
					<Button
						className="w-full"
						disabled={!canSubmit || isSubmitting}
						type="submit"
					>
						{isSubmitting ? t("Creating account…") : t("Create account")}
					</Button>
				)}
			</form.Subscribe>
		</form>
	);
}
