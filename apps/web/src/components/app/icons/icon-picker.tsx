import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import { Input } from "@StryveForms/ui/components/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@StryveForms/ui/components/popover";
import { ScrollArea } from "@StryveForms/ui/components/scroll-area";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@StryveForms/ui/components/tabs";
import { cn } from "@StryveForms/ui/lib/utils";
import {
	CircleAlertIcon,
	ImageUpIcon,
	Loader2Icon,
	SearchIcon,
	SmileIcon,
} from "lucide-react";
import { iconNames } from "lucide-react/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { uploadAsset } from "@/components/form-editor/utils/upload-asset";
import { type EmojiDataset, loadEmojiData } from "./emoji-data";
import EntityIcon from "./entity-icon";
import {
	isImageIconValue,
	isLucideIconValue,
	parseIconValue,
	toImageIconValue,
	toLucideIconValue,
} from "./icon-value";

const MAX_ICON_RESULTS = 160;

/** Accepted image types for an uploaded icon. */
const UPLOAD_ACCEPT = "image/svg+xml,image/png,image/jpeg";
const UPLOAD_TYPES = new Set(["image/svg+xml", "image/png", "image/jpeg"]);
/** Icons are tiny — keep uploads small regardless of the server's general asset limit. */
const MAX_UPLOAD_BYTES = 1024 * 1024;

/** A broad starter set shown before the user searches — common, generic icons. */
const DEFAULT_ICON_NAMES = [
	"folder",
	"briefcase",
	"rocket",
	"star",
	"heart",
	"zap",
	"target",
	"sparkles",
	"settings",
	"users",
	"home",
	"calendar",
	"inbox",
	"flag",
	"bookmark",
	"globe",
	"shield",
	"bell",
	"camera",
	"music",
	"gift",
	"trophy",
	"lightbulb",
	"book",
	"map",
	"pin",
	"clock",
	"mail",
	"phone",
	"chart-bar",
	"chart-pie",
	"layers",
	"box",
	"package",
	"tag",
	"palette",
	"wand",
	"puzzle",
	"gem",
	"crown",
	"compass",
	"anchor",
	"feather",
	"leaf",
	"sun",
	"moon",
	"cloud",
	"umbrella",
	"shapes",
	"smile",
] as const;

export interface IconPickerProps {
	/** Shows an "Upload" tab for a custom SVG/PNG/JPG image icon. Requires `workspaceId`. */
	allowUpload?: boolean;
	/** Tints a chosen Lucide icon; the colour picked alongside it (workspace/folder colour). */
	color?: string | null;
	disabled?: boolean;
	/** Used in the trigger's accessible label, e.g. "workspace icon". */
	label?: string;
	onChange: (value: string | null) => void;
	triggerClassName?: string;
	/** Current stored icon value: a plain emoji, "lucide:<name>", "image:<url>", or null for none. */
	value: string | null;
	/** Attributes an uploaded icon's asset to this workspace. Required when `allowUpload` is set. */
	workspaceId?: string;
}

/** Plain-language reason an upload was rejected before it was sent. */
function uploadRejection(file: File): string | null {
	if (!UPLOAD_TYPES.has(file.type)) {
		return t("Please choose an SVG, PNG, or JPG image.");
	}
	if (file.size > MAX_UPLOAD_BYTES) {
		return t("Image must be 1 MB or smaller.");
	}
	return null;
}

/**
 * Icon picker with the full emoji set (searchable, grouped by category),
 * every Lucide icon (searchable, tinted with `color`), and — when
 * `allowUpload` is set — an "Upload" tab for a custom SVG/PNG/JPG image.
 * Stores the choice as a plain emoji, "lucide:<name>", or "image:<url>" via
 * onChange.
 */
