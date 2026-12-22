/**
 * The built-in text a respondent sees around the owner's own questions:
 * buttons, hints and error messages. English lives here, on its own, so the
 * web bundle carries one language; the other languages are in
 * `./dictionaries` and reach the browser with the form they belong to.
 *
 * `{name}`-style placeholders are filled in by `formatString`.
 */
export const ENGLISH = {
	/* Buttons and page chrome */
	clear: "Clear",
	downloadPdf: "Download PDF",
	edit: "Edit your answers",
	fieldsNeedAttention: "{count} field(s) need your attention",
	fillAnotherResponse: "Fill in another response",
	formClosed: "This form is now closed.",
	formNotFound:
		"This form could not be found. The link may be broken, or the form may have been moved or deleted.",
	language: "Language",
	loading: "Loading…",
	maxReached: "This form has reached its submission limit.",
	next: "Next",
	pageOf: "Page {current} of {total}",
	password: "Password",
	passwordLocked:
		"Too many wrong passwords. Please wait a few minutes and try again.",
	passwordPrompt: "Enter the password shared with you to continue.",
	photoCredit: "Photo by {name} on {source}",
	poweredBy: "Powered by",
	pressEnter: "Press Enter ↵",
	previous: "Previous",
	questionOf: "Question {current} of {total}",
	reviewHighlighted: "Please review the highlighted fields before submitting.",
	sentWith: "Sent with {app}, the open-source form builder.",
	submit: "Submit",
	submitting: "Submitting…",
	thankYou: "Thank you!",
	wrongPassword: "Incorrect password, please try again.",

	/* Inputs */
	acceptedTypes: "Accepted: {types}",
	browse: "browse",
	country: "Country",
	createOption: "Create “{name}”",
	dismiss: "Dismiss {name}",
	drawSignature: "Draw a signature instead",
	dropFiles: "Drag and drop, or {browse}",
	embeddedContent: "Embedded content",
	filesAtLeast: "At least {min} files",
	filesExact: "{count} files",
	filesRange: "{min}–{max} files",
	filesUpTo: "Up to {max} files",
	maxFileSize: "Max {size} MB per file",
	nextMonth: "Next month",
	no: "No",
	noResults: "No results.",
	paymentsUnsupported: "Payments aren't supported yet.",
	previousMonth: "Previous month",
	privacyLink: "Privacy Policy",
	privacyText: "I have read and accept the {{link}}.",
	ratingOf: "{count} out of {max}",
	remove: "Remove {name}",
	scanCode: "Scan code",
	scanOrType: "Scan or type a code",
	search: "Search…",
	selectDate: "Select a date",
	selectDateRange: "Select a date range",
	selectedCount: "{count} selected",
	selectOption: "Select an option",
	selectOptions: "Select options",
	timeFor: "{name} time",
	uploadInstead: "Upload a file instead",
	yes: "Yes",

	/* Errors */
	errorAnswer: "Please choose an answer.",
	errorCaptcha: "Please complete the captcha.",
	errorCheckbox: "Please check this box to continue.",
	errorChoice: "Please choose one of the options.",
	errorChoices: "Please choose from the available options.",
	errorCustom: "This answer isn't valid.",
	errorDate: "Please enter a valid date.",
	errorDateOrder: "The end date must be after the start date.",
	errorDateRange: "Please choose a start and end date.",
	errorEmail: "Please enter a valid email address.",
	errorFileInvalid: "Invalid file.",
	errorFileSingle: "Please upload a single file.",
	errorFormat: "Please match the format {format}.",
	errorFutureDate: "Please choose today or an earlier date.",
	errorMax: "Please enter a value of at most {max}.",
	errorMaxChoices: "Please choose at most {max} options.",
	errorMaxLength: "Please use {max} characters or fewer.",
	errorMin: "Please enter a value of at least {min}.",
	errorMinChoices: "Please choose at least {min} options.",
	errorNumber: "Please enter a number.",
	errorPastDate: "Please choose today or a later date.",
	errorPhone: "Please enter a valid phone number.",
	errorRating: "Please choose a rating.",
	errorRequired: "This field is required.",
	errorRow: "Please answer “{row}”.",
	errorRowInvalid: "Please choose a valid answer for “{row}”.",
	errorRows: "Please answer every row.",
	errorSignature: "Please sign here.",
	errorSubmit: "Something went wrong submitting the form. Please try again.",
	errorText: "Please enter text.",
	errorUrl: "Please enter a valid URL.",
	errorValue: "Invalid value.",

	/* File upload errors, unless the owner wrote their own (`file_messages`) */
	fileRequired: "Please upload a file.",
	fileTooFew: "Please upload at least {min} files.",
	fileTooLarge: "{file} is too large. Files must be {size} MB or smaller.",
	fileTooMany: "You can upload up to {max} files.",
	fileUploadFailed: "{file} couldn't be uploaded. Please try again.",
	fileWrongType: "{file} isn't an accepted file type ({types}).",
};

export type FormDictionary = typeof ENGLISH;

const PLACEHOLDER = /\{(\w+)\}/g;

/** Fills in `{name}` placeholders; one without a value is left as it is. */
export function formatString(
	template: string,
	values: Record<string, number | string>
): string {
	return template.replace(PLACEHOLDER, (match, key: string) =>
		key in values ? String(values[key]) : match
	);
}
