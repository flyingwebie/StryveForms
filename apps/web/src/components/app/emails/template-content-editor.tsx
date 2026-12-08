import type { EmailTemplateId } from "@StryveForms/emails/preview";
import {
	type AuthLinkContent,
	type EditableTemplateId,
	TEMPLATE_CONTENT_FIELDS_BY_ID,
	TEMPLATE_CONTENT_PLACEHOLDERS,
	type TemplateContentField,
	type TemplateContentOverrides,
} from "@StryveForms/emails/template-content";
import { Badge } from "@StryveForms/ui/components/badge";
import { Button } from "@StryveForms/ui/components/button";
import { Input } from "@StryveForms/ui/components/input";
import { Label } from "@StryveForms/ui/components/label";
import { Textarea } from "@StryveForms/ui/components/textarea";
import { toast } from "sonner";

const FIELD_LABELS: Record<TemplateContentField, string> = {
	body: "Body",
	buttonLabel: "Button label",
	heading: "Heading",
	subject: "Subject",
};

type FlatOverride = Partial<Record<string, string | undefined>>;

function isEditableTemplate(id: EmailTemplateId): id is EditableTemplateId {
	return id in TEMPLATE_CONTENT_FIELDS_BY_ID;
}

function copyPlaceholder(key: string) {
	const token = `{{${key}}}`;
	navigator.clipboard?.writeText(token).catch(() => undefined);
	toast.success(`Copied ${token}`);
}

function PlaceholderList({ templateId }: { templateId: EditableTemplateId }) {
	const placeholders = TEMPLATE_CONTENT_PLACEHOLDERS[templateId];
	if (placeholders.length === 0) {
		return null;
	}
	return (
		<div className="space-y-1.5">
			<p className="text-subtle-foreground text-xs">
				Placeholders (click to copy)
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

function FlatFields({
	fields,
	idPrefix,
	onChange,
	value,
}: {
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
							<Textarea
								id={inputId}
								onChange={(e) =>
									onChange({ ...value, [field]: e.target.value })
								}
								rows={4}
								value={current}
							/>
						) : (
							<Input
								id={inputId}
								onChange={(e) =>
									onChange({ ...value, [field]: e.target.value })
								}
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
					<p className="font-medium text-sm">Content</p>
					<p className="text-muted-foreground text-xs">
						Override this template's wording. A field left blank keeps the
						default text — this is independent of the design above.
					</p>
				</div>
				<Button onClick={handleReset} size="sm" type="button" variant="ghost">
					Reset to default
				</Button>
			</div>

			{templateId === "auth-link" ? (
				<div className="space-y-4">
					<div>
						<p className="mb-2 font-medium text-subtle-foreground text-xs uppercase tracking-wide">
							Verify email
						</p>
						<FlatFields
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
							Reset password
						</p>
						<FlatFields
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