export default function IconPicker({
	allowUpload,
	color,
	disabled,
	label = "icon",
	onChange,
	triggerClassName,
	value,
	workspaceId,
}: IconPickerProps) {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [emojiData, setEmojiData] = useState<EmojiDataset | null>(null);
	const [loadingEmoji, setLoadingEmoji] = useState(false);
	const [uploading, setUploading] = useState(false);
	const [uploadError, setUploadError] = useState<string | null>(null);
	const [tab, setTab] = useState<string>("emoji");
	const fileInputRef = useRef<HTMLInputElement>(null);

	// Load the emoji dataset once, the first time the picker opens.
	useEffect(() => {
		if (!(open && !emojiData) || loadingEmoji) {
			return;
		}
		setLoadingEmoji(true);
		loadEmojiData().then((data) => {
			setEmojiData(data);
			setLoadingEmoji(false);
		});
	}, [open, emojiData, loadingEmoji]);

	const normalizedQuery = query.trim().toLowerCase();

	const emojiGroups = useMemo(() => {
		if (!emojiData) {
			return [];
		}
		const filtered = normalizedQuery
			? emojiData.emoji.filter(
					(entry) =>
						entry.l.includes(normalizedQuery) ||
						entry.k.some((keyword) => keyword.includes(normalizedQuery))
				)
			: emojiData.emoji;
		const byGroup = new Map<number, typeof filtered>();
		for (const entry of filtered) {
			const list = byGroup.get(entry.g) ?? [];
			list.push(entry);
			byGroup.set(entry.g, list);
		}
		return [...byGroup.entries()]
			.sort(([a], [b]) => a - b)
			.map(([group, entries]) => ({
				entries,
				name: emojiData.groups[String(group)] ?? t("Other"),
			}));
	}, [emojiData, normalizedQuery]);

	const iconResults = useMemo(() => {
		const pool = normalizedQuery
			? iconNames.filter((name) => name.includes(normalizedQuery))
			: DEFAULT_ICON_NAMES;
		return pool.slice(0, MAX_ICON_RESULTS);
	}, [normalizedQuery]);

	function pick(next: string | null) {
		onChange(next);
		setOpen(false);
		setQuery("");
		setUploadError(null);
	}

	async function handleFileSelected(file: File) {
		if (!workspaceId) {
			setUploadError(
				t("Can't upload an icon here — no workspace to attach it to.")
			);
			return;
		}
		const rejection = uploadRejection(file);
		if (rejection) {
			setUploadError(rejection);
			return;
		}
		setUploadError(null);
		setUploading(true);
		try {
			const url = await uploadAsset(file, workspaceId);
			pick(toImageIconValue(url));
		} catch (error) {
			setUploadError(
				error instanceof Error ? error.message : t("Upload failed")
			);
		} finally {
			setUploading(false);
		}
	}

	const initialTab = (() => {
		if (isLucideIconValue(value)) {
			return "icons";
		}
		if (allowUpload && isImageIconValue(value)) {
			return "upload";
		}
		return "emoji";
	})();
	const currentIcon = parseIconValue(value);

	function handleOpenChange(next: boolean) {
		setOpen(next);
		if (next) {
			setTab(initialTab);
			setUploadError(null);
		}
	}

	return (
		<Popover onOpenChange={handleOpenChange} open={open}>
			<PopoverTrigger
				render={
					<button
						aria-label={t("Choose {label}", { label })}
						className={cn(
							"flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40 text-base transition-colors hover:bg-muted disabled:opacity-50",
							triggerClassName
						)}
						disabled={disabled}
						type="button"
					/>
				}
			>
				<EntityIcon
					color={color}
					fallback={<SmileIcon className="size-5 text-muted-foreground" />}
					icon={value}
					size={20}
				/>
			</PopoverTrigger>
			<PopoverContent align="start" className="w-80 gap-0 p-0">
				<Tabs
					className="gap-0"
					defaultValue={initialTab}
					key={open ? 1 : 0}
					onValueChange={(next) => setTab(String(next))}
				>
					<div className="flex items-center justify-between gap-2 border-b p-2">
						<TabsList>
							<TabsTrigger value="emoji">{t("Emoji")}</TabsTrigger>
							<TabsTrigger value="icons">{t("Icons")}</TabsTrigger>
							{allowUpload ? (
								<TabsTrigger value="upload">{t("Upload")}</TabsTrigger>
							) : null}
						</TabsList>
						{currentIcon.kind === "none" ? null : (
							<Button
								className="h-7 px-2 text-xs"
								onClick={() => pick(null)}
								size="sm"
								type="button"
								variant="ghost"
							>
								{t("Clear")}
							</Button>
						)}
					</div>

					{tab === "upload" ? null : (
						<div className="p-2">
							<div className="relative">
								<SearchIcon className="absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
								<Input
									className="h-8 pl-7"
									onChange={(event) => setQuery(event.target.value)}
									placeholder={t("Search…")}
									value={query}
								/>
							</div>
						</div>
					)}

					<TabsContent value="emoji">
						<ScrollArea className="h-64 px-2 pb-2">
							{loadingEmoji ? (
								<p className="p-4 text-center text-muted-foreground text-xs">
									{t("Loading emoji…")}
								</p>
							) : null}
							{!loadingEmoji && emojiGroups.length === 0 ? (
								<p className="p-4 text-center text-muted-foreground text-xs">
									{t('No emoji match "{query}".', { query })}
								</p>
							) : null}
							{emojiGroups.map((group) => (
								<div
									className="mb-3"
									key={group.name}
									style={{ contentVisibility: "auto" }}
								>
									<p className="px-1 pb-1 font-medium text-[11px] text-muted-foreground uppercase tracking-wide">
										{group.name}
									</p>
									<div className="grid grid-cols-8 gap-0.5">
										{group.entries.map((entry) => (
											<button
												aria-label={entry.l}
												className="flex size-8 items-center justify-center rounded-lg text-lg hover:bg-muted"
												key={entry.e}
												onClick={() => pick(entry.e)}
												title={entry.l}
												type="button"
											>
												{entry.e}
											</button>
										))}
									</div>
								</div>
							))}
						</ScrollArea>
					</TabsContent>

					<TabsContent value="icons">
						<ScrollArea className="h-64 px-2 pb-2">
							{normalizedQuery ? null : (
								<p className="px-1 pb-2 text-[11px] text-muted-foreground">
									{t("Common icons — search for more.")}
								</p>
							)}
							{iconResults.length === 0 ? (
								<p className="p-4 text-center text-muted-foreground text-xs">
									{t('No icons match "{query}".', { query })}
								</p>
							) : (
								<div className="grid grid-cols-8 gap-0.5">
									{iconResults.map((name) => (
										<button
											aria-label={name}
											className="flex size-8 items-center justify-center rounded-lg hover:bg-muted"
											key={name}
											onClick={() => pick(toLucideIconValue(name))}
											title={name}
											type="button"
										>
											<EntityIcon
												color={color}
												icon={toLucideIconValue(name)}
												size={16}
											/>
										</button>
									))}
								</div>
							)}
							{normalizedQuery && iconResults.length === MAX_ICON_RESULTS ? (
								<p className="px-1 pt-2 text-[11px] text-muted-foreground">
									{t(
										"Showing the first {value} matches — refine your search for more.",
										{ value: MAX_ICON_RESULTS }
									)}
								</p>
							) : null}
						</ScrollArea>
					</TabsContent>

					{allowUpload ? (
						<TabsContent value="upload">
							<div className="flex flex-col items-center gap-3 px-3 py-6">
								<input
									accept={UPLOAD_ACCEPT}
									className="hidden"
									disabled={uploading}
									onChange={(event) => {
										const file = event.target.files?.[0];
										event.target.value = "";
										if (file) {
											handleFileSelected(file);
										}
									}}
									ref={fileInputRef}
									type="file"
								/>
								<button
									className={cn(
										"flex size-16 items-center justify-center rounded-xl border border-input border-dashed bg-muted/40 transition-colors hover:border-primary/50 hover:bg-muted disabled:opacity-50",
										currentIcon.kind === "image" && "border-solid p-1"
									)}
									disabled={uploading}
									onClick={() => fileInputRef.current?.click()}
									type="button"
								>
									{(() => {
										if (uploading) {
											return (
												<Loader2Icon className="size-5 animate-spin text-muted-foreground" />
											);
										}
										if (currentIcon.kind === "image") {
											return <EntityIcon icon={value} size={56} />;
										}
										return (
											<ImageUpIcon className="size-5 text-muted-foreground" />
										);
									})()}
								</button>
								<Button
									disabled={uploading}
									onClick={() => fileInputRef.current?.click()}
									size="sm"
									type="button"
									variant="outline"
								>
									{currentIcon.kind === "image"
										? t("Replace image")
										: t("Choose image")}
								</Button>
								<p className="text-center text-[11px] text-muted-foreground">
									{t("SVG, PNG, or JPG — up to 1 MB.")}
								</p>
								{uploadError ? (
									<p className="flex items-center gap-1.5 text-center text-destructive text-xs">
										<CircleAlertIcon className="size-3.5 shrink-0" />
										{uploadError}
									</p>
								) : null}
							</div>
						</TabsContent>
					) : null}
				</Tabs>
			</PopoverContent>
		</Popover>
	);
}
