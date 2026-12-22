import {
	type EmailSettings,
	type EmailSocialLink,
	normalizeSocialUrl,
} from "@StryveForms/emails/settings";
import {
	detectSocialNetwork,
	SOCIAL_NETWORK_IDS,
	SOCIAL_NETWORK_LIST,
	type SocialNetworkId,
	socialIconPath,
} from "@StryveForms/emails/social";
import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import { Input } from "@StryveForms/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@StryveForms/ui/components/select";
import {
	ArrowDownIcon,
	ArrowUpIcon,
	ImageUpIcon,
	Loader2Icon,
	XIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { apiBase } from "@/lib/api-url";
import { uploadAsset } from "@/lib/upload-asset";

/** Icons are drawn at this size, which stays sharp up to the 64px maximum on retina screens. */
const ICON_PX = 128;
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const ICON_ACCEPT = "image/png,image/jpeg,image/webp,image/svg+xml";

function networkLabel(id: SocialNetworkId): string {
	return SOCIAL_NETWORK_LIST.find((n) => n.id === id)?.label ?? id;
}

function iconPreviewUrl(link: EmailSocialLink, settings: EmailSettings) {
	if (link.iconUrl) {
		return HAS_SCHEME.test(link.iconUrl)
			? link.iconUrl
			: `${apiBase()}${link.iconUrl}`;
	}
	return `${apiBase()}${socialIconPath(
		link.network,
		settings.socialIconStyle,
		settings.socialIconSize,
		settings.socialIconColor
	)}`;
}

function loadImage(file: File): Promise<HTMLImageElement> {
	const url = URL.createObjectURL(file);
	return new Promise((resolve, reject) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = () =>
			reject(new Error(t("That file couldn't be read as an image.")));
		image.src = url;
	}).finally(() => URL.revokeObjectURL(url)) as Promise<HTMLImageElement>;
}

/**
 * Turns any uploaded icon (SVG included) into a square PNG. Gmail and
 * Outlook don't show SVG images, so emails only ever get the PNG.
 */
async function toSquarePng(file: File): Promise<File> {
	const image = await loadImage(file);
	const canvas = document.createElement("canvas");
	canvas.width = ICON_PX;
	canvas.height = ICON_PX;
	const context = canvas.getContext("2d");
	if (!context) {
		throw new Error(t("Your browser couldn't process the image."));
	}
	const width = image.naturalWidth || ICON_PX;
	const height = image.naturalHeight || ICON_PX;
	const scale = Math.min(ICON_PX / width, ICON_PX / height);
	const drawWidth = width * scale;
	const drawHeight = height * scale;
	context.drawImage(
		image,
		(ICON_PX - drawWidth) / 2,
		(ICON_PX - drawHeight) / 2,
		drawWidth,
		drawHeight
	);
	const blob = await new Promise<Blob | null>((resolve) =>
		canvas.toBlob(resolve, "image/png")
	);
	if (!blob) {
		throw new Error(t("Your browser couldn't process the image."));
	}
	return new File([blob], "social-icon.png", { type: "image/png" });
}

function urlStatus(url: string): "empty" | "invalid" | "ok" {
	const trimmed = url.trim();
	if (!trimmed) {
		return "empty";
	}
	try {
		return new URL(normalizeSocialUrl(trimmed)).protocol ? "ok" : "invalid";
	} catch {
		return "invalid";
	}
}

function IconUpload({
	link,
	onChange,
}: {
	link: EmailSocialLink;
	onChange: (patch: Partial<EmailSocialLink>) => void;
}) {
	const input = useRef<HTMLInputElement>(null);
	const [uploading, setUploading] = useState(false);

	const upload = async (file: File) => {
		setUploading(true);
		try {
			const url = await uploadAsset(await toSquarePng(file));
			onChange({ iconUrl: url });
		} catch (error) {
			toast.error(error instanceof Error ? error.message : t("Upload failed"));
		} finally {
			setUploading(false);
		}
	};

	return (
		<div className="flex flex-wrap items-center gap-2 pl-9">
			<input
				accept={ICON_ACCEPT}
				className="hidden"
				onChange={(event) => {
					const file = event.target.files?.[0];
					event.target.value = "";
					if (file) {
						upload(file);
					}
				}}
				ref={input}
				type="file"
			/>
			<Button
				disabled={uploading}
				onClick={() => input.current?.click()}
				size="sm"
				type="button"
				variant="outline"
			>
				{uploading ? <Loader2Icon className="animate-spin" /> : <ImageUpIcon />}
				{link.iconUrl ? t("Replace icon") : t("Upload icon")}
			</Button>
			{link.iconUrl ? (
				<Button
					onClick={() => onChange({ iconUrl: undefined })}
					size="sm"
					type="button"
					variant="ghost"
				>
					{t("Use the default icon")}
				</Button>
			) : null}
			<p className="w-full text-subtle-foreground text-xs">
				{t(
					"PNG, JPG or SVG. It's turned into a square PNG, because most email apps don't show SVG."
				)}
			</p>
		</div>
	);
}

