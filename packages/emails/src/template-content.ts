import { z } from "zod";

/**
 * Per-template copy overrides (Settings → Email design / Admin → Emails →
 * "Content"), layered on top of a template's built-in default copy. A field
 * left unset keeps today's exact text — nothing changes for an instance that
 * never opens the Content section.
 *
 * `body` is always plain text: paragraphs are separated by a blank line and
 * single line breaks become `<br />`, but no raw HTML is ever accepted from
 * it (see `PlainTextBody` in ./components/primitives, which is the only
 * place a resolved `body` is rendered). `{{placeholder}}` tokens are
 * substituted from the template's own dynamic values — see
 * `TEMPLATE_CONTENT_PLACEHOLDERS` for the list each template supports.
 */

export type TemplateContentField =
	| "body"
	| "buttonLabel"
	| "heading"
	| "subject";

const FIELD_MAX_LENGTH: Record<TemplateContentField, number> = {
	// Rich text bodies are HTML, so they need more room than plain text.
	body: 20_000,
	buttonLabel: 60,
	heading: 200,
	subject: 200,
};

function field(name: TemplateContentField) {
	return z.string().max(FIELD_MAX_LENGTH[name]).optional();
}

function flatSchema<F extends TemplateContentField>(fields: readonly F[]) {
	const shape = {} as Record<F, ReturnType<typeof field>>;
	for (const f of fields) {
		shape[f] = field(f);
	}
	return z.object(shape).partial();
}

const AUTH_LINK_KIND_FIELDS = [
	"subject",
	"heading",
	"body",
	"buttonLabel",
] as const;
const authLinkKindSchema = flatSchema(AUTH_LINK_KIND_FIELDS);

export const formCreatedContentSchema = flatSchema([
	"subject",
	"heading",
	"body",
	"buttonLabel",
] as const);
export const importFinishedContentSchema = flatSchema([
	"subject",
	"heading",
	"body",
	"buttonLabel",
] as const);
export const integrationFailedContentSchema = flatSchema([
	"subject",
	"body",
	"buttonLabel",
] as const);
export const submissionNotificationContentSchema = flatSchema([
	"body",
	"buttonLabel",
] as const);
export const workspaceInviteContentSchema = flatSchema([
	"subject",
	"heading",
	"body",
	"buttonLabel",
] as const);

/** `auth-link` renders two independent copies (verify-email vs reset-password). */
export const authLinkContentSchema = z
	.object({
		resetPassword: authLinkKindSchema,
		verifyEmail: authLinkKindSchema,
	})
	.partial();

export type FormCreatedContent = z.infer<typeof formCreatedContentSchema>;
export type ImportFinishedContent = z.infer<typeof importFinishedContentSchema>;
export type IntegrationFailedContent = z.infer<
	typeof integrationFailedContentSchema
>;
export type SubmissionNotificationContent = z.infer<
	typeof submissionNotificationContentSchema
>;
export type WorkspaceInviteContent = z.infer<
	typeof workspaceInviteContentSchema
>;
export type AuthLinkContent = z.infer<typeof authLinkContentSchema>;
export type AuthLinkKindContent = z.infer<typeof authLinkKindSchema>;

/** One schema per editable template id — the shape a saved override must match. */
export const TEMPLATE_CONTENT_SCHEMAS = {
	"auth-link": authLinkContentSchema,
	"form-created": formCreatedContentSchema,
	"import-finished": importFinishedContentSchema,
	"integration-failed": integrationFailedContentSchema,
	"submission-notification": submissionNotificationContentSchema,
	"workspace-invite": workspaceInviteContentSchema,
} as const;

export type EditableTemplateId = keyof typeof TEMPLATE_CONTENT_SCHEMAS;

/**
 * Which fields each editable template actually has, in display order — for
 * the Content section's UI, so it only shows inputs the template renders.
 * `auth-link` has the same fields for both of its kinds.
 */
export const TEMPLATE_CONTENT_FIELDS_BY_ID: Record<
	EditableTemplateId,
	readonly TemplateContentField[]
