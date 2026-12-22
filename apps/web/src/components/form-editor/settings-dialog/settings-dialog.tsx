import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogTitle,
} from "@StryveForms/ui/components/dialog";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@StryveForms/ui/components/tabs";
import {
	CodeIcon,
	GlobeIcon,
	InboxIcon,
	LanguagesIcon,
	LineChartIcon,
	LockIcon,
	SettingsIcon,
	SlidersHorizontalIcon,
	XIcon,
} from "lucide-react";
import type { ComponentType } from "react";

import { useEditor } from "../state/editor-context";
import { AccessSection } from "./access-section";
import { AnalyticsSection } from "./analytics-section";
import { CustomCodeSection } from "./custom-code-section";
import { GeneralSection } from "./general-section";
import { LanguagesSection } from "./languages-section";
import { SeoSection } from "./seo-section";
import { SubmissionsSection } from "./submissions-section";
import { TranslatorProvider } from "./translator-context";
import { VariablesSection } from "./variables-section";

const SECTIONS: {
	component: ComponentType;
	icon: ComponentType<{ className?: string }>;
	label: string;
	value: string;
}[] = [
	{
		component: GeneralSection,
		icon: SettingsIcon,
		label: t("General"),
		value: "general",
	},
	{
		component: LanguagesSection,
		icon: LanguagesIcon,
		label: t("Languages"),
		value: "languages",
	},
	{
		component: SubmissionsSection,
		icon: InboxIcon,
		label: t("Submissions"),
		value: "submissions",
	},
	{
		component: AccessSection,
		icon: LockIcon,
		label: t("Access & security"),
		value: "access",
	},
	{
		component: SeoSection,
		icon: GlobeIcon,
		label: "SEO",
		value: "seo",
	},
	{
		component: AnalyticsSection,
		icon: LineChartIcon,
		label: t("Analytics"),
		value: "analytics",
	},
	{
		component: CustomCodeSection,
		icon: CodeIcon,
		label: t("Custom code"),
		value: "code",
	},
	{
		component: VariablesSection,
		icon: SlidersHorizontalIcon,
		label: t("Variables"),
		value: "variables",
	},
];

export function SettingsDialog({
	initialSection = "general",
	onOpenChange,
	open,
}: {
	/** The section to show first. */
	initialSection?: string;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const { dirty, readOnly } = useEditor();
	let saveState = t("All changes saved");
	if (readOnly) {
		saveState = "Read-only";
	} else if (dirty) {
		saveState = t("Unsaved changes");
	}

	return (
		<TranslatorProvider>
			<Dialog onOpenChange={onOpenChange} open={open}>
				<DialogContent
					className="top-[3vh] left-1/2 h-[94vh] max-h-[94vh] w-[96vw] max-w-6xl -translate-x-1/2 translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-6xl"
					showCloseButton={false}
				>
					<Tabs
						className="flex h-full min-h-0 flex-col gap-0"
						defaultValue={initialSection}
						orientation="vertical"
					>
						{/* Sticky header: title, live save state, close. */}
						<div className="flex h-14 shrink-0 items-center gap-3 border-b px-4">
							<DialogTitle className="text-base">
								{t("Form settings")}
							</DialogTitle>
							<span
								aria-live="polite"
								className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground text-xs"
							>
								{saveState}
							</span>
							<div className="flex-1" />
							<DialogClose render={<Button size="icon-sm" variant="ghost" />}>
								<XIcon />
								<span className="sr-only">{t("Close settings")}</span>
							</DialogClose>
						</div>
						<div className="flex min-h-0 flex-1">
							{/* Icon + label nav, arrow-key navigable (Base UI tablist). */}
							<TabsList className="h-full w-52 shrink-0 flex-col items-stretch justify-start gap-0.5 overflow-y-auto rounded-none border-r bg-muted/20 p-2">
								{SECTIONS.map((section) => {
									const Icon = section.icon;
									return (
										<TabsTrigger
											className="h-auto justify-start gap-2 whitespace-normal px-2.5 py-2 text-left font-medium"
											key={section.value}
											value={section.value}
										>
											<Icon className="size-4 shrink-0" />
											{section.label}
										</TabsTrigger>
									);
								})}
							</TabsList>
							{/* Scrolls independently of the nav; capped to a readable width. */}
							<div className="min-h-0 flex-1 overflow-y-auto">
								<div className="mx-auto max-w-2xl px-8 py-7">
									{SECTIONS.map((section) => {
										const SectionComponent = section.component;
										return (
											<TabsContent key={section.value} value={section.value}>
												<SectionComponent />
											</TabsContent>
										);
									})}
								</div>
							</div>
						</div>
					</Tabs>
				</DialogContent>
			</Dialog>
		</TranslatorProvider>
	);
}
