import { t } from "@StryveForms/i18n/t";

const MINUTE = 60;
const HOUR = MINUTE * 60;
const DAY = HOUR * 24;
const WEEK = DAY * 7;
const MONTH = DAY * 30;
const YEAR = DAY * 365;

/** Short relative time ("2h ago", "3d ago", "just now") used across the forms list. */
export function formatRelativeTime(value: Date | string): string {
	const date = typeof value === "string" ? new Date(value) : value;
	const diffSeconds = Math.max(
		0,
		Math.round((Date.now() - date.getTime()) / 1000)
	);

	if (diffSeconds < MINUTE) {
		return t("just now");
	}
	if (diffSeconds < HOUR) {
		return t("{diffSeconds}m ago", {
			diffSeconds: Math.round(diffSeconds / MINUTE),
		});
	}
	if (diffSeconds < DAY) {
		return t("{diffSeconds}h ago", {
			diffSeconds: Math.round(diffSeconds / HOUR),
		});
	}
	if (diffSeconds < WEEK) {
		return t("{diffSeconds}d ago", {
			diffSeconds: Math.round(diffSeconds / DAY),
		});
	}
	if (diffSeconds < MONTH) {
		return t("{diffSeconds}w ago", {
			diffSeconds: Math.round(diffSeconds / WEEK),
		});
	}
	if (diffSeconds < YEAR) {
		return t("{diffSeconds}mo ago", {
			diffSeconds: Math.round(diffSeconds / MONTH),
		});
	}
	return t("{diffSeconds}y ago", {
		diffSeconds: Math.round(diffSeconds / YEAR),
	});
}
