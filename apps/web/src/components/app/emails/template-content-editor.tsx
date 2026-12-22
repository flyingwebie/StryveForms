import type { EmailTemplateId } from "@StryveForms/emails/preview";
import {
	type AuthLinkContent,
	DEFAULT_AUTH_LINK_CONTENT,
	DEFAULT_TEMPLATE_CONTENT,
	type EditableTemplateId,
	hasContent,
	TEMPLATE_CONTENT_FIELDS_BY_ID,
	TEMPLATE_CONTENT_PLACEHOLDERS,
	type TemplateContentField,
	type TemplateContentOverrides,
} from "@StryveForms/emails/template-content";
import { t } from "@StryveForms/i18n/t";
import { Badge } from "@StryveForms/ui/components/badge";
import { Button } from "@StryveForms/ui/components/button";
import { Input } from "@StryveForms/ui/components/input";
import { Label } from "@StryveForms/ui/components/label";
import { RichTextEditor } from "@StryveForms/ui/components/rich-text-editor";
import { toast } from "sonner";

const FIELD_LABELS: Record<TemplateContentField, string> = {
	body: t("Body"),
	buttonLabel: t("Button label"),
	heading: t("Heading"),
	subject: t("Subject"),
};

type FlatOverride = Partial<Record<string, string | undefined>>;

function isEditableTemplate(id: EmailTemplateId): id is EditableTemplateId {
	return id in TEMPLATE_CONTENT_FIELDS_BY_ID;
}

function copyPlaceholder(key: string) {
	const token = `{{${key}}}`;
	navigator.clipboard?.writeText(token).catch(() => undefined);
	toast.success(t("Copied {token}", { token }));
}

function PlaceholderList({ templateId }: { templateId: EditableTemplateId }) {
	const placeholders = TEMPLATE_CONTENT_PLACEHOLDERS[templateId];
	if (placeholders.length === 0) {
		return null;
	}
	return (
		<div className="space-y-1.5">
			<p className="text-subtle-foreground text-xs">
				{t("Placeholders (click to copy)")}
			</p>
			<div className="flex flex-wrap gap-1.5">
				{placeholders.map((placeholder) => (
					<Badge
						className="cursor-pointer font-mono"
						key={placeholder.key}
						onClick={() => copyPlaceholder(placeholder.key)}
						title={placeholder.label}
						variant="outline"
					>
						{`{{${placeholder.key}}}`}
					</Badge>
				))}
			</div>
		</div>
	);
}

/** The built-in copy, shown as each field's placeholder so admins see what blank means. */
function defaultCopy(
	templateId: EditableTemplateId,
	kind?: "resetPassword" | "verifyEmail"
): FlatOverride {
	if (templateId === "auth-link") {
		return DEFAULT_AUTH_LINK_CONTENT[kind ?? "verifyEmail"];
	}
	return DEFAULT_TEMPLATE_CONTENT[templateId] as FlatOverride;
}

function FlatFields({
	defaults,
	fields,
	idPrefix,
	onChange,
	value,
}: {
	defaults: FlatOverride;
	fields: readonly TemplateContentField[];
	idPrefix: string;
	onChange: (next: FlatOverride) => void;
	value: FlatOverride | undefined;
}) {
	return (
		<div className="space-y-3">
			{fields.map((field) => {
				const inputId = `${idPrefix}-${field}`;
				const current = value?.[field] ?? "";
				return (
					<div className="space-y-1.5" key={field}>
						<Label htmlFor={inputId}>{FIELD_LABELS[field]}</Label>
						{field === "body" ? (
							<RichTextEditor
								aria-label={FIELD_LABELS[field]}
								key={inputId}
								minHeight={140}
								onChange={(html) =>
									// An emptied editor means "use the default text" again.
									onChange({
										...value,
										[field]: hasContent(html) ? html : undefined,
									})
								}
								placeholder={defaults[field]}
								toolbar="basic"
								value={current}
							/>
						) : (
							<Input
								id={inputId}
								onChange={(e) =>
									onChange({ ...value, [field]: e.target.value || undefined })
								}
								placeholder={defaults[field]}
								value={current}
							/>
						)}
					</div>
				);
			})}
		</div>
	);
}

/**
 * The "Content" section next to a template's live preview: subject/heading/
 * body/button overrides for whichever template the preview switcher has
 * selected, a placeholder reference, and "Reset to default". `value` is the
 * *whole* saved-or-draft overrides map (so switching templates keeps every
 * other template's edits), and `onChange` receives the whole map back.
 */
export function TemplateContentEditor({
	onChange,
	templateId,
	value,
}: {
	onChange: (next: TemplateContentOverrides) => void;
	templateId: EmailTemplateId;
	value: TemplateContentOverrides;
}) {
	if (!isEditableTemplate(templateId)) {
		return null;
	}
	const fields = TEMPLATE_CONTENT_FIELDS_BY_ID[templateId];
	const handleReset = () => onChange({ ...value, [templateId]: {} });

	return (
		<div className="space-y-4 rounded-xl border border-border p-4">
			<div className="flex items-start justify-between gap-3">
				<div className="space-y-1">
					<p className="font-medium text-sm">{t("Content")}</p>
					<p className="text-muted-foreground text-xs">
						{t(
							"Change this email's wording. A field left blank keeps the default text shown in grey."
						)}
					</p>
				</div>
				<Button onClick={handleReset} size="sm" type="button" variant="ghost">
					{t("Reset to default")}
				</Button>
			</div>

			{templateId === "auth-link" ? (
				<div className="space-y-4">
					<div>
						<p className="mb-2 font-medium text-subtle-foreground text-xs uppercase tracking-wide">
							{t("Verify email")}
						</p>
						<FlatFields
							defaults={defaultCopy("auth-link", "verifyEmail")}
							fields={fields}
							idPrefix="auth-link-verify"
							onChange={(next) =>
								onChange({
									...value,
									"auth-link": {
										...(value["auth-link"] as AuthLinkContent | undefined),
										verifyEmail: next,
									},
								})
							}
							value={
								(value["auth-link"] as AuthLinkContent | undefined)?.verifyEmail
							}
						/>
					</div>
					<div>
						<p className="mb-2 font-medium text-subtle-foreground text-xs uppercase tracking-wide">
							{t("Reset password")}
						</p>
						<FlatFields
							defaults={defaultCopy("auth-link", "resetPassword")}
							fields={fields}
							idPrefix="auth-link-reset"
							onChange={(next) =>
								onChange({
									...value,
									"auth-link": {
										...(value["auth-link"] as AuthLinkContent | undefined),
										resetPassword: next,
									},
								})
							}
							value={
								(value["auth-link"] as AuthLinkContent | undefined)
									?.resetPassword
							}
						/>
					</div>
				</div>
			) : (
				<FlatFields
					defaults={defaultCopy(templateId)}
					fields={fields}
					idPrefix={templateId}
					onChange={(next) => onChange({ ...value, [templateId]: next })}
					value={value[templateId] as FlatOverride | undefined}
				/>
			)}

			<PlaceholderList templateId={templateId} />
		</div>
	);
}
