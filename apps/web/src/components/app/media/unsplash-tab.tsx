import { t, tr } from "@StryveForms/i18n/t";
import {
	Empty,
	EmptyDescription,
	EmptyMedia,
	EmptyTitle,
} from "@StryveForms/ui/components/empty";
import { Input } from "@StryveForms/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@StryveForms/ui/components/select";
import { Skeleton } from "@StryveForms/ui/components/skeleton";
import { cn } from "@StryveForms/ui/lib/utils";
import { useMutation, useQuery } from "@tanstack/react-query";
import { SearchIcon, SparklesIcon } from "lucide-react";
import { useEffect, useState } from "react";
import type { RouterOutputs } from "@/utils/trpc";
import { useTRPC } from "@/utils/trpc";

import type { PickedImage } from "./types";

type UnsplashPhoto =
	RouterOutputs["media"]["unsplash"]["search"]["photos"][number];
type Orientation = "any" | "landscape" | "portrait" | "squarish";

const SEARCH_DEBOUNCE_MS = 500;
const ORIENTATIONS: { label: string; value: Orientation }[] = [
	{ label: t("Any orientation"), value: "any" },
	{ label: t("Landscape"), value: "landscape" },
	{ label: t("Portrait"), value: "portrait" },
	{ label: t("Square"), value: "squarish" },
];
const UNSPLASH_UTM = "?utm_source=stryveforms&utm_medium=referral";

/** Debounces a value — used so search doesn't fire on every keystroke (and to respect Unsplash's rate limit). */
function useDebouncedValue<T>(value: T, delayMs: number): T {
	const [debounced, setDebounced] = useState(value);
	useEffect(() => {
		const timeout = setTimeout(() => setDebounced(value), delayMs);
		return () => clearTimeout(timeout);
	}, [value, delayMs]);
	return debounced;
}

/** The plain-language "no key yet" state, shown instead of a search box. */
function NotConfigured() {
	return (
		<Empty>
			<EmptyMedia variant="icon">
				<SparklesIcon />
			</EmptyMedia>
			<EmptyTitle>{t("Unsplash isn't turned on yet")}</EmptyTitle>
			<EmptyDescription>
				{tr(
					"Ask an administrator to add a free Unsplash Access Key in <0>Admin → Images & uploads</0>, then turn it on. Get a key at <1>unsplash.com/developers</1>.",
					{
						0: (text) => <span className="font-medium">{text}</span>,
						1: (text) => (
							<a
								href="https://unsplash.com/developers"
								rel="noopener"
								target="_blank"
							>
								{text}
							</a>
						),
					}
				)}
			</EmptyDescription>
		</Empty>
	);
}

function PhotoCredit({ photo }: { photo: UnsplashPhoto }) {
	return (
		<p className="truncate text-muted-foreground text-xs">
			{tr("Photo by <0>{name}</0> on <1>Unsplash</1>", {
				0: (text) => (
					<a
						className="underline underline-offset-2 hover:text-foreground"
						href={`${photo.user.profileLink}${UNSPLASH_UTM}`}
						onClick={(e) => e.stopPropagation()}
						rel="noopener"
						target="_blank"
					>
						{text}
					</a>
				),
				name: photo.user.name,
				1: (text) => (
					<a
						className="underline underline-offset-2 hover:text-foreground"
						href={`https://unsplash.com/${UNSPLASH_UTM}`}
						onClick={(e) => e.stopPropagation()}
						rel="noopener"
						target="_blank"
					>
						{text}
					</a>
				),
			})}
		</p>
	);
}

