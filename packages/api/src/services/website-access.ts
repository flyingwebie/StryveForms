/**
 * Owner-side settings for a form filled in on the owner's own website
 * (`POST /api/v1/forms/:slug/submissions`): who may send, which websites,
 * whether field ids are locked, and the submit key. The `form.*` tRPC
 * procedures (web UI) and the agent tools (MCP / CLI) both call these, so the
 * rules and permission checks live in one place.
 */
import type { Database } from "@StryveForms/db";
import { form } from "@StryveForms/db/schema/forms";
import {
	MAX_ALLOWED_ORIGINS,
	normalizeOrigin,
	normalizeOrigins,
	WEBSITE_ACCESS,
} from "@StryveForms/forms/website";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";

import type { AppConfig } from "../context";
import { requireForm } from "../lib/access";
import { shareUrl } from "../lib/files";
import { type FormRow, toFormDto } from "../lib/serialize";
import { generateSubmitKey } from "../lib/submit-key";
import { canEnforceCaptcha } from "./captcha";

/** The changeable website settings; every key is optional (omitted = unchanged). */
export const websiteAccessChanges = z.object({
	access: z.enum(WEBSITE_ACCESS).optional(),
	allowedOrigins: z
		.array(z.string().max(300))
		.max(MAX_ALLOWED_ORIGINS)
		.optional(),
	lockFieldIds: z.boolean().optional(),
});
export type WebsiteAccessChanges = z.infer<typeof websiteAccessChanges>;

/** Entries of `allowedOrigins` that aren't a web origin. */
export function invalidOrigins(origins: readonly string[]): string[] {
	return origins.filter((origin) => normalizeOrigin(origin) === null);
}

/** Saves the website settings and returns them as the web UI sees them. */
export async function setWebsiteAccess(
	db: Database,
	config: AppConfig,
	userId: string,
	formId: string,
	changes: WebsiteAccessChanges
) {
	await requireForm(db, formId, userId, "edit", "edit_forms");
	const invalid = invalidOrigins(changes.allowedOrigins ?? []);
	if (invalid.length > 0) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: `Not a website address: ${invalid.join(", ")}. Use the form https://example.com.`,
		});
	}
	const [updated] = await db
		.update(form)
		.set({
			...(changes.allowedOrigins
				? { allowedOrigins: normalizeOrigins(changes.allowedOrigins) }
				: {}),
			...(changes.access ? { websiteAccess: changes.access } : {}),
			...(changes.lockFieldIds === undefined
				? {}
				: { lockFieldIds: changes.lockFieldIds }),
		})
		.where(eq(form.id, formId))
		.returning();
	if (!updated) {
		throw new TRPCError({ code: "NOT_FOUND", message: "Form not found" });
	}
	return { row: updated, website: toFormDto(updated, config).website };
}

/**
 * Creates (or replaces) the form's submit key and returns it once. Only its
 * hash is stored, so it can't be shown again; a replaced key stops working.
 */
export async function createSubmitKey(
	db: Database,
	userId: string,
	formId: string
): Promise<{ hint: string; key: string }> {
	await requireForm(db, formId, userId, "edit", "edit_forms");
	const { hash, hint, key } = generateSubmitKey();
	await db
		.update(form)
		.set({ submitKeyHash: hash, submitKeyHint: hint })
		.where(eq(form.id, formId));
	return { hint, key };
}

type WebsiteRow = Pick<
	FormRow,
	| "allowedOrigins"
	| "captchaProvider"
	| "customDomain"
	| "lockFieldIds"
	| "slug"
	| "submitKeyHash"
	| "submitKeyHint"
	| "useCaptcha"
	| "websiteAccess"
>;

/** True when browser submissions can pass: a captcha is on and this instance can check it. */
export function hasEnforceableCaptcha(
	config: AppConfig,
	row: Pick<FormRow, "captchaProvider" | "useCaptcha">
): boolean {
	return row.useCaptcha && canEnforceCaptcha(config, row.captchaProvider);
}

/** The website endpoint, on the same origin as the form's share link (as the Share tab shows it). */
export function websiteEndpoint(
	config: AppConfig,
	row: Pick<FormRow, "customDomain" | "slug">
): string {
	const { origin } = new URL(shareUrl(config, row.slug, row.customDomain));
	return `${origin}/api/v1/forms/${row.slug}/submissions`;
}

/**
 * Why browser submissions will be refused, or null when they can work.
 * Only "browser" access depends on the captcha; the server path uses the key.
 */
export function browserCaptchaWarning(
	config: AppConfig,
	row: Pick<FormRow, "captchaProvider" | "useCaptcha" | "websiteAccess">
): string | null {
	if (row.websiteAccess !== "browser" || hasEnforceableCaptcha(config, row)) {
		return null;
	}
	if (!row.useCaptcha) {
		return "Browser submissions will be refused until the form's captcha is turned on (update_form_settings with useCaptcha: true and a captchaProvider this instance has keys for).";
	}
	return `Browser submissions will be refused: this instance has no ${row.captchaProvider} keys, so the captcha can't be checked. Pick another captchaProvider with update_form_settings, or ask an administrator to configure ${row.captchaProvider}.`;
}

/** Everything an agent needs to know about a form's website submissions. Never includes the submit key. */
export function websiteSummary(config: AppConfig, row: WebsiteRow) {
	return {
		access: row.websiteAccess,
		allowedOrigins: row.allowedOrigins,
		captchaEnforceable: hasEnforceableCaptcha(config, row),
		captchaProvider: row.captchaProvider,
		endpoint: { method: "POST" as const, url: websiteEndpoint(config, row) },
		hasSubmitKey: row.submitKeyHash !== null,
		lockFieldIds: row.lockFieldIds,
		submitKeyHint: row.submitKeyHint,
		useCaptcha: row.useCaptcha,
	};
}
