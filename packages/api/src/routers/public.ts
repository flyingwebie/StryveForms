import {
	formSubmission,
	formView,
	workspace,
} from "@StryveForms/db/schema/forms";
import {
	canViewForm,
	formAvailability,
	isAtSubmissionLimit,
	isPastClosing,
} from "@StryveForms/forms/availability";
import type { WorkspaceBrand } from "@StryveForms/forms/brand";
import { getDictionary } from "@StryveForms/forms/dictionaries";
import type { FormField } from "@StryveForms/forms/types";
import { fileList, isFileField } from "@StryveForms/forms/values";
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Context } from "../context";
import { publicProcedure, router } from "../index";
import { getMembership } from "../lib/access";
import { submissionFileUrl } from "../lib/files";
import { checkFormPassword } from "../lib/form-password";
import { findPublicForm } from "../lib/public-form";
import { localizePublicForm } from "../lib/public-language";
import { type FormRow, toPublicFormDto } from "../lib/serialize";
import { verifyCaptcha } from "../services/captcha";
import { completedCount, submitForm } from "../services/submissions";

const BOT_AGENTS = /bot|crawler|spider|preview|facebookexternalhit|slurp/i;
const WWW_PREFIX = /^www\./;

/** A language tag from a visitor: a `?lang=` value or one of their device's languages. */
const languageTag = z.string().max(35);

/** The workspace's brand guideline, used to apply effective design to a public form. */
async function loadWorkspaceBrand(
	db: Context["db"],
	workspaceId: string
): Promise<WorkspaceBrand | null> {
	const [row] = await db
		.select({ brand: workspace.brand })
		.from(workspace)
		.where(eq(workspace.id, workspaceId))
		.limit(1);
	return (row?.brand as WorkspaceBrand | undefined) ?? null;
}

async function isOwnerViewing(ctx: Context, row: FormRow): Promise<boolean> {
	if (!ctx.session) {
		return false;
	}
	return (
		(await getMembership(ctx.db, row.workspaceId, ctx.session.user.id)) !== null
	);
}

/** Throws unless this viewer may use the form, given its password. */
async function requirePassword(
	ctx: Context,
	row: FormRow,
	isMember: boolean,
	password: string | undefined
) {
	const result = await checkFormPassword({
		ip: ctx.request.ip,
		isMember,
		password,
		row,
	});
	if (result === "locked") {
		throw new TRPCError({
			code: "TOO_MANY_REQUESTS",
			message: "Too many wrong passwords. Try again in a few minutes.",
		});
	}
	if (result === "wrong") {
		throw new TRPCError({
			code: "UNAUTHORIZED",
			message: "This form is protected by a password.",
		});
	}
}

/**
 * Loads a form this viewer is allowed to open, and whether they are a member
 * of its workspace (members can preview drafts and closed forms). What the
 * viewer may then do is decided by `@StryveForms/forms/availability`.
 */
async function loadAvailableForm(ctx: Context, slug: string) {
	const row = await findPublicForm(ctx.db, slug);
	if (!row) {
		throw new TRPCError({ code: "NOT_FOUND", message: "Form not found" });
	}
	const isMember = await isOwnerViewing(ctx, row);
	// Server-only forms take answers through the submit key and nothing else, so
	// the hosted page must not be a way around it.
	const closedToPublic = row.websiteAccess === "server" && !isMember;
	if (closedToPublic || !canViewForm(formAvailability(row), isMember)) {
		throw new TRPCError({ code: "NOT_FOUND", message: "Form not found" });
	}
	return { isMember, row };
}

/** Turns stored file names into short-lived links so respondents can see their uploads. */
function withFileLinks(
	ctx: Context,
	row: FormRow,
	data: Record<string, unknown>
) {
	const out = { ...data };
	for (const field of row.properties as FormField[]) {
		if (isFileField(field) && out[field.id]) {
			out[field.id] = fileList(out[field.id]).map((name) => ({
				file_name: name,
				file_url: submissionFileUrl(ctx.services.config, row.id, name),
			}));
		}
	}
	return out;
}

