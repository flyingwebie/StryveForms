import type { Database } from "@StryveForms/db";
import { user } from "@StryveForms/db/schema/auth";
import { instanceSettings, workspace } from "@StryveForms/db/schema/forms";
import type { EmailBranding } from "@StryveForms/emails/components/layout";
import type { EmailSettings } from "@StryveForms/emails/settings";
import {
	mergeTemplateContentOverrides,
	type TemplateContentOverrides,
	templateContentOverridesSchema,
} from "@StryveForms/emails/template-content";
import type { WorkspaceBrand } from "@StryveForms/forms/brand";
import { count, eq } from "drizzle-orm";

import type { AppConfig } from "../context";

export const INSTANCE_ID = "default";
const CACHE_MS = 30_000;

export type InstanceSettings = typeof instanceSettings.$inferSelect;

let cached: { at: number; value: InstanceSettings } | null = null;

export function clearInstanceCache() {
	cached = null;
}

/** Branding and access rules of this installation (created on first read). */
export async function getInstanceSettings(
	db: Database
): Promise<InstanceSettings> {
	if (cached && Date.now() - cached.at < CACHE_MS) {
		return cached.value;
	}
	let [row] = await db
		.select()
		.from(instanceSettings)
		.where(eq(instanceSettings.id, INSTANCE_ID));
	if (!row) {
		[row] = await db
			.insert(instanceSettings)
			.values({ id: INSTANCE_ID })
			.onConflictDoNothing()
			.returning();
		[row] = row
			? [row]
			: await db
					.select()
					.from(instanceSettings)
					.where(eq(instanceSettings.id, INSTANCE_ID));
	}
	if (!row) {
		throw new Error("Could not load instance settings");
	}
	cached = { at: Date.now(), value: row };
	return row;
}

export async function hasUsers(db: Database): Promise<boolean> {
	const [row] = await db.select({ n: count() }).from(user);
	return (row?.n ?? 0) > 0;
}

/** Makes a relative URL (e.g. an uploaded logo) absolute for emails. */
function absolute(url: string | null, base: string): string | null {
	if (!url) {
		return null;
	}
	return url.startsWith("http")
		? url
		: `${base}${url.startsWith("/") ? "" : "/"}${url}`;
}

/** Where a workspace keeps its own email design, inside `workspace.settings`. */
export const WORKSPACE_EMAIL_DESIGN_KEY = "emailDesign";

/** The workspace's own email design, or null when it follows the instance's. */
export function workspaceEmailDesign(
	settings: Record<string, unknown> | null | undefined
): Partial<EmailSettings> | null {
	const design = settings?.[WORKSPACE_EMAIL_DESIGN_KEY];
	return design && typeof design === "object"
		? (design as Partial<EmailSettings>)
		: null;
}

/**
 * Where a workspace keeps its own template content overrides, inside
 * `workspace.settings` — a sibling of `WORKSPACE_EMAIL_DESIGN_KEY`. Unlike
 * the design, this always applies (content and colours are independent):
 * it isn't gated by whether the workspace has turned on its own design.
 */
export const WORKSPACE_EMAIL_CONTENT_KEY = "emailContent";

/** The workspace's own saved content overrides, or `{}` when it has none. */
export function workspaceEmailContent(
	settings: Record<string, unknown> | null | undefined
): TemplateContentOverrides {
	const parsed = templateContentOverridesSchema.safeParse(
		settings?.[WORKSPACE_EMAIL_CONTENT_KEY]
	);
	return parsed.success ? parsed.data : {};
}

/** The instance's saved content overrides, or `{}` when it has none. */
export function instanceEmailContent(
	settings: Pick<InstanceSettings, "emailTemplateContent">
): TemplateContentOverrides {
	const parsed = templateContentOverridesSchema.safeParse(
		settings.emailTemplateContent
	);
	return parsed.success ? parsed.data : {};
}

/**
 * Applies a workspace's branding over the instance's email branding:
 *   1. its brand guideline's accent colour and logo, when set;
 *   2. its own email design, when it has one (this wins over everything).
 * A workspace logo replaces the instance's dark-mode logo too, so a reader
 * in dark mode never sees another brand's logo.
 */
export function applyWorkspaceEmailBranding(
	base: EmailBranding,
	workspaceRow: {
		brand: Record<string, unknown>;
		settings: Record<string, unknown>;
	},
	appUrl: string
): EmailBranding {
	const branding: EmailBranding = { ...base };
	const brand = workspaceRow.brand as WorkspaceBrand;
	if (brand.color) {
		branding.accentColor = brand.color;
	}
	if (brand.logoPicture) {
		branding.logoUrl = absolute(brand.logoPicture, appUrl);
		branding.logoDarkUrl = null;
	}
	const design = workspaceEmailDesign(workspaceRow.settings);
	if (design) {
		Object.assign(branding, design, {
			logoDarkUrl: absolute(design.logoDarkUrl ?? null, appUrl),
			logoUrl: absolute(design.logoUrl ?? null, appUrl),
		});
	}
	return branding;
}

/**
 * Branding used in every email this installation sends: the admin's saved email
 * wrapper settings, falling back to the instance's general branding. Pass
 * `workspaceId` for emails sent in a workspace context (submissions, invites…)
 * so the workspace's own brand and email design take priority.
 */
export async function emailBranding(
	db: Database,
	config: AppConfig,
	opts?: {
		/** Leave out the workspace's own email design (previewing "follow the instance"). */
		ignoreWorkspaceDesign?: boolean;
		workspaceId?: string;
	}
): Promise<EmailBranding> {
	const settings = await getInstanceSettings(db);
	const emailSettings = (settings.emailSettings ??
		{}) as Partial<EmailSettings>;
	const instanceContent = instanceEmailContent(settings);
	const branding: EmailBranding = {
		...emailSettings,
		accentColor: emailSettings.accentColor ?? settings.primaryColor,
		appName: settings.name || config.appName,
		appUrl: config.appUrl,
		logoDarkUrl: absolute(
			emailSettings.logoDarkUrl ?? settings.logoDarkUrl,
			config.appUrl
		),
		logoUrl: absolute(emailSettings.logoUrl ?? settings.logoUrl, config.appUrl),
		templateContentOverrides: instanceContent,
	};
	if (!opts?.workspaceId) {
		return branding;
	}
	const [ws] = await db
		.select({ brand: workspace.brand, settings: workspace.settings })
		.from(workspace)
		.where(eq(workspace.id, opts.workspaceId));
	if (!ws) {
		return branding;
	}
	const wsSettings = opts.ignoreWorkspaceDesign
		? { ...ws.settings, [WORKSPACE_EMAIL_DESIGN_KEY]: null }
		: ws.settings;
	const withDesign = applyWorkspaceEmailBranding(
		branding,
		{ brand: ws.brand, settings: wsSettings },
		config.appUrl
	);
	// Content overrides are independent of the design toggle above (a
	// workspace's copy always applies, even with "Custom email design" off),
	// so they're read from the workspace's real settings, not `wsSettings`.
	withDesign.templateContentOverrides = mergeTemplateContentOverrides(
		instanceContent,
		workspaceEmailContent(ws.settings)
	);
	return withDesign;
}
