import type { FormField } from "@StryveForms/forms/types";
import {
	Field,
	FieldDescription,
	FieldLabel,
	FieldSet,
} from "@StryveForms/ui/components/field";
import { Input } from "@StryveForms/ui/components/input";

import { useEditor } from "../../state/editor-context";

const LINK_PLACEHOLDER = "{{link}}";

/**
 * Privacy policy checkbox: the policy link, the consent sentence around it
 * (with a `{{link}}` placeholder for where the link goes), and the link's
 * own visible text. "Required" lives in the shared Visibility settings
 * (General tab), where every field's required toggle already is.
 */
export function PrivacyPolicyPanel({ field }: { field: FormField }) {
	const { updateField } = useEditor();
	const text = field.privacy_policy_text ?? "";
	const hasPlaceholder = text.includes(LINK_PLACEHOLDER);

	return (
		<FieldSet>
			<Field>
				<FieldLabel htmlFor={`${field.id}-privacy-url`}>
					Privacy policy URL
				</FieldLabel>
				<Input
					id={`${field.id}-privacy-url`}
					onChange={(e) =>
						updateField(field.id, { privacy_policy_url: e.target.value })
					}
					placeholder="https://example.com/privacy"
					type="url"
					value={field.privacy_policy_url ?? ""}
				/>
				<FieldDescription>
					Opens in a new tab when a respondent clicks the link below.
				</FieldDescription>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${field.id}-privacy-text`}>
					Consent text
				</FieldLabel>
				<Input
					id={`${field.id}-privacy-text`}
					onChange={(e) =>
						updateField(field.id, { privacy_policy_text: e.target.value })
					}
					placeholder="I have read and accept the {{link}}."
					value={field.privacy_policy_text ?? ""}
				/>
				<FieldDescription>
					Shown next to the checkbox. Include {LINK_PLACEHOLDER} where the
					policy link should appear
					{hasPlaceholder ? "" : " — it's missing, so no link will show"}.
				</FieldDescription>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${field.id}-privacy-link-text`}>
					Link text
				</FieldLabel>
				<Input
					id={`${field.id}-privacy-link-text`}
					onChange={(e) =>
						updateField(field.id, {
							privacy_policy_link_text: e.target.value,
						})
					}
					placeholder="Privacy Policy"
					value={field.privacy_policy_link_text ?? ""}
				/>
				<FieldDescription>
					The clickable words that replace {LINK_PLACEHOLDER} in the consent
					text above.
				</FieldDescription>
			</Field>
		</FieldSet>
	);
}
