import { t } from "@StryveForms/i18n/t";
/** Sidebar folder colour swatches. Hex values, not theme tokens — folders are user-picked, not brand-driven. */
export const FOLDER_COLORS = [
	{ name: t("Slate"), value: "#64748b" },
	{ name: t("Red"), value: "#ef4444" },
	{ name: t("Orange"), value: "#f97316" },
	{ name: t("Amber"), value: "#f59e0b" },
	{ name: t("Yellow"), value: "#eab308" },
	{ name: t("Lime"), value: "#84cc16" },
	{ name: t("Green"), value: "#22c55e" },
	{ name: t("Teal"), value: "#14b8a6" },
	{ name: t("Cyan"), value: "#06b6d4" },
	{ name: t("Blue"), value: "#3b82f6" },
	{ name: t("Indigo"), value: "#6366f1" },
	{ name: t("Violet"), value: "#8b5cf6" },
	{ name: t("Purple"), value: "#a855f7" },
	{ name: t("Pink"), value: "#ec4899" },
	{ name: t("Rose"), value: "#f43f5e" },
] as const;

/** Small emoji set for folder icons — matches the workspace icon picker's style. */
export const FOLDER_EMOJIS = [
	"📁",
	"📂",
	"⭐",
	"🚀",
	"💼",
	"🎯",
	"📊",
	"🧩",
	"🔥",
	"💡",
	"📌",
	"🗂️",
	"📝",
	"🎨",
	"🛠️",
	"📣",
] as const;

const [firstColor] = FOLDER_COLORS;
const [firstEmoji] = FOLDER_EMOJIS;
export const DEFAULT_FOLDER_COLOR = firstColor.value;
/** New folders get a Lucide folder icon (tinted with the folder colour). */
export const DEFAULT_FOLDER_ICON = "lucide:folder";

/** Stored icons that mean "the default folder icon" (older folders saved the 📁 emoji). */
const DEFAULT_FOLDER_ICON_ALIASES = new Set<string>([
	DEFAULT_FOLDER_ICON,
	firstEmoji,
	"📂",
	"🗂️",
]);

/** True when a folder should show the standard Lucide folder icon. */
export function usesDefaultFolderIcon(icon: string | null | undefined) {
	return !icon || DEFAULT_FOLDER_ICON_ALIASES.has(icon);
}

/** Sentinel used in the `?folder=` search param for "items with no folder". */
export const NO_FOLDER = "none";

/** Drag payload mime type used to drop form cards/rows onto a sidebar folder. */
export const FORM_DRAG_MIME = "application/x-stryveforms-form-ids";

/** Drag payload mime type used to reorder/nest a folder by dragging it in the sidebar. */
export const FOLDER_DRAG_MIME = "application/x-stryveforms-folder-id";

/** localStorage key for which folders are expanded in a workspace's sidebar tree. */
export function expandedFoldersStorageKey(
	workspaceId: string,
	kind: "form" | "template"
) {
	return `stryveforms.folders.expanded.${workspaceId}.${kind}`;
}
