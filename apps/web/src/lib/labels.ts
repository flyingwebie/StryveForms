import { msg, t } from "@StryveForms/i18n/t";

/** What the app counts: "3 forms", "1 submission". */
const COUNTS = {
	answer: (count: number) =>
		t("{count, plural, one {# answer} other {# answers}}", { count }),
	"custom domain": (count: number) =>
		t("{count, plural, one {# custom domain} other {# custom domains}}", {
			count,
		}),
	entry: (count: number) =>
		t("{count, plural, one {# entry} other {# entries}}", { count }),
	export: (count: number) =>
		t("{count, plural, one {# export} other {# exports}}", { count }),
	field: (count: number) =>
		t("{count, plural, one {# field} other {# fields}}", { count }),
	file: (count: number) =>
		t("{count, plural, one {# file} other {# files}}", { count }),
	form: (count: number) =>
		t("{count, plural, one {# form} other {# forms}}", { count }),
	member: (count: number) =>
		t("{count, plural, one {# member} other {# members}}", { count }),
	submission: (count: number) =>
		t("{count, plural, one {# submission} other {# submissions}}", { count }),
} as const;

export function countLabel(count: number, noun: keyof typeof COUNTS): string {
	return COUNTS[noun](count);
}

const ROLES: Record<string, string> = {
	admin: msg("Admin"),
	readonly: msg("Read only"),
	user: msg("Member"),
};

/** A workspace role, as people read it. */
export function roleLabel(role: string): string {
	return t(ROLES[role] ?? role);
}

const JOB_STATUSES: Record<string, string> = {
	cancelled: msg("Cancelled"),
	completed: msg("Completed"),
	failed: msg("Failed"),
	pending: msg("Pending"),
	running: msg("Running"),
};

/** The status of a backup, export, restore or import job. */
export function jobStatusLabel(status: string): string {
	return t(JOB_STATUSES[status] ?? status);
}
