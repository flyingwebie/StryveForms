/**
 * A workspace's own email design (Settings → Email design): the same
 * colours, logo, footer and dark-mode options as the instance's Admin →
 * Emails page, applied to every email sent in this workspace's name
 * (submission notifications, invites…). A workspace without one follows the
 * instance's design.
 */
import { workspace } from "@StryveForms/db/schema/forms";
import {
	EMAIL_TEMPLATE_CATALOG,
	emailPreviewElement,
	emailTemplateIdSchema,
	renderEmailPreview,
} from "@StryveForms/emails/preview";
import {
	DEFAULT_EMAIL_SETTINGS,
	type EmailSettings,
	emailSettingsSchema,
	resolveEmailSettings,
} from "@StryveForms/emails/settings";
import {
	templateContentDraftSchema,
	templateContentOverridesSchema,
} from "@StryveForms/emails/template-content";
import { TRPCError } from "@trpc/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import { protectedProcedure, router } from "../index";
import { requireWorkspace } from "../lib/access";
import {
	emailBranding,
	WORKSPACE_EMAIL_CONTENT_KEY,
	WORKSPACE_EMAIL_DESIGN_KEY,
	workspaceEmailContent,
	workspaceEmailDesign,
} from "../services/instance";
import { workspaceSendIdentity } from "../services/mail";

const EMAIL_SETTING_KEYS = Object.keys(
	DEFAULT_EMAIL_SETTINGS
) as (keyof EmailSettings)[];

/** Just the design fields of a branding object (drops appName, appUrl…). */
export function pickEmailSettings(
	branding: Partial<EmailSettings>
): EmailSettings {
	const picked: Partial<EmailSettings> = {};
	for (const key of EMAIL_SETTING_KEYS) {
		const value = branding[key];
		if (value !== undefined) {
			Object.assign(picked, { [key]: value });
		}
	}
	return resolveEmailSettings(picked);
}

const workspaceInput = z.object({ workspaceId: z.string() });

