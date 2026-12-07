/**
 * Problems an import can run into that need the user to change something on
 * the old platform. The importer tags its log lines with one of these codes and
 * the app shows a help panel explaining the cause and the fix.
 */
export const IMPORT_NOTICES = ["jotform_files_locked"] as const;

export type ImportNotice = (typeof IMPORT_NOTICES)[number];

export interface ImportLogEntry {
	at: string;
	code?: ImportNotice;
	level: "info" | "warn" | "error";
	message: string;
}

/** Imports that ran before log lines carried a code are recognised by their wording. */
const LEGACY_JOTFORM_FILES_LOCKED =
	/JotForm (refused the download|asked to sign in|only hands uploaded files)/;

/** The notices raised by an import, each once, in a stable order. */
export function jobNotices(log: ImportLogEntry[]): ImportNotice[] {
	const found = new Set<ImportNotice>();
	for (const entry of log) {
		if (entry.code) {
			found.add(entry.code);
		} else if (LEGACY_JOTFORM_FILES_LOCKED.test(entry.message)) {
			found.add("jotform_files_locked");
		}
	}
	return IMPORT_NOTICES.filter((notice) => found.has(notice));
}
