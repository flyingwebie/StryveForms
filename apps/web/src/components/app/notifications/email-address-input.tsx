import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@StryveForms/ui/components/dropdown-menu";
import { Label } from "@StryveForms/ui/components/label";
import { RichTextEditor } from "@StryveForms/ui/components/rich-text-editor";
import { AtSignIcon, ChevronDownIcon } from "lucide-react";

import { withEmailField } from "./email-address-value";

interface EmailField {
	id: string;
	name: string;
}

/** "Use the respondent's email": one button for one email field, a menu for several. */
function EmailFieldPicker({
	fields,
	onPick,
}: {
	fields: readonly EmailField[];
	onPick: (field: EmailField) => void;
}) {
	const [only] = fields;
	if (fields.length === 1 && only) {
		return (
			<Button
				onClick={() => onPick(only)}
				size="sm"
				type="button"
				variant="ghost"
			>
				<AtSignIcon /> {t("Use respondent's email")}
			</Button>
		);
	}
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={<Button size="sm" type="button" variant="ghost" />}
			>
				<AtSignIcon /> {t("Use respondent's email")} <ChevronDownIcon />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				{fields.map((field) => (
					<DropdownMenuItem key={field.id} onClick={() => onPick(field)}>
						{field.name}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

/**
 * An email address box for notifications: type addresses, or use one of
 * the form's email fields (shown as a chip, filled with the respondent's
 * answer when the email is sent). No text formatting.
 */
export function EmailAddressInput({
	description,
	emailFields,
	label,
	multiple,
	onChange,
	placeholder,
	value,
}: {
	description?: string;
	emailFields: readonly EmailField[];
	label: string;
	/** A comma-separated list ("Send to") rather than one address ("Reply-to"). */
	multiple: boolean;
	onChange: (html: string) => void;
	placeholder: string;
	value: string;
}) {
	return (
		<div className="space-y-1.5">
			<div className="flex min-h-8 items-center justify-between gap-2">
				<Label>{label}</Label>
				{emailFields.length > 0 ? (
					<EmailFieldPicker
						fields={emailFields}
						onPick={(field) => onChange(withEmailField(value, field, multiple))}
					/>
				) : null}
			</div>
			<RichTextEditor
				aria-label={label}
				mentions={emailFields.map((f) => ({ id: f.id, label: f.name }))}
				onChange={onChange}
				placeholder={placeholder}
				singleLine
				toolbar="none"
				value={value}
			/>
			{description ? (
				<p className="text-muted-foreground text-xs">{description}</p>
			) : null}
		</div>
	);
}
