import type { FormField } from "@StryveForms/forms/types";
import { t } from "@StryveForms/i18n/t";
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
					{t("Privacy policy URL")}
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
					{t("Opens in a new tab when a respondent clicks the link below.")}
				</FieldDescription>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${field.id}-privacy-text`}>
					{t("Consent text")}
				</FieldLabel>
				<Input
					id={`${field.id}-privacy-text`}
					onChange={(e) =>
						updateField(field.id, { privacy_policy_text: e.target.value })
					}
					placeholder={t("I have read and accept the {{link}}.")}
					value={field.privacy_policy_text ?? ""}
				/>
				<FieldDescription>
					{t(
						"Shown next to the checkbox. Include {value} where the policy link should appear{value2}.",
						{
							value: LINK_PLACEHOLDER,
							value2: hasPlaceholder
								? ""
								: ` ${t("— it's missing, so no link will show")}`,
						}
					)}
				</FieldDescription>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${field.id}-privacy-link-text`}>
					{t("Link text")}
				</FieldLabel>
				<Input
					id={`${field.id}-privacy-link-text`}
					onChange={(e) =>
						updateField(field.id, {
							privacy_policy_link_text: e.target.value,
						})
					}
					placeholder={t("Privacy Policy")}
					value={field.privacy_policy_link_text ?? ""}
				/>
				<FieldDescription>
					{t(
						"The clickable words that replace {value} in the consent text above.",
						{ value: LINK_PLACEHOLDER }
					)}
				</FieldDescription>
			</Field>
		</FieldSet>
	);
}
