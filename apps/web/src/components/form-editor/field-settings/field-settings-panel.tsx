import { blockForField } from "@StryveForms/forms/blocks";
import type { FormField } from "@StryveForms/forms/types";
import { t } from "@StryveForms/i18n/t";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@StryveForms/ui/components/tabs";

import { useState } from "react";

import { useEditor } from "../state/editor-context";
import { CommonFieldSettings } from "./common-fields";
import { DataSourceSection } from "./data-source-section";
import { FieldTypePicker } from "./field-type-picker";
import { FocusedImagePanel } from "./focused-image-panel";
import { LogicSection } from "./logic/logic-section";
import { BarcodePanel } from "./type-panels/barcode-panel";
import { ContentPanel } from "./type-panels/content-panel";
import { DatePanel } from "./type-panels/date-panel";
import { FilesPanel } from "./type-panels/files-panel";
import { MatrixPanel } from "./type-panels/matrix-panel";
import { NumericPanel } from "./type-panels/numeric-panel";
import { PhonePanel } from "./type-panels/phone-panel";
import { PrivacyPolicyPanel } from "./type-panels/privacy-policy-panel";
import { SelectPanel } from "./type-panels/select-panel";
import { TextPanel } from "./type-panels/text-panel";
import { ValidationSection } from "./validation-section";

/**
 * Up to five tabs don't fit a narrow settings panel, so the tab row scrolls
 * sideways on its own. The 5px bottom padding (cancelled by the negative
 * margin) keeps the active tab's underline, which sits 5px below the tab,
 * from being clipped by the scroll container.
 */
const TAB_ROW_SCROLL =
	"-mb-[5px] overflow-x-auto pb-[5px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

const TEXT_SHAPED = new Set(["text", "rich_text", "url"]);
const SELECT_SHAPED = new Set(["select", "multi_select"]);
const NUMERIC_SHAPED = new Set(["rating", "scale", "slider"]);
const LAYOUT_SHAPED = new Set([
	"nf-text",
	"nf-image",
	"nf-video",
	"nf-audio",
	"nf-code",
	"nf-page-break",
	"nf-divider",
]);
/** Every input type the condition engine (`propertyConditionMet`) supports. */
const WITH_VALIDATION = new Set([
	"text",
	"rich_text",
	"url",
	"email",
	"phone_number",
	"barcode",
	"number",
	"rating",
	"scale",
	"slider",
	"checkbox",
	"select",
	"multi_select",
	"date",
	"matrix",
	"files",
	"signature",
]);

function TypeSpecificPanel({
	field,
	onOpenDataSource,
}: {
	field: FormField;
	onOpenDataSource: () => void;
}) {
	if (TEXT_SHAPED.has(field.type) || field.type === "email") {
		return <TextPanel field={field} />;
	}
	if (field.type === "phone_number") {
		return <PhonePanel field={field} />;
	}
	if (field.type === "date") {
		return <DatePanel field={field} />;
	}
	if (SELECT_SHAPED.has(field.type)) {
		return <SelectPanel field={field} onOpenDataSource={onOpenDataSource} />;
	}
	if (field.type === "rating" || NUMERIC_SHAPED.has(field.type)) {
		return <NumericPanel field={field} />;
	}
	if (field.type === "files") {
		return <FilesPanel field={field} />;
	}
	if (field.type === "matrix") {
		return <MatrixPanel field={field} />;
	}
	if (field.type === "barcode") {
		return <BarcodePanel field={field} />;
	}
	if (
		field.type === "checkbox" &&
		blockForField(field)?.id === "privacy_policy"
	) {
		return <PrivacyPolicyPanel field={field} />;
	}
	return null;
}