/** Search Unsplash's free photo library, with an orientation filter. */
export function UnsplashTab({
	onPick,
	workspaceId,
}: {
	onPick: (image: PickedImage) => void;
	workspaceId: string;
}) {
	const trpc = useTRPC();
	const status = useQuery(trpc.media.unsplash.status.queryOptions());
	const [query, setQuery] = useState("");
	const [orientation, setOrientation] = useState<Orientation>("any");
	const debouncedQuery = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);

	const search = useQuery({
		...trpc.media.unsplash.search.queryOptions({
			orientation: orientation === "any" ? undefined : orientation,
			query: debouncedQuery,
			workspaceId,
		}),
		enabled: Boolean(status.data?.enabled && debouncedQuery.trim()),
	});

	const trackDownload = useMutation(
		trpc.media.unsplash.trackDownload.mutationOptions()
	);

	function pick(photo: UnsplashPhoto) {
		// Required by the Unsplash API guideline: ping download_location the
		// moment a photo is actually used, not on hover/preview. Best-effort —
		// the picker doesn't wait on it or surface a failure.
		trackDownload.mutate({
			downloadLocation: photo.downloadLocation,
			workspaceId,
		});
		onPick({
			alt: photo.altDescription ?? photo.description ?? undefined,
			credit: {
				name: photo.user.name,
				source: "unsplash",
				url: `${photo.user.profileLink}${UNSPLASH_UTM}`,
			},
			url: photo.urls.regular,
		});
	}

	if (status.data && !status.data.enabled) {
		return <NotConfigured />;
	}

	return (
		<div className="space-y-3">
			<div className="flex gap-2">
				<div className="relative flex-1">
					<SearchIcon className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
					<Input
						className="pl-8"
						onChange={(e) => setQuery(e.target.value)}
						placeholder={t("Search free photos…")}
						value={query}
					/>
				</div>
				<Select
					items={ORIENTATIONS}
					onValueChange={(value) => setOrientation(value as Orientation)}
					value={orientation}
				>
					<SelectTrigger className="w-40">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{ORIENTATIONS.map((o) => (
							<SelectItem key={o.value} value={o.value}>
								{o.label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>

			<p className="text-muted-foreground text-xs">
				{t(
					"Free photos from Unsplash. The photographer credit is added automatically."
				)}
			</p>

			<UnsplashResults onPick={pick} query={debouncedQuery} search={search} />
		</div>
	);
}

function UnsplashResults({
	onPick,
	query,
	search,
}: {
	onPick: (photo: UnsplashPhoto) => void;
	query: string;
	search: {
		data?: { photos: UnsplashPhoto[] };
		error: { message: string } | null;
		isFetching: boolean;
	};
}) {
	if (!query.trim()) {
		return (
			<Empty>
				<EmptyMedia variant="icon">
					<SearchIcon />
				</EmptyMedia>
				<EmptyTitle>{t("Search for a photo")}</EmptyTitle>
				<EmptyDescription>
					{t('Try "office", "nature", or "abstract background".')}
				</EmptyDescription>
			</Empty>
		);
	}
	if (search.isFetching && !search.data) {
		return (
			<div className="grid grid-cols-3 gap-2">
				{["a", "b", "c", "d", "e", "f"].map((key) => (
					<Skeleton className="aspect-[4/3] rounded-lg" key={key} />
				))}
			</div>
		);
	}
	if (search.error) {
		return <p className="text-destructive text-sm">{search.error.message}</p>;
	}
	if (!search.data?.photos.length) {
		return (
			<Empty>
				<EmptyMedia variant="icon">
					<SearchIcon />
				</EmptyMedia>
				<EmptyTitle>{t("No photos found")}</EmptyTitle>
				<EmptyDescription>{t("Try a different search term.")}</EmptyDescription>
			</Empty>
		);
	}
	return (
		<div className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto">
			{search.data.photos.map((photo) => (
				<button
					className={cn(
						"group flex flex-col gap-1 rounded-lg p-1 text-left focus-visible:ring-2 focus-visible:ring-ring"
					)}
					key={photo.id}
					onClick={() => onPick(photo)}
					type="button"
				>
					<span className="relative block aspect-[4/3] overflow-hidden rounded-lg border border-border">
						<img
							alt={photo.altDescription ?? ""}
							className="size-full object-cover transition-opacity group-hover:opacity-80"
							height={160}
							loading="lazy"
							src={photo.urls.small}
							width={213}
						/>
					</span>
					<PhotoCredit photo={photo} />
				</button>
			))}
		</div>
	);
}
