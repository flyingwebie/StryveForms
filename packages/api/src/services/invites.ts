import type { Database } from "@StryveForms/db";
import { workspace, workspaceInvite } from "@StryveForms/db/schema/forms";
import { emails } from "@StryveForms/emails/messages";
import { resolveTemplateContent } from "@StryveForms/emails/template-content";
import { eq, sql } from "drizzle-orm";

import type { Services } from "../context";
import { newId, newPublicId } from "../lib/ids";
import { emailBranding } from "./instance";
import { workspaceSendIdentity } from "./mail";

export const INVITE_TTL_MS = 7 * 86_400_000;

type InviteRole = "admin" | "user" | "readonly";

export interface SendWorkspaceInviteInput {
	email: string;
	invitedById: string | null;
	/** Shown in the email ("Alex has invited you"); null reads "You have been invited". */
	inviterName: string | null;
	role: InviteRole;
	workspaceId: string;
}

export interface SendWorkspaceInviteResult {
	/** True when no SMTP server is configured: the email was only logged on the server. */
	loggedOnly: boolean;
	/** How many times this invite has now been sent, this send included. */
	sendCount: number;
}

/**
 * Creates the pending invite for `email`, or reuses the one that's already
 * there (a resend), then emails the link. A resend keeps the same link,
 * applies the role picked now, restarts the expiry and counts the send, so a
 * person only ever has one pending invite per workspace.
 *
 * The email goes through the workspace's own SMTP server and default sender
 * (Settings → Email sending) when set, else the instance's.
 */
export async function sendWorkspaceInvite(
	db: Database,
	services: Services,
	input: SendWorkspaceInviteInput
): Promise<SendWorkspaceInviteResult> {
	const email = input.email.toLowerCase();
	const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
	const [invite] = await db
		.insert(workspaceInvite)
		.values({
			email,
			expiresAt,
			id: newId(),
			invitedById: input.invitedById,
			role: input.role,
			token: newPublicId(),
			workspaceId: input.workspaceId,
		})
		.onConflictDoUpdate({
			set: {
				expiresAt,
				invitedById: input.invitedById,
				lastSentAt: new Date(),
				role: input.role,
				sendCount: sql`${workspaceInvite.sendCount} + 1`,
			},
			target: [workspaceInvite.workspaceId, workspaceInvite.email],
			targetWhere: sql`${workspaceInvite.status} = 'pending'`,
		})
		.returning({
			sendCount: workspaceInvite.sendCount,
			token: workspaceInvite.token,
		});
	if (!invite) {
		throw new Error("The invite could not be saved");
	}

	const [ws] = await db
		.select({ name: workspace.name, settings: workspace.settings })
		.from(workspace)
		.where(eq(workspace.id, input.workspaceId));
	const { config } = services;
	const branding = await emailBranding(db, config, {
		workspaceId: input.workspaceId,
	});
	const appName = branding.appName ?? config.appName;
	const workspaceName = ws?.name ?? "Workspace";
	const content = branding.templateContentOverrides?.["workspace-invite"];
	const resolved = resolveTemplateContent("workspace-invite", content, {
		appName,
		inviterClause: input.inviterName
			? `${input.inviterName} has`
			: "You have been",
		workspaceName,
	});
	const { from, mailer, replyTo } = workspaceSendIdentity(
		services,
		ws?.settings ?? {},
		appName
	);
	await mailer.send({
		from,
		react: emails.workspaceInvite({
			branding,
			content,
			inviteUrl: `${config.appUrl}/invites/${invite.token}`,
			inviterName: input.inviterName,
			workspaceName,
		}),
		replyTo,
		subject: resolved.subject,
		to: email,
	});
	return { loggedOnly: mailer.logOnly, sendCount: invite.sendCount };
}
