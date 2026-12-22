import type { ImportNotice } from "@StryveForms/api/lib/import-notices";
import { t, tr } from "@StryveForms/i18n/t";
import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@StryveForms/ui/components/alert";
import { LockIcon } from "lucide-react";

/** Why JotForm kept uploaded files back, and what the user can do about it. */
function JotformFilesLocked() {
	return (
		<Alert className="border-warning/40 bg-warning-soft/40 text-left">
			<LockIcon />
			<AlertTitle>{t("Some uploaded files stayed on JotForm")}</AlertTitle>
			<AlertDescription className="space-y-2">
				<p>
					{t(
						"JotForm only hands uploaded files to someone signed in to your JotForm account. The importer connects with your API key, which JotForm doesn't accept for files, so those files were skipped. Everything else was imported."
					)}
				</p>
				<ol className="list-decimal space-y-1 pl-4">
					<li>
						{tr(
							"In JotForm, open <0>Settings → Security</0> and untick <1>“Require log-in to view uploaded files”</1>.",
							{
								0: (text) => <strong>{text}</strong>,
								1: (text) => <strong>{text}</strong>,
							}
						)}
					</li>
					<li>
						{tr(
							"Already unticked? JotForm is still enforcing it because <0>identity verification</0> is on for the account (JotForm turns it on when a form collects sensitive data, such as ID photos). Remove it under <1>Settings → Data</1>, or ask JotForm support to lift the sign-in requirement for uploads.",
							{
								0: (text) => <strong>{text}</strong>,
								1: (text) => <strong>{text}</strong>,
							}
						)}
					</li>
					<li>
						{tr(
							"Press <0>Sync now</0> on the connected JotForm source (or run the import again). Only the missing files are copied; nothing is duplicated.",
							{ 0: (text) => <strong>{text}</strong> }
						)}
					</li>
				</ol>
				<p className="text-xs">
					{t(
						"You can turn the setting back on in JotForm once the files are here. While it's off, anyone with a file's link can open it."
					)}
				</p>
			</AlertDescription>
		</Alert>
	);
}

const NOTICE_PANELS: Record<ImportNotice, () => React.JSX.Element> = {
	jotform_files_locked: JotformFilesLocked,
};

/** Help panels for the problems an import ran into, if any. */
export default function ImportNotices({
	notices,
}: {
	notices: ImportNotice[] | undefined;
}) {
	if (!notices?.length) {
		return null;
	}
	return (
		<div className="w-full space-y-3">
			{notices.map((notice) => {
				const Panel = NOTICE_PANELS[notice];
				return <Panel key={notice} />;
			})}
		</div>
	);
}