export function FieldSettingsPanel() {
	const { readOnly, selectedField, state } = useEditor();
	const field = selectedField;
	const [tab, setTab] = useState("general");

	if (!field) {
		return (
			<div className="flex h-full items-center justify-center p-6 text-center text-muted-foreground text-xs">
				{t("Select a field to edit its settings.")}
			</div>
		);
	}

	const isLayoutBlock = LAYOUT_SHAPED.has(field.type);
	const hasDataSource = SELECT_SHAPED.has(field.type);
	const hasValidation = WITH_VALIDATION.has(field.type);
	// A tab this field doesn't have (after picking another field) falls back to General.
	const activeTab =
		(tab === "source" && !hasDataSource) ||
		(tab === "validation" && !hasValidation)
			? "general"
			: tab;
	const isFocused = state.settings.presentationStyle === "focused";

	return (
		<div className="flex h-full flex-col overflow-y-auto overflow-x-hidden">
			{/* `min-w-0`: a fieldset defaults to `min-inline-size: min-content`, so
			 * without it the one-line field title below widens the whole panel
			 * past its resizable width instead of truncating. */}
			<fieldset className="flex min-w-0 flex-1 flex-col" disabled={readOnly}>
				{isLayoutBlock ? (
					<Tabs className="flex-1" defaultValue="content">
						<div className="border-b px-4">
							<div className={TAB_ROW_SCROLL}>
								<TabsList className="gap-4 p-0" variant="line">
									<TabsTrigger className="px-0.5 py-3" value="content">
										{t("Content")}
									</TabsTrigger>
									<TabsTrigger className="px-0.5 py-3" value="logic">
										{t("Logic")}
									</TabsTrigger>
								</TabsList>
							</div>
						</div>
						<p className="truncate px-4 pt-4 font-semibold text-base">
							{field.name}
						</p>
						<TabsContent
							className="flex flex-col gap-4 p-4 pb-24"
							value="content"
						>
							<ContentPanel field={field} />
						</TabsContent>
						<TabsContent
							className="flex flex-col gap-4 p-4 pb-24"
							value="logic"
						>
							<LogicSection field={field} />
						</TabsContent>
					</Tabs>
				) : (
					<Tabs className="flex-1" onValueChange={setTab} value={activeTab}>
						<div className="border-b px-4">
							<div className={TAB_ROW_SCROLL}>
								<TabsList className="gap-4 p-0" variant="line">
									<TabsTrigger className="px-0.5 py-3" value="general">
										{t("General")}
									</TabsTrigger>
									<TabsTrigger className="px-0.5 py-3" value="options">
										{t("Options")}
									</TabsTrigger>
									<TabsTrigger className="px-0.5 py-3" value="logic">
										{t("Logic")}
									</TabsTrigger>
									{hasDataSource ? (
										<TabsTrigger className="px-0.5 py-3" value="source">
											{t("Data source")}
										</TabsTrigger>
									) : null}
									{hasValidation ? (
										<TabsTrigger className="px-0.5 py-3" value="validation">
											{t("Validation")}
										</TabsTrigger>
									) : null}
								</TabsList>
							</div>
						</div>
						<p className="truncate px-4 pt-4 font-semibold text-base">
							{field.name}
						</p>
						<TabsContent
							className="flex flex-col gap-4 p-4 pb-24"
							value="general"
						>
							<FieldTypePicker field={field} />
							<CommonFieldSettings
								field={field}
								showPlaceholder={
									TEXT_SHAPED.has(field.type) ||
									field.type === "email" ||
									field.type === "phone_number" ||
									field.type === "number" ||
									SELECT_SHAPED.has(field.type)
								}
							/>
							{isFocused ? <FocusedImagePanel field={field} /> : null}
						</TabsContent>
						<TabsContent
							className="flex flex-col gap-4 p-4 pb-24"
							value="options"
						>
							<TypeSpecificPanel
								field={field}
								onOpenDataSource={() => setTab("source")}
							/>
						</TabsContent>
						<TabsContent
							className="flex flex-col gap-4 p-4 pb-24"
							value="logic"
						>
							<LogicSection field={field} />
						</TabsContent>
						{hasDataSource ? (
							<TabsContent
								className="flex flex-col gap-4 p-4 pb-24"
								value="source"
							>
								<DataSourceSection field={field} key={field.id} />
							</TabsContent>
						) : null}
						{hasValidation ? (
							<TabsContent
								className="flex flex-col gap-4 p-4 pb-24"
								value="validation"
							>
								<ValidationSection
									field={field}
									onOpenLogic={() => setTab("logic")}
								/>
							</TabsContent>
						) : null}
					</Tabs>
				)}
			</fieldset>
		</div>
	);
}