> = {
	"auth-link": AUTH_LINK_KIND_FIELDS,
	"form-created": ["subject", "heading", "body", "buttonLabel"],
	"import-finished": ["subject", "heading", "body", "buttonLabel"],
	"integration-failed": ["subject", "body", "buttonLabel"],
	"submission-notification": ["body", "buttonLabel"],
	"workspace-invite": ["subject", "heading", "body", "buttonLabel"],
};

/** The full saved overrides map (instance or workspace): template id -> its content override. */
export const templateContentOverridesSchema = z
	.object({
		"auth-link": authLinkContentSchema,
		"form-created": formCreatedContentSchema,
		"import-finished": importFinishedContentSchema,
		"integration-failed": integrationFailedContentSchema,
		"submission-notification": submissionNotificationContentSchema,
		"workspace-invite": workspaceInviteContentSchema,
	})
	.partial();
export type TemplateContentOverrides = z.infer<
	typeof templateContentOverridesSchema
>;

/** Only the templates a workspace (rather than just the instance) can override. */
export const WORKSPACE_EDITABLE_TEMPLATE_IDS = [
	"form-created",
	"import-finished",
	"integration-failed",
	"submission-notification",
	"workspace-invite",
] as const;

/** A single template's draft content, as sent by the preview/send-test "content" field. */
export const templateContentDraftSchema = z.union([
	authLinkContentSchema,
	formCreatedContentSchema,
	importFinishedContentSchema,
	integrationFailedContentSchema,
	submissionNotificationContentSchema,
	workspaceInviteContentSchema,
]);
export type TemplateContentDraft = z.infer<typeof templateContentDraftSchema>;

/* -------------------------------- Defaults -------------------------------- */

/** Default copy, by template id — every field is always present (unlike the optional override types above). */
export interface TemplateContentDefaultsMap {
	"form-created": Required<FormCreatedContent>;
	"import-finished": Required<ImportFinishedContent>;
	"integration-failed": Required<IntegrationFailedContent>;
	"submission-notification": Required<SubmissionNotificationContent>;
	"workspace-invite": Required<WorkspaceInviteContent>;
}

/** Today's exact copy for the five templates sent in a workspace's name. */
export const DEFAULT_TEMPLATE_CONTENT: TemplateContentDefaultsMap = {
	"form-created": {
		body: 'Your form "{{formTitle}}" was created. Share it with this link:',
		buttonLabel: "Open your form",
		heading: "Your form is live 🎉",
		subject: 'Your form "{{formTitle}}" is ready',
	},
	"import-finished": {
		body: "Imported {{forms}} forms, {{submissions}} submissions, {{files}} files and {{integrations}} integrations.",
		buttonLabel: "Open dashboard",
		// `statusWord` already carries "is done" / "failed" — see
		// `TEMPLATE_CONTENT_PLACEHOLDERS`.
		heading: "Your {{sourceName}} import {{statusWord}}",
		subject: "Your {{sourceName}} import {{statusWord}}",
	},
	"integration-failed": {
		body: 'We tried to run the {{integrationName}} integration for your form "{{formTitle}}", but it failed. Here is the error we got:',
		buttonLabel: "Open integration settings",
		subject: 'Integration issue with your form "{{formTitle}}"',
	},
	"submission-notification": {
		body: "New form submission",
		buttonLabel: "Edit submission",
	},
	"workspace-invite": {
		body: '{{inviterClause}} invited you to the workspace "{{workspaceName}}". {{appName}} is an open-source tool for building forms and collecting answers.',
		buttonLabel: "Accept invitation",
		heading: "Join {{workspaceName}} on {{appName}}",
		// Matches the subject the real send paths (workspace.ts, backup/index.ts)
		// already use — keep this in sync with them if that wording changes.
		subject: "You're invited to {{workspaceName}} on {{appName}}",
	},
};

/** Default copy for each of `auth-link`'s two independent kinds. */
export interface AuthLinkContentDefaultsMap {
	resetPassword: Required<AuthLinkKindContent>;
	verifyEmail: Required<AuthLinkKindContent>;
}

