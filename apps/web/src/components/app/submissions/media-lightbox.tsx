import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogTitle,
} from "@StryveForms/ui/components/dialog";
import { cn } from "@StryveForms/ui/lib/utils";
import {
	ChevronLeftIcon,
	ChevronRightIcon,
	DownloadIcon,
	RotateCcwIcon,
	RotateCwIcon,
	XIcon,
	ZoomInIcon,
	ZoomOutIcon,
} from "lucide-react";
import {
	type KeyboardEvent,
	type PointerEvent,
	useEffect,
	useRef,
	useState,
	type WheelEvent,
} from "react";

export const IMAGE_EXTENSION = /\.(png|jpe?g|gif|webp|svg|avif|bmp|heic)$/i;
export const VIDEO_EXTENSION = /\.(mp4|webm|mov|m4v|ogv)$/i;

export interface MediaItem {
	kind: "image" | "video";
	name: string;
	url: string;
}

/** The kind of media a file name points to, or null for documents and the like. */
export function mediaKind(name: string): MediaItem["kind"] | null {
	if (IMAGE_EXTENSION.test(name)) {
		return "image";
	}
	if (VIDEO_EXTENSION.test(name)) {
		return "video";
	}
	return null;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 8;
const ZOOM_STEP = 1.25;
const DOUBLE_CLICK_ZOOM = 2.5;
const WHEEL_SENSITIVITY = 0.0015;

interface View {
	rotation: number;
	x: number;
	y: number;
	zoom: number;
}

type ShortcutAction =
	| "next"
	| "previous"
	| "reset"
	| "rotateLeft"
	| "rotateRight"
	| "zoomIn"
	| "zoomOut";

const SHORTCUTS: Record<string, ShortcutAction> = {
	"+": "zoomIn",
	"-": "zoomOut",
	"0": "reset",
	"=": "zoomIn",
	ArrowLeft: "previous",
	ArrowRight: "next",
	r: "rotateRight",
	R: "rotateLeft",
};

const START_VIEW: View = { rotation: 0, x: 0, y: 0, zoom: 1 };

function clampZoom(zoom: number) {
	return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** The same link with ?download=1, which makes the file server save it instead of showing it. */
function downloadUrl(url: string) {
	try {
		const parsed = new URL(url, window.location.href);
		parsed.searchParams.set("download", "1");
		return parsed.toString();
	} catch {
		return url;
	}
}

function ToolbarButton({
	children,
	disabled,
	label,
	onClick,
}: {
	children: React.ReactNode;
	disabled?: boolean;
	label: string;
	onClick: () => void;
}) {
	return (
		<Button
			aria-label={label}
			className="text-white hover:bg-white/15 hover:text-white disabled:opacity-40"
			disabled={disabled}
			onClick={onClick}
			size="icon"
			title={label}
			variant="ghost"
		>
			{children}
		</Button>
	);
}

/** An image you can zoom (wheel, buttons, double-click), drag around while zoomed, and rotate. */
function ZoomableImage({
	item,
	onViewChange,
	view,
}: {
	item: MediaItem;
	onViewChange: (update: (view: View) => View) => void;
	view: View;
}) {
	const drag = useRef<{ x: number; y: number } | null>(null);

	const onWheel = (event: WheelEvent) => {
		const factor = Math.exp(-event.deltaY * WHEEL_SENSITIVITY);
		onViewChange((current) => {
			const zoom = clampZoom(current.zoom * factor);
			return zoom === MIN_ZOOM
				? { ...current, x: 0, y: 0, zoom }
				: { ...current, zoom };
		});
	};

	const onPointerDown = (event: PointerEvent) => {
		if (view.zoom === MIN_ZOOM) {
			return;
		}
		drag.current = { x: event.clientX, y: event.clientY };
		event.currentTarget.setPointerCapture(event.pointerId);
	};

	const onPointerMove = (event: PointerEvent) => {
		const start = drag.current;
		if (!start) {
			return;
		}
		drag.current = { x: event.clientX, y: event.clientY };
		onViewChange((current) => ({
			...current,
			x: current.x + event.clientX - start.x,
			y: current.y + event.clientY - start.y,
		}));
	};

	const endDrag = () => {
		drag.current = null;
	};

	const toggleZoom = () =>
		onViewChange((current) =>
			current.zoom === MIN_ZOOM
				? { ...current, zoom: DOUBLE_CLICK_ZOOM }
				: { ...current, x: 0, y: 0, zoom: MIN_ZOOM }
		);

	return (
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: pointer panning and wheel zoom; the toolbar and keyboard shortcuts cover the same actions
		// biome-ignore lint/a11y/noStaticElementInteractions: same as above
		<div
			className={cn(
				"flex size-full touch-none select-none items-center justify-center overflow-hidden",
				view.zoom > MIN_ZOOM
					? "cursor-grab active:cursor-grabbing"
					: "cursor-zoom-in"
			)}
			onDoubleClick={toggleZoom}
			onPointerCancel={endDrag}
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={endDrag}
			onWheel={onWheel}
		>
			{/* biome-ignore lint/correctness/useImageSize: the image fills the viewer, its size isn't known until it loads */}
			<img
				alt={item.name}
				className="max-h-full max-w-full object-contain transition-transform duration-150 ease-out"
				draggable={false}
				src={item.url}
				style={{
					transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom}) rotate(${view.rotation}deg)`,
				}}
			/>
		</div>
	);
}

/**
 * Full-screen viewer for the photos and videos of an answer: zoom, rotate,
 * download, and the arrow keys or buttons to move between files.
 */
export function MediaLightbox({
	index,
	items,
	onIndexChange,
	onOpenChange,
	open,
}: {
	index: number;
	items: MediaItem[];
	onIndexChange: (index: number) => void;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const [view, setView] = useState<View>(START_VIEW);
	const item = items[index];
	const isImage = item?.kind === "image";
	const hasMany = items.length > 1;

	// Each file opens at its natural size and orientation.
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset whenever the file shown changes
	useEffect(() => {
		setView(START_VIEW);
	}, [index, open]);

	if (!item) {
		return null;
	}

	const go = (step: number) =>
		onIndexChange((index + step + items.length) % items.length);
	const zoomBy = (factor: number) =>
		setView((current) => {
			const zoom = clampZoom(current.zoom * factor);
			return zoom === MIN_ZOOM
				? { ...current, x: 0, y: 0, zoom }
				: { ...current, zoom };
		});
	const rotate = (degrees: number) =>
		setView((current) => ({
			...current,
			rotation: current.rotation + degrees,
		}));
	const download = () => {
		window.location.assign(downloadUrl(item.url));
	};

	const actions: Record<ShortcutAction, () => void> = {
		next: () => hasMany && go(1),
		previous: () => hasMany && go(-1),
		reset: () => setView(START_VIEW),
		rotateLeft: () => rotate(-90),
		rotateRight: () => rotate(90),
		zoomIn: () => zoomBy(ZOOM_STEP),
		zoomOut: () => zoomBy(1 / ZOOM_STEP),
	};

	const onKeyDown = (event: KeyboardEvent) => {
		const action = SHORTCUTS[event.key];
		if (!action || (!isImage && action !== "next" && action !== "previous")) {
			return;
		}
		event.preventDefault();
		actions[action]();
	};

	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent
				className="top-0 left-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none bg-black/95 p-0 text-white ring-0 sm:max-w-none"
				onKeyDown={onKeyDown}
				showCloseButton={false}
			>
				<div className="flex items-center gap-2 px-3 py-2">
					<DialogTitle className="min-w-0 flex-1 truncate font-normal text-sm text-white/90">
						{item.name}
						{hasMany ? (
							<span className="ml-2 text-white/50">
								{index + 1} / {items.length}
							</span>
						) : null}
					</DialogTitle>
					{isImage ? (
						<>
							<ToolbarButton
								disabled={view.zoom <= MIN_ZOOM}
								label={t("Zoom out (−)")}
								onClick={() => zoomBy(1 / ZOOM_STEP)}
							>
								<ZoomOutIcon />
							</ToolbarButton>
							<button
								className="min-w-12 rounded-md px-1 text-center text-white/70 text-xs tabular-nums hover:text-white"
								onClick={() => setView(START_VIEW)}
								title={t("Reset (0)")}
								type="button"
							>
								{Math.round(view.zoom * 100)}%
							</button>
							<ToolbarButton
								disabled={view.zoom >= MAX_ZOOM}
								label={t("Zoom in (+)")}
								onClick={() => zoomBy(ZOOM_STEP)}
							>
								<ZoomInIcon />
							</ToolbarButton>
							<ToolbarButton
								label={t("Rotate left (Shift+R)")}
								onClick={() => rotate(-90)}
							>
								<RotateCcwIcon />
							</ToolbarButton>
							<ToolbarButton
								label={t("Rotate right (R)")}
								onClick={() => rotate(90)}
							>
								<RotateCwIcon />
							</ToolbarButton>
						</>
					) : null}
					<ToolbarButton label={t("Download")} onClick={download}>
						<DownloadIcon />
					</ToolbarButton>
					<ToolbarButton
						label={t("Close (Esc)")}
						onClick={() => onOpenChange(false)}
					>
						<XIcon />
					</ToolbarButton>
				</div>

				<div className="relative min-h-0 flex-1">
					{isImage ? (
						<ZoomableImage item={item} onViewChange={setView} view={view} />
					) : (
						<div className="flex size-full items-center justify-center p-4">
							{/* biome-ignore lint/a11y/useMediaCaption: uploaded by a respondent, there are no captions to show */}
							<video
								className="max-h-full max-w-full"
								controls
								key={item.url}
								src={item.url}
							/>
						</div>
					)}
					{hasMany ? (
						<>
							<Button
								aria-label={t("Previous file")}
								className="absolute top-1/2 left-3 -translate-y-1/2 rounded-full bg-black/50 text-white hover:bg-black/70 hover:text-white"
								onClick={() => go(-1)}
								size="icon"
								variant="ghost"
							>
								<ChevronLeftIcon />
							</Button>
							<Button
								aria-label={t("Next file")}
								className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full bg-black/50 text-white hover:bg-black/70 hover:text-white"
								onClick={() => go(1)}
								size="icon"
								variant="ghost"
							>
								<ChevronRightIcon />
							</Button>
						</>
					) : null}
				</div>
			</DialogContent>
		</Dialog>
	);
}
