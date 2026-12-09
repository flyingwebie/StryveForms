import type { FormField } from "@StryveForms/forms/types";

const DEFAULT_TEXT = "I have read and accept the {{link}}.";
const DEFAULT_LINK_TEXT = "Privacy Policy";
const LINK_PLACEHOLDER = "{{link}}";

/**
 * The privacy-policy checkbox's inline label: a short sentence with the
 * policy link stitched in wherever `{{link}}` appears in `privacy_policy_text`.
 * Nested inside the checkbox's `<label>` (see `field-wrapper.tsx`), but a
 * click on the link itself doesn't also toggle the checkbox — clicking
 * interactive content (an `<a>`) inside a `<label>` doesn't trigger the
 * label's own forwarded click on its associated control.
 */
export function PrivacyPolicyLabel({ field }: { field: FormField }) {
	const template =
		typeof field.privacy_policy_text === "string" && field.privacy_policy_text
			? field.privacy_policy_text
			: DEFAULT_TEXT;
	const linkText =
		typeof field.privacy_policy_link_text === "string" &&
		field.privacy_policy_link_text
			? field.privacy_policy_link_text
			: DEFAULT_LINK_TEXT;
	const url =
		typeof field.privacy_policy_url === "string"
			? field.privacy_policy_url
			: "";
	const index = template.indexOf(LINK_PLACEHOLDER);
	if (index === -1) {
		return <>{template}</>;
	}
	const before = template.slice(0, index);
	const after = template.slice(index + LINK_PLACEHOLDER.length);
	return (
		<>
			{before}
			{url ? (
				<a
					className="underline hover:no-underline"
					href={url}
					rel="noopener noreferrer"
					target="_blank"
				>
					{linkText}
				</a>
			) : (
				linkText
			)}
			{after}
		</>
	);
}