/** Today's exact copy for `auth-link`'s two independent kinds. */
export const DEFAULT_AUTH_LINK_CONTENT: AuthLinkContentDefaultsMap = {
	resetPassword: {
		body: "We received a request to reset your password. Click the button below to choose a new one. The link expires in 1 hour.",
		buttonLabel: "Reset password",
		heading: "Reset your password",
		subject: "Reset your password",
	},
	verifyEmail: {
		body: "Please confirm your email address to finish setting up your account.",
		buttonLabel: "Verify email",
		heading: "Confirm your email",
		subject: "Confirm your email",
	},
};

/** The merge-tag placeholders each editable template's content can use. */
export const TEMPLATE_CONTENT_PLACEHOLDERS: Record<
	EditableTemplateId,
	{ key: string; label: string }[]
> = {
	"auth-link": [
		{ key: "name", label: "Recipient's name" },
		{ key: "appName", label: "App name" },
	],
	"form-created": [
		{ key: "formTitle", label: "Form title" },
		{ key: "appName", label: "App name" },
	],
	"import-finished": [
		{ key: "sourceName", label: "Import source (e.g. OpnForm)" },
		{ key: "statusWord", label: '"is done" or "failed"' },
		{ key: "forms", label: "Forms imported" },
		{ key: "submissions", label: "Submissions imported" },
		{ key: "files", label: "Files imported" },
		{ key: "integrations", label: "Integrations imported" },
	],
	"integration-failed": [
		{ key: "integrationName", label: "Integration name" },
		{ key: "formTitle", label: "Form title" },
	],
	"submission-notification": [{ key: "formTitle", label: "Form title" }],
	"workspace-invite": [
		{ key: "workspaceName", label: "Workspace name" },
		{ key: "inviterClause", label: 'Inviter, e.g. "Ada has"' },
		{ key: "appName", label: "App name" },
	],
};

/* ------------------------------ Substitution ------------------------------ */

const PLACEHOLDER_PATTERN = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

/**
 * Replaces every `{{var}}` token in `text` with `vars[var]`, leaving unknown
 * tokens untouched. Plain string substitution only — rendering the result
 * safely is the caller's job (React escapes text children automatically;
 * `body` goes through `PlainTextBody`, which never interprets it as HTML).
 */
export function substitutePlaceholders(
	text: string,
	vars: Record<string, string>
): string {
	return text.replace(PLACEHOLDER_PATTERN, (match, key: string) =>
		key in vars ? (vars[key] as string) : match
	);
}

