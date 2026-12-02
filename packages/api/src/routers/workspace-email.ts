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
import { TRPCError } from "@trpc/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import { protectedProcedure, router } from "../index";
import { requireWorkspace } from "../lib/access";
import {
	emailBranding,
	WORKSPACE_EMAIL_DESIGN_KEY,
	workspaceEmailDesign,
} from "../services/instance";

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
			return {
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

	/** Renders a template with sample data in this workspace's branding, plus an optional unsaved draft. */
	preview: protectedProcedure
		.input(
			workspaceInput.extend({
				colorScheme: z.enum(["light", "dark"]).optional(),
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
				{ colorScheme: input.colorScheme }
			);
		}),

	/** Sends a sample email in this workspace's branding (draft included) to the caller, or `to`. */
	sendTest: protectedProcedure
		.input(
			workspaceInput.extend({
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
			const { element, subject } = emailPreviewElement(input.template, {
				...branding,
				...input.settings,
			});
			const to = input.to || ctx.session.user.email;
			await ctx.services.mailer.send({
				react: element,
				subject: `[Test] ${subject}`,
				to,
			});
			return {
				message: ctx.services.mailer.logOnly
					? "SMTP isn't configured — the test email was logged on the server instead of being delivered."
					: `Test email sent to ${to}.`,
			};
		}),
});
