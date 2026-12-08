/** @jsxImportSource react */
import { type EmailBranding, EmailLayout } from "../components/layout";
import {
	ActionButton,
	EmailHeading,
	Paragraph,
	PlainTextBody,
} from "../components/primitives";
import type { AuthLinkContent } from "../template-content";
import { resolveAuthLinkContent } from "../template-content";

export interface AuthLinkProps {
	branding?: EmailBranding;
	/**
	 * Overrides this template's copy; unset fields keep today's text. Only an
	 * instance admin can set this (auth-link has no workspace of its own) —
	 * `verifyEmail` and `resetPassword` are independent.
	 */
	content?: AuthLinkContent;
	kind: "verify-email" | "reset-password";
	name?: string | null;
	url: string;
}

export function AuthLinkEmail({
	branding,
	content,
	kind,
	name,
	url,
}: AuthLinkProps) {
	const resolved = resolveAuthLinkContent(kind, content, {
		appName: branding?.appName ?? "StryveForms",
		name: name ?? "",
	});
	return (
		<EmailLayout branding={branding} preview={resolved.heading}>
			<EmailHeading>{resolved.heading}</EmailHeading>
			<Paragraph>Hello{name ? ` ${name}` : ""},</Paragraph>
			<PlainTextBody text={resolved.body} />
			<ActionButton href={url}>{resolved.buttonLabel}</ActionButton>
			<Paragraph>
				If you didn’t request this, you can ignore this email.
			</Paragraph>
		</EmailLayout>
	);
}

AuthLinkEmail.PreviewProps = {
	kind: "verify-email",
	name: "Ada",
	url: "http://localhost:3001/verify?token=abc",
} satisfies AuthLinkProps;

export default AuthLinkEmail;
