import { t, tr } from "@StryveForms/i18n/t";
import { Textarea } from "@StryveForms/ui/components/textarea";

import { useEditor } from "../state/editor-context";
import { SettingsFullRow, SettingsSection } from "./settings-row";

export function CustomCodeSection() {
	const { patch, readOnly, state } = useEditor();
	const { settings } = state;

	return (
		<fieldset className="flex flex-col gap-8" disabled={readOnly}>
			<SettingsSection
				description={t(
					"Add custom CSS and head HTML. Use with care — invalid code can break your form."
				)}
				title={t("Custom code")}
			>
				<SettingsFullRow htmlFor="custom-css" label={t("Custom CSS")}>
					<Textarea
						className="min-h-32 font-mono"
						id="custom-css"
						onChange={(e) => patch({ customCss: e.target.value })}
						value={settings.customCss ?? ""}
					/>
					<p className="mt-1.5 text-muted-foreground text-xs">
						{tr(
							'Applies everywhere the form is shown. Target <0>.sf-field</0>, <1>.sf-input</1>, <2>.sf-button-primary</2> or <3>[data-field-name="Email"]</3>.',
							{
								0: (text) => <code className="font-mono">{text}</code>,
								1: (text) => <code className="font-mono">{text}</code>,
								2: (text) => <code className="font-mono">{text}</code>,
								3: (text) => <code className="font-mono">{text}</code>,
							}
						)}
					</p>
				</SettingsFullRow>
				<SettingsFullRow htmlFor="embed-css" label={t("Embed CSS")}>
					<Textarea
						className="min-h-32 font-mono"
						id="embed-css"
						onChange={(e) => patch({ embedCss: e.target.value })}
						value={settings.embedCss ?? ""}
					/>
					<p className="mt-1.5 text-muted-foreground text-xs">
						{t("Only applies when the form is embedded on another website.")}
					</p>
				</SettingsFullRow>
				<SettingsFullRow htmlFor="custom-head-code" label={t("Head HTML")}>
					<Textarea
						className="min-h-32 font-mono"
						id="custom-head-code"
						onChange={(e) => patch({ customCode: e.target.value })}
						value={settings.customCode ?? ""}
					/>
				</SettingsFullRow>
			</SettingsSection>
		</fieldset>
	);
}
