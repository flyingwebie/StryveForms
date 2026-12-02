import { findMentions, mentionHtml } from "@StryveForms/forms/mentions";

/**
 * Puts a form's email field into an address value (stored as rich-text
 * HTML with mention spans). A list ("Send to") gets it appended after a
 * comma, unless it's already there; a single address ("Reply-to") is
 * replaced by it.
 */
export function withEmailField(
	value: string,
	field: { id: string; name: string },
	multiple: boolean
): string {
	const mention = mentionHtml(field);
	if (!multiple) {
		return mention;
	}
	if (findMentions(value).some((m) => m.fieldId === field.id)) {
		return value;
	}
	const current = value.replace(/^<p>|<\/p>$/g, "").trim();
	return current ? `${current}, ${mention}` : mention;
}