export const workspaceEmailRouter = router({
	/**
	 * `custom`: whether the workspace has its own design. `settings`: that
	 * design, or (when it follows the instance) what its emails look like now,
	 * as a starting point for customising.
	 */
	get: protectedProcedure
		.input(workspaceInput)
		.query(async ({ ctx, input }) => {
			await requireWorkspace(
				ctx.db,
				input.workspaceId,
				ctx.session.user.id,
				"manage",
				"manage_workspace"
			);
			const [ws] = await ctx.db
				.select({ settings: workspace.settings })
				.from(workspace)
				.where(eq(workspace.id, input.workspaceId));
			const design = workspaceEmailDesign(ws?.settings);
			const current = await emailBranding(ctx.db, ctx.services.config, {
				workspaceId: input.workspaceId,
			});
			const identity = workspaceSendIdentity(
				ctx.services,
				ws?.settings ?? {},
				current.appName ?? ctx.services.config.appName
			);
			return {
				/** Who the workspace's emails come from, for the preview header. */
				sending: {
					from: identity.from ?? null,
					logOnly: identity.mailer.logOnly,
					usesWorkspaceSmtp: identity.usesWorkspaceSmtp,
				},
				custom: design !== null,
				settings: design
					? resolveEmailSettings(design)
					: pickEmailSettings(current),
			};
		}),

	/** Saves the workspace's own design, or `null` to follow the instance again. */
	update: protectedProcedure
		.input(workspaceInput.extend({ settings: emailSettingsSchema.nullable() }))
		.mutation(async ({ ctx, input }) => {
			await requireWorkspace(
				ctx.db,
				input.workspaceId,
				ctx.session.user.id,
				"manage",
				"manage_workspace"
			);
			const patch = { [WORKSPACE_EMAIL_DESIGN_KEY]: input.settings };
			const [updated] = await ctx.db
				.update(workspace)
				.set({
					settings: sql`${workspace.settings} || ${JSON.stringify(patch)}::jsonb`,
				})
				.where(eq(workspace.id, input.workspaceId))
				.returning({ id: workspace.id });
			if (!updated) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Workspace not found",
				});
			}
			return {
				custom: input.settings !== null,
				settings: input.settings ? resolveEmailSettings(input.settings) : null,
			};
		}),

	/** Templates to preview, for the switcher next to the live preview. */
	templates: protectedProcedure.query(() => EMAIL_TEMPLATE_CATALOG),

	/** Renders a template with sample data in this workspace's branding, plus an optional unsaved design/content draft. */
	preview: protectedProcedure
		.input(
			workspaceInput.extend({
				colorScheme: z.enum(["light", "dark"]).optional(),
				content: templateContentDraftSchema.optional(),
				/** Preview the instance's design (with the workspace brand), ignoring the saved custom one. */
				followInstance: z.boolean().optional(),
				settings: emailSettingsSchema.optional(),
				template: emailTemplateIdSchema,
			})
		)
		.query(async ({ ctx, input }) => {
			await requireWorkspace(
				ctx.db,
				input.workspaceId,
				ctx.session.user.id,
				"manage",
				"manage_workspace"
			);
			const branding = await emailBranding(ctx.db, ctx.services.config, {
				ignoreWorkspaceDesign: input.followInstance,
				workspaceId: input.workspaceId,
			});
			return renderEmailPreview(
				input.template,
				{ ...branding, ...input.settings },
				{ colorScheme: input.colorScheme, content: input.content }
			);
		}),

	/** Sends a sample email in this workspace's branding (draft included) to the caller, or `to`. */
	sendTest: protectedProcedure
		.input(
			workspaceInput.extend({
				content: templateContentDraftSchema.optional(),
				settings: emailSettingsSchema.optional(),
				template: emailTemplateIdSchema,
				to: z.string().email().optional(),
			})
		)
		.mutation(async ({ ctx, input }) => {
			await requireWorkspace(
				ctx.db,
				input.workspaceId,
				ctx.session.user.id,
				"manage",
				"manage_workspace"
			);
			const branding = await emailBranding(ctx.db, ctx.services.config, {
				workspaceId: input.workspaceId,
			});
			// Same composition as `preview`, so the test matches what's on screen.
			const { element, subject } = emailPreviewElement(
				input.template,
				{ ...branding, ...input.settings },
				input.content
			);
			const [ws] = await ctx.db
				.select({ settings: workspace.settings })
				.from(workspace)
				.where(eq(workspace.id, input.workspaceId));
			// Same server and sender as the workspace's real emails: its own SMTP
			// server (Settings → Email sending) when set, else the instance's.
			const { from, mailer, replyTo, usesWorkspaceSmtp } =
				workspaceSendIdentity(
					ctx.services,
					ws?.settings ?? {},
					branding.appName ?? ctx.services.config.appName
				);
			const to = input.to || ctx.session.user.email;
			try {
				await mailer.send({
					from,
					react: element,
					replyTo,
					subject: `[Test] ${subject}`,
					to,
				});
			} catch (error) {
				// biome-ignore lint/style/useErrorCause: TRPCError takes the cause in its options object
				throw new TRPCError({
					cause: error,
					code: "BAD_REQUEST",
					message: `${usesWorkspaceSmtp ? "Your SMTP server" : "The instance's SMTP server"} refused the test email: ${error instanceof Error ? error.message : String(error)}`,
				});
			}
			return {
				message: mailer.logOnly
					? "SMTP isn't configured — the test email was logged on the server instead of being delivered."
					: `Test email sent to ${to}${usesWorkspaceSmtp ? " through your SMTP server" : ""}.`,
			};
		}),

	/** This workspace's own saved per-template copy overrides ("Content" section), by template id. */
	getContent: protectedProcedure
		.input(workspaceInput)
		.query(async ({ ctx, input }) => {
			await requireWorkspace(
				ctx.db,
				input.workspaceId,
				ctx.session.user.id,
				"manage",
				"manage_workspace"
			);
			const [ws] = await ctx.db
				.select({ settings: workspace.settings })
				.from(workspace)
				.where(eq(workspace.id, input.workspaceId));
			return workspaceEmailContent(ws?.settings);
		}),

	/**
	 * Saves this workspace's own per-template copy overrides. Independent of
	 * the design (`update` above) — content applies whether or not the
	 * workspace has turned on its own design.
	 */
	updateContent: protectedProcedure
		.input(workspaceInput.extend({ content: templateContentOverridesSchema }))
		.mutation(async ({ ctx, input }) => {
			await requireWorkspace(
				ctx.db,
				input.workspaceId,
				ctx.session.user.id,
				"manage",
				"manage_workspace"
			);
			const patch = { [WORKSPACE_EMAIL_CONTENT_KEY]: input.content };
			const [updated] = await ctx.db
				.update(workspace)
				.set({
					settings: sql`${workspace.settings} || ${JSON.stringify(patch)}::jsonb`,
				})
				.where(eq(workspace.id, input.workspaceId))
				.returning({ id: workspace.id });
			if (!updated) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Workspace not found",
				});
			}
			return input.content;
		}),
});
