/** @jsxImportSource react */
import { type EmailBranding, EmailLayout } from "../components/layout";
import {
	ActionButton,
	EmailHeading,
	Paragraph,
	PlainTextBody,
} from "../components/primitives";
import type { WorkspaceInviteContent } from "../template-content";
import { resolveTemplateContent } from "../template-content";

export interface WorkspaceInviteProps {
	branding?: EmailBranding;
	/** Overrides this template's heading/body/button copy; unset fields keep today's text. */
	content?: WorkspaceInviteContent;
	inviterName?: string | null;
	inviteUrl: string;
	workspaceName: string;
}

export function WorkspaceInviteEmail({
	branding,
	content,
	inviteUrl,
	inviterName,
	workspaceName,
}: WorkspaceInviteProps) {
	const appName = branding?.appName ?? "StryveForms";
	const resolved = resolveTemplateContent("workspace-invite", content, {
		appName,
		inviterClause: inviterName ? `${inviterName} has` : "You have been",
		workspaceName,
	});
	return (
		<EmailLayout branding={branding} preview={resolved.subject}>
			<EmailHeading>{resolved.heading}</EmailHeading>
			<PlainTextBody text={resolved.body} />
			<ActionButton href={inviteUrl}>{resolved.buttonLabel}</ActionButton>
			<Paragraph>
				If you weren’t expecting this, you can ignore this email.
			</Paragraph>
		</EmailLayout>
	);
}

WorkspaceInviteEmail.PreviewProps = {
	inviteUrl: "http://localhost:3001/invites/abc",
	inviterName: "Ada",
	workspaceName: "Acme",
} satisfies WorkspaceInviteProps;

export default WorkspaceInviteEmail;