const HTML_ESCAPES: Record<string, string> = {
	'"': "&quot;",
	"&": "&amp;",
	"'": "&#39;",
	"<": "&lt;",
	">": "&gt;",
};
const HTML_SPECIAL = /[&<>"']/g;

function escapeHtml(value: string): string {
	return value.replace(HTML_SPECIAL, (char) => HTML_ESCAPES[char] ?? char);
}

const STARTS_WITH_TAG = /^\s*</;
const TAG = /<[^>]*>/g;
const NBSP = /&nbsp;/g;

/** An override counts as set when it has visible text: an empty editor saves `<p></p>`. */
export function hasContent(value: string | undefined): value is string {
	if (!value) {
		return false;
	}
	const text = STARTS_WITH_TAG.test(value)
		? value.replace(TAG, "").replace(NBSP, " ")
		: value;
	return text.trim().length > 0;
}

function resolveField(
	override: string | undefined,
	fallback: string,
	vars: Record<string, string>
): string {
	const raw = hasContent(override) ? override : fallback;
	// In a rich text body the values go into HTML, so a form title like
	// "<b>Hi</b>" stays text instead of becoming formatting.
	if (STARTS_WITH_TAG.test(raw)) {
		const escaped: Record<string, string> = {};
		for (const [key, value] of Object.entries(vars)) {
			escaped[key] = escapeHtml(value);
		}
		return substitutePlaceholders(raw, escaped);
	}
	return substitutePlaceholders(raw, vars);
}

/**
 * Resolves one of the five workspace-sendable templates' final subject /
 * heading / body / buttonLabel: `overrides` wins field by field over the
 * built-in default copy, then `{{placeholder}}` tokens are substituted from
 * `vars`. Only the fields that template id actually has come back.
 */
export function resolveTemplateContent<
	Id extends keyof typeof DEFAULT_TEMPLATE_CONTENT,
>(
	id: Id,
	overrides: Partial<(typeof DEFAULT_TEMPLATE_CONTENT)[Id]> | null | undefined,
	vars: Record<string, string>
): (typeof DEFAULT_TEMPLATE_CONTENT)[Id] {
	const defaults = DEFAULT_TEMPLATE_CONTENT[id];
	const result = {} as Record<string, string>;
	for (const key of Object.keys(defaults)) {
		const typedKey = key as keyof typeof defaults;
		const override = (overrides as Record<string, string> | null | undefined)?.[
			key
		];
		result[key] = resolveField(override, defaults[typedKey] as string, vars);
	}
	return result as (typeof DEFAULT_TEMPLATE_CONTENT)[Id];
}

/** Same resolution as `resolveTemplateContent`, for `auth-link`'s two independent kinds. */
export function resolveAuthLinkContent(
	kind: "reset-password" | "verify-email",
	overrides: AuthLinkContent | null | undefined,
	vars: Record<string, string>
): (typeof DEFAULT_AUTH_LINK_CONTENT)["verifyEmail"] {
	const key = kind === "verify-email" ? "verifyEmail" : "resetPassword";
	const defaults = DEFAULT_AUTH_LINK_CONTENT[key];
	const kindOverride = overrides?.[key];
	const result = {} as Record<string, string>;
	for (const fieldKey of Object.keys(defaults)) {
		const typedKey = fieldKey as keyof typeof defaults;
		result[fieldKey] = resolveField(
			kindOverride?.[typedKey],
			defaults[typedKey],
			vars
		);
	}
	return result as (typeof DEFAULT_AUTH_LINK_CONTENT)["verifyEmail"];
}

/** Shallow-merges a workspace override's fields over an instance override's, for one flat template. */
export function mergeFlatContent<
	T extends Partial<Record<string, string | undefined>>,
>(
	instanceOverride: T | null | undefined,
	workspaceOverride: T | null | undefined
): T {
	return { ...(instanceOverride ?? {}), ...(workspaceOverride ?? {}) } as T;
}

/**
 * Combines an instance's saved content overrides with a workspace's: for
 * each of the five workspace-sendable templates, the workspace's fields win
 * field by field over the instance's. `auth-link` has no workspace concept,
 * so only the instance's override ever applies to it.
 */
export function mergeTemplateContentOverrides(
	instanceOverrides: TemplateContentOverrides | null | undefined,
	workspaceOverrides: TemplateContentOverrides | null | undefined
): TemplateContentOverrides {
	const merged: TemplateContentOverrides = {
		"auth-link": instanceOverrides?.["auth-link"],
	};
	for (const id of WORKSPACE_EDITABLE_TEMPLATE_IDS) {
		merged[id] = mergeFlatContent(
			instanceOverrides?.[id],
			workspaceOverrides?.[id]
		);
	}
	return merged;
}

/**
 * Merges an unsaved draft (the preview/send-test "content" input, for
 * whichever template is currently selected) over the saved override for
 * that same template id — so the live preview reflects typing immediately,
 * without needing a save first. `auth-link`'s nested shape is merged kind
 * by kind; every other template is a flat merge.
 */
export function mergeTemplateContentDraft<Id extends EditableTemplateId>(
	id: Id,
	saved: TemplateContentOverrides[Id] | null | undefined,
	draft: TemplateContentDraft | null | undefined
): TemplateContentOverrides[Id] {
	if (id === "auth-link") {
		const savedAuthLink = saved as AuthLinkContent | null | undefined;
		const draftAuthLink = draft as AuthLinkContent | null | undefined;
		return {
			resetPassword: mergeFlatContent(
				savedAuthLink?.resetPassword,
				draftAuthLink?.resetPassword
			),
			verifyEmail: mergeFlatContent(
				savedAuthLink?.verifyEmail,
				draftAuthLink?.verifyEmail
			),
		} as TemplateContentOverrides[Id];
	}
	return mergeFlatContent(
		saved as Record<string, string | undefined> | null | undefined,
		draft as Record<string, string | undefined> | null | undefined
	) as TemplateContentOverrides[Id];
}
