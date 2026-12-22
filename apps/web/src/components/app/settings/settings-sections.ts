import { t } from "@StryveForms/i18n/t";
import type { LucideIcon } from "lucide-react";
import {
	ArchiveIcon,
	CodeIcon,
	Grid2X2Icon,
	InfoIcon,
	MailIcon,
	MailOpenIcon,
	MailPlusIcon,
	PaletteIcon,
	ShieldIcon,
	SlidersHorizontalIcon,
	SparklesIcon,
	UploadIcon,
	UserIcon,
	UsersIcon,
} from "lucide-react";

/**
 * The sections of the settings page (`/dashboard/settings?tab=<value>`).
 * Both the settings page and the sidebar's "Settings" group read this list,
 * so add or rename sections here only.
 */
export const SETTINGS_TABS = [
	"workspace",
	"brand",
	"members",
	"roles",
	"email",
	"email-design",
	"email-templates",
	"import",
	"backup",
	"ai",
	"microsoft",
	"account",
	"developers",
	"about",
] as const;

export type SettingsSectionValue = (typeof SETTINGS_TABS)[number];

export type SettingsSectionGroup = "Workspace" | "Personal" | "About";

export interface SettingsSection {
	description: string;
	group: SettingsSectionGroup;
	icon: LucideIcon;
	label: string;
	value: SettingsSectionValue;
}

export const SETTINGS_GROUP_ORDER: SettingsSectionGroup[] = [
	"Workspace",
	"Personal",
	"About",
];

export const SETTINGS_SECTIONS: SettingsSection[] = [
	{
		description: t(
			"Name and icon shown across the app, and workspace deletion."
		),
		group: "Workspace",
		icon: SlidersHorizontalIcon,
		label: t("General"),
		value: "workspace",
	},
	{
		description: t(
			"The default colours, font and layout every new form in this workspace follows."
		),
		group: "Workspace",
		icon: PaletteIcon,
		label: t("Brand"),
		value: "brand",
	},
	{
		description: t("Who can access this workspace, and their role."),
		group: "Workspace",
		icon: UsersIcon,
		label: t("Members"),
		value: "members",
	},
	{
		description: t(
			"Fine-tune what Members and Read only users are allowed to do."
		),
		group: "Workspace",
		icon: ShieldIcon,
		label: t("Roles & permissions"),
		value: "roles",
	},
	{
		description: t(
			"Sender addresses, reply-to, and an optional custom SMTP server for notification emails."
		),
		group: "Workspace",
		icon: MailIcon,
		label: t("Email sending"),
		value: "email",
	},
	{
		description: t(
			"Colours, logo and footer of the emails sent for this workspace, or follow the instance's design."
		),
		group: "Workspace",
		icon: MailOpenIcon,
		label: t("Email design"),
		value: "email-design",
	},
	{
		description: t(
			"Change the wording of each email this workspace sends, with a live preview."
		),
		group: "Workspace",
		icon: MailPlusIcon,
		label: t("Email templates"),
		value: "email-templates",
	},
	{
		description: t(
			"Bring forms and submissions over from OpnForm or JotForm, or load a StryveForms export as a new workspace."
		),
		group: "Workspace",
		icon: UploadIcon,
		label: t("Import"),
		value: "import",
	},
	{
		description: t(
			"Download a copy of this workspace, or load one you exported before. Only shown to people with the Export workspace permission."
		),
		group: "Workspace",
		icon: ArchiveIcon,
		label: t("Backup & export"),
		value: "backup",
	},
	{
		description: t(
			"Connect an AI provider to use the assistant in this workspace."
		),
		group: "Workspace",
		icon: SparklesIcon,
		label: t("AI assistant"),
		value: "ai",
	},
	{
		description: t(
			"Connect Microsoft 365 through your own Entra app, to send submissions to SharePoint lists."
		),
		group: "Workspace",
		icon: Grid2X2Icon,
		label: "Microsoft 365",
		value: "microsoft",
	},
	{
		description: t("Your name, password, and active sessions."),
		group: "Personal",
		icon: UserIcon,
		label: t("Account"),
		value: "account",
	},
	{
		description: t(
			"Personal API tokens for the CLI and other scripts, and how to connect an AI agent over MCP."
		),
		group: "Personal",
		icon: CodeIcon,
		label: t("Developers"),
		value: "developers",
	},
	{
		description: t("Version, license and source code."),
		group: "About",
		icon: InfoIcon,
		label: t("About"),
		value: "about",
	},
];
