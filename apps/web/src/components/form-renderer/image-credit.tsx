import { formatString } from "@StryveForms/forms/dictionary";
import type { BlockImage } from "@StryveForms/forms/types";
import { Fragment } from "react";
import { useFormLocale } from "./form-locale";

const UNSPLASH_URL =
	"https://unsplash.com/?utm_source=stryveforms&utm_medium=referral";

/** Separator that never occurs in a translation. */
const MARK = "\u0000";

/**
 * "Photo by {name} on Unsplash" attribution — required by the Unsplash API
 * guideline (see apps/web/src/components/app/media/README.md) wherever an
 * image with `credit` (the shared `ImagePicker`) is shown. Absent for
 * an uploaded/library image (`credit` is undefined). Positioned absolute:
 * the caller must wrap it in a `relative`- (or otherwise positioned-)
 * element.
 */
export function ImageCredit({ credit }: { credit: BlockImage["credit"] }) {
	const { dict } = useFormLocale();
	if (!credit) {
		return null;
	}
	// The sentence's word order depends on the language, so split it around
	// its two links instead of stitching English together.
	const parts = formatString(dict.photoCredit, {
		name: `${MARK}name${MARK}`,
		source: `${MARK}source${MARK}`,
	}).split(MARK);
	const links: Record<string, { href: string; text: string }> = {
		name: { href: credit.url, text: credit.name },
		source: { href: UNSPLASH_URL, text: "Unsplash" },
	};
	return (
		<p className="absolute right-1.5 bottom-1.5 z-10 rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white leading-tight">
			{parts.map((part) => {
				const link = links[part];
				return link ? (
					<a
						className="underline"
						href={link.href}
						key={part}
						rel="noopener noreferrer"
						target="_blank"
					>
						{link.text}
					</a>
				) : (
					<Fragment key={part}>{part}</Fragment>
				);
			})}
		</p>
	);
}