export const publicRouter = router({
	/** Everything the public page needs to render a form. */
	form: publicProcedure
		.input(
			z.object({
				slug: z.string().max(200),
				password: z.string().max(200).optional(),
				/** The visitor's device languages, most wanted first. */
				languages: z.array(languageTag).max(20).optional(),
				/** A language asked for by name (link, embed code or the visitor's pick). */
				requestedLanguage: languageTag.optional(),
			})
		)
		.query(async ({ ctx, input }) => {
			const { isMember, row } = await loadAvailableForm(ctx, input.slug);
			const passwordCheck = await checkFormPassword({
				ip: ctx.request.ip,
				isMember,
				password: input.password,
				row,
			});
			const unlocked = passwordCheck === "ok";
			const brand = row.useWorkspaceBrand
				? await loadWorkspaceBrand(ctx.db, row.workspaceId)
				: null;
			const { form: dto, ...language } = localizePublicForm(
				toPublicFormDto(row, ctx.services.config, brand),
				{ preferred: input.languages, requested: input.requestedLanguage }
			);
			const completed =
				row.maxSubmissionsCount === null
					? 0
					: await completedCount(ctx.db, row.id);
			return {
				/** The single answer to "is this form taking responses?" — prefer it over the two flags below. */
				availability: formAvailability({ ...row, completedCount: completed }),
				form: unlocked
					? dto
					: { ...dto, properties: [], computedVariables: [] },
				...language,
				isClosed: isPastClosing(row),
				isOwner: isMember,
				maxSubmissionsReached: isAtSubmissionLimit(
					row.maxSubmissionsCount,
					completed
				),
				/** Too many wrong guesses from this client; the password screen says to wait. */
				passwordLocked: passwordCheck === "locked",
				passwordRequired: !unlocked,
				wrongPassword: passwordCheck === "wrong" && Boolean(input.password),
			};
		}),

	/** The built-in form texts in one language, for previews inside the app. */
	dictionary: publicProcedure
		.input(z.object({ language: languageTag }))
		.query(({ input }) => getDictionary(input.language)),

	/** Counts one page view (owners previewing their form are not counted). */
	view: publicProcedure
		.input(z.object({ slug: z.string().max(200) }))
		.mutation(async ({ ctx, input }) => {
			const row = await findPublicForm(ctx.db, input.slug);
			const agent = ctx.request.headers.get("user-agent") ?? "";
			if (
				row?.visibility !== "public" ||
				BOT_AGENTS.test(agent) ||
				(await isOwnerViewing(ctx, row))
			) {
				return { counted: false };
			}
			const referer = ctx.request.headers.get("referer");
			let source = "Direct";
			if (referer) {
				try {
					source = new URL(referer).hostname.replace(WWW_PREFIX, "");
				} catch {
					source = "Unknown";
				}
			}
			await ctx.db.insert(formView).values({
				formId: row.id,
				meta: {
					country: ctx.request.headers.get("cf-ipcountry") ?? "Unknown",
					source,
				},
			});
			return { counted: true };
		}),

	submit: publicProcedure
		.input(
			z.object({
				slug: z.string().max(200),
				data: z.record(z.string(), z.unknown()),
				password: z.string().max(200).optional(),
				submissionId: z.string().uuid().optional(),
				isPartial: z.boolean().optional(),
				completionTime: z
					.number()
					.int()
					.min(0)
					.max(60 * 60 * 24 * 30)
					.optional(),
				captchaToken: z.string().max(5000).optional(),
				tracking: z.record(z.string(), z.unknown()).optional(),
				/** The language the respondent is reading the form in. */
				language: languageTag.optional(),
			})
		)
		.mutation(async ({ ctx, input }) => {
			const { isMember, row } = await loadAvailableForm(ctx, input.slug);
			await requirePassword(ctx, row, isMember, input.password);
			if (isPastClosing(row) && !isMember) {
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "This form is closed.",
				});
			}
			const isFinal = !(input.isPartial && row.enablePartialSubmissions);
			if (isFinal && row.useCaptcha) {
				const ok = await verifyCaptcha(
					ctx.services.config,
					row.captchaProvider as "hcaptcha" | "recaptcha" | "turnstile",
					input.captchaToken,
					ctx.request.ip
				);
				if (!ok) {
					throw new TRPCError({
						code: "BAD_REQUEST",
						message: "Please complete the captcha.",
					});
				}
			}
			const result = await submitForm(ctx.db, ctx.services, row, {
				completionTime: input.completionTime,
				data: input.data,
				ip: ctx.request.ip,
				isPartial: input.isPartial,
				language: input.language,
				// Captured for the submission detail view's "device/browser" and
				// "source" info (services/submissions.ts buildMeta).
				referrer: ctx.request.headers.get("referer") ?? undefined,
				submissionId: input.submissionId,
				tracking: input.tracking,
				userAgent: ctx.request.headers.get("user-agent") ?? undefined,
			});
			return { ...result, data: withFileLinks(ctx, row, result.data) };
		}),

	/** Loads a previous submission so the respondent can edit it. */
	submission: publicProcedure
		.input(
			z.object({
				slug: z.string().max(200),
				submissionId: z.string().uuid(),
				password: z.string().max(200).optional(),
			})
		)
		.query(async ({ ctx, input }) => {
			const { isMember, row } = await loadAvailableForm(ctx, input.slug);
			if (!(row.editableSubmissions || row.enablePartialSubmissions)) {
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "This form doesn't allow editing answers.",
				});
			}
			await requirePassword(ctx, row, isMember, input.password);
			const [submission] = await ctx.db
				.select()
				.from(formSubmission)
				.where(
					and(
						eq(formSubmission.formId, row.id),
						eq(formSubmission.publicId, input.submissionId)
					)
				);
			const allowed =
				submission &&
				(row.editableSubmissions || submission.status === "partial");
			if (!allowed) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Submission not found",
				});
			}
			return {
				data: withFileLinks(ctx, row, submission.data),
				status: submission.status,
				submissionId: submission.publicId,
			};
		}),
});
