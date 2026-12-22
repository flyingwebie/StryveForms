import type { FormField } from "@StryveForms/forms/types";
import { fieldWidthClass } from "../field-wrapper";
import { useFormLocale } from "../form-locale";

/** `nf-code`: raw HTML from the form owner, sandboxed in an iframe. */
export function LayoutCode({ field }: { field: FormField }) {
	const { dict } = useFormLocale();
	if (!field.content) {
		return null;
	}
	return (
		<div className={fieldWidthClass(field)}>
			<iframe
				className="w-full"
				sandbox="allow-scripts"
				srcDoc={field.content}
				title={field.name || dict.embeddedContent}
			/>
		</div>
	);
}
