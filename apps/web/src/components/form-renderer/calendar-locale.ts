import type { FormDictionary } from "@StryveForms/forms/dictionary";
import type { Calendar } from "@StryveForms/ui/components/calendar";
import type { ComponentProps } from "react";

type CalendarProps = ComponentProps<typeof Calendar>;

/** Languages whose calendars usually start on Sunday; the others start on Monday. */
const SUNDAY_FIRST = new Set([
	"bn",
	"en",
	"hi",
	"ja",
	"jv",
	"ko",
	"mr",
	"pa",
	"ta",
	"te",
	"ur",
]);

/**
 * Month and day names for the date picker in the form's language. Uses the
 * browser's own names, so no locale files have to be downloaded.
 */
export function calendarLocale(
	language: string,
	dict: FormDictionary
): Pick<CalendarProps, "formatters" | "labels" | "weekStartsOn"> {
	if (language === "en") {
		return {};
	}
	const month = new Intl.DateTimeFormat(language, {
		month: "long",
		year: "numeric",
	});
	const weekday = new Intl.DateTimeFormat(language, { weekday: "short" });
	const fullWeekday = new Intl.DateTimeFormat(language, { weekday: "long" });
	const fullDate = new Intl.DateTimeFormat(language, { dateStyle: "full" });
	return {
		formatters: {
			formatCaption: (date) => month.format(date),
			formatWeekdayName: (date) => weekday.format(date),
		},
		labels: {
			labelDayButton: (date) => fullDate.format(date),
			labelGrid: (date) => month.format(date),
			labelNext: () => dict.nextMonth,
			labelPrevious: () => dict.previousMonth,
			labelWeekday: (date) => fullWeekday.format(date),
		},
		weekStartsOn: SUNDAY_FIRST.has(language) ? 0 : 1,
	};
}
