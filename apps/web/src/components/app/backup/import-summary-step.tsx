import { t } from "@StryveForms/i18n/t";
import { Badge } from "@StryveForms/ui/components/badge";
import { Button } from "@StryveForms/ui/components/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@StryveForms/ui/components/table";
import {
	ArrowRightIcon,
	CheckIcon,
	FileTextIcon,
	GlobeIcon,
	InboxIcon,
	InfoIcon,
	UsersIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { countLabel } from "@/lib/labels";

import type { WorkspaceImportSummary } from "./contract";

function Stat({
	icon,
	label,
	value,
}: {
	icon: ReactNode;
	label: string;
	value: ReactNode;
}) {
	return (
		<div className="flex flex-col gap-1 rounded-xl border bg-card p-4 text-left">
			<div className="flex items-center justify-between text-muted-foreground text-xs">
				{label}
				<span className="[&_svg]:size-4">{icon}</span>
			</div>
			<div className="font-semibold text-2xl tabular-nums tracking-tight">
				{value}
			</div>
		</div>
	);
}

/**
 * Final step: what actually happened, and a direct way into the new
 * workspace. Shown once the import job completes.
 */
export default function ImportSummaryStep({
	onOpenWorkspace,
	onStartAnother,
	summary,
}: {
	onOpenWorkspace: () => void;
	onStartAnother: () => void;
	summary: WorkspaceImportSummary;
}) {
	return (
		<div className="mx-auto max-w-lg space-y-8 py-6 text-center">
			<div className="space-y-4">
				<span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-success-soft text-success">
					<CheckIcon className="size-6" />
				</span>
				<div className="space-y-2">
					<h2 className="font-display font-normal text-4xl">
						{summary.workspaceName
							? t('"{workspaceName}" is ready.', {
									workspaceName: summary.workspaceName,
								})
							: t("Your new workspace is ready.")}
					</h2>
					<p className="text-muted-foreground text-sm">
						{t(
							"{forms}, {submissions} and {membersAdded} were restored into a new workspace.",
							{
								forms: countLabel(summary.forms, "form"),
								submissions: countLabel(summary.submissions, "submission"),
								membersAdded: countLabel(summary.membersAdded, "member"),
							}
						)}
					</p>
				</div>
			</div>

			<div className="grid grid-cols-3 gap-3">
				<Stat
					icon={<FileTextIcon />}
					label={t("Forms")}
					value={summary.forms}
				/>
				<Stat
					icon={<InboxIcon />}
					label={t("Submissions")}
					value={summary.submissions}
				/>
				<Stat
					icon={<UsersIcon />}
					label={t("Members")}
					value={summary.membersAdded}
				/>
			</div>

			{summary.slugChanges.length > 0 ? (
				<div className="space-y-2 text-left">
					<h3 className="font-medium text-sm">{t("Links that changed")}</h3>
					<div className="overflow-hidden rounded-xl border">
						<Table>
							<TableHeader>
								<TableRow className="bg-muted/40">
									<TableHead>{t("Old link")}</TableHead>
									<TableHead />
									<TableHead>{t("New link")}</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{summary.slugChanges.map((change) => (
									<TableRow key={change.from}>
										<TableCell className="font-mono text-muted-foreground text-xs">
											/{change.from}
										</TableCell>
										<TableCell className="w-6 px-0 text-muted-foreground">
											<ArrowRightIcon className="size-3.5" />
										</TableCell>
										<TableCell className="font-mono text-xs">
											/{change.to}
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</div>
				</div>
			) : null}

			{summary.customDomains.length > 0 ? (
				<div className="flex items-start gap-2.5 rounded-xl border border-dashed p-3 text-left text-sm">
					<GlobeIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
					<div>
						<p className="font-medium">
							{t("{count} to set up again", {
								count: countLabel(
									summary.customDomains.length,
									"custom domain"
								),
							})}
						</p>
						<p className="text-muted-foreground text-xs">
							{t(
								"{customDomains} won't be carried over — you'll need to point them at the new workspace yourself.",
								{ customDomains: summary.customDomains.join(", ") }
							)}
						</p>
					</div>
					<Badge className="ml-auto" variant="outline">
						{t("After import")}
					</Badge>
				</div>
			) : null}

			{summary.reconnectCount > 0 ? (
				<div className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning-soft p-3 text-left text-sm">
					<InfoIcon className="mt-0.5 size-4 shrink-0 text-warning" />
					<div>
						<p className="font-medium text-warning">
							{t(
								"{count, plural, one {# integration needs} other {# integrations need}} reconnecting",
								{ count: summary.reconnectCount }
							)}
						</p>
						<p className="text-muted-foreground text-xs">
							{t(
								"Their secrets weren't in the file, so they were added switched off. Open each form's Integrations tab, re-enter the key or token, and switch them back on."
							)}
						</p>
					</div>
				</div>
			) : null}

			<div className="flex items-center justify-center gap-3">
				<Button onClick={onStartAnother} variant="outline">
					{t("Start another import")}
				</Button>
				<Button onClick={onOpenWorkspace}>
					{t("Go to forms")}
					<ArrowRightIcon />
				</Button>
			</div>
		</div>
	);
}