/**
 * One social link in the email footer editor: network, label, move up/down
 * and remove on the first line, the URL on its own line below. "Other"
 * links can have their own uploaded icon.
 */
export function SocialLinkRow({
	count,
	index,
	link,
	onChange,
	onMove,
	onRemove,
	settings,
}: {
	count: number;
	index: number;
	link: EmailSocialLink;
	onChange: (patch: Partial<EmailSocialLink>) => void;
	onMove: (offset: -1 | 1) => void;
	onRemove: () => void;
	settings: EmailSettings;
}) {
	const [networkIsManual, setNetworkIsManual] = useState(false);
	const trimmedUrl = link.url.trim();
	const status = urlStatus(link.url);
	const position = index + 1;

	return (
		<div className="space-y-2 rounded-lg border border-border p-3">
			<div className="flex items-center gap-2">
				<img
					alt=""
					className="size-7 shrink-0 rounded-full object-cover"
					height={28}
					src={iconPreviewUrl(link, settings)}
					width={28}
				/>
				<Select
					items={SOCIAL_NETWORK_LIST.map((n) => ({
						label: n.label,
						value: n.id,
					}))}
					onValueChange={(v) => {
						if (!v) {
							return;
						}
						setNetworkIsManual(true);
						// An uploaded icon belongs to "Other" links only.
						onChange({
							network: v as SocialNetworkId,
							...(v === "custom" ? {} : { iconUrl: undefined }),
						});
					}}
					value={link.network}
				>
					<SelectTrigger
						aria-label={t("Type of link {position}", { position })}
						className="w-32 shrink-0"
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{SOCIAL_NETWORK_IDS.map((id) => (
							<SelectItem key={id} value={id}>
								{networkLabel(id)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<Input
					aria-label={t("Label of link {position}", { position })}
					className="min-w-0 flex-1"
					onChange={(e) => onChange({ label: e.target.value })}
					placeholder={networkLabel(link.network)}
					value={link.label}
				/>
				<div className="flex shrink-0">
					<Button
						aria-label={t("Move link {position} up", { position })}
						disabled={index === 0}
						onClick={() => onMove(-1)}
						size="icon-sm"
						type="button"
						variant="ghost"
					>
						<ArrowUpIcon />
					</Button>
					<Button
						aria-label={t("Move link {position} down", { position })}
						disabled={index === count - 1}
						onClick={() => onMove(1)}
						size="icon-sm"
						type="button"
						variant="ghost"
					>
						<ArrowDownIcon />
					</Button>
					<Button
						aria-label={t("Remove link {position}", { position })}
						onClick={onRemove}
						size="icon-sm"
						type="button"
						variant="ghost"
					>
						<XIcon />
					</Button>
				</div>
			</div>
			<div className="pl-9">
				<Input
					aria-invalid={status === "invalid"}
					aria-label={t("URL of link {position}", { position })}
					onBlur={() => {
						if (!networkIsManual && link.network !== "custom" && trimmedUrl) {
							onChange({ network: detectSocialNetwork(trimmedUrl) });
						}
					}}
					onChange={(e) => onChange({ url: e.target.value })}
					placeholder={t("https://… , a handle or an email address")}
					value={link.url}
				/>
			</div>
			{link.network === "custom" ? (
				<IconUpload link={link} onChange={onChange} />
			) : null}
			{status === "invalid" ? (
				<p className="pl-9 text-destructive text-xs">
					{t(
						"Enter a valid URL (we'll add https:// for you if you leave it off)."
					)}
				</p>
			) : null}
			{status === "empty" ? (
				<p className="pl-9 text-subtle-foreground text-xs italic">
					{t("Empty — this row is removed automatically when you save.")}
				</p>
			) : null}
		</div>
	);
}
