import { t } from "@StryveForms/i18n/t";
import { Badge } from "@StryveForms/ui/components/badge";
import { Button } from "@StryveForms/ui/components/button";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemMedia,
	ItemTitle,
} from "@StryveForms/ui/components/item";
import { Link } from "@tanstack/react-router";
import {
	EyeIcon,
	FileSearchIcon,
	FileTextIcon,
	FlaskConicalIcon,
	HelpCircleIcon,
	ListIcon,
	Loader2Icon,
	MailIcon,
	PencilIcon,
	PlugIcon,
	SendIcon,
	TrashIcon,
	TriangleAlertIcon,
	UsersIcon,
	WandSparklesIcon,
} from "lucide-react";
import type { ReactNode } from "react";

/** Friendly label shown while the card is loading or when output has no better summary. */
const TOOL_LABELS: Record<string, string> = {
	create_email_notification: t("Create email notification"),
	create_form: t("Create form"),
	create_integration: t("Create integration"),
	delete_email_notification: t("Delete email notification"),
	delete_integration: t("Delete integration"),
	explain_form_logic: t("Explain form logic"),
	get_form: t("Read form"),
	get_submission_stats: t("Submission stats"),
	list_email_notifications: t("List email notifications"),
	list_forms: t("List forms"),
	list_integration_types: t("List integration types"),
	list_integrations: t("List integrations"),
	list_senders: t("List senders"),
	preview_email_notification: t("Preview email notification"),
	search_submissions: t("Search submissions"),
	send_test_email_notification: t("Send test email"),
	test_integration: t("Test integration"),
	update_email_notification: t("Update email notification"),
	update_form_fields: t("Update form fields"),
	update_integration: t("Update integration"),
};

const TOOL_ICONS: Record<string, typeof FileTextIcon> = {
	create_email_notification: MailIcon,
	create_form: WandSparklesIcon,
	create_integration: PlugIcon,
	delete_email_notification: TrashIcon,
	delete_integration: TrashIcon,
	explain_form_logic: HelpCircleIcon,
	get_form: FileTextIcon,
	get_submission_stats: FileSearchIcon,
	list_email_notifications: MailIcon,
	list_forms: ListIcon,
	list_integration_types: HelpCircleIcon,
	list_integrations: PlugIcon,
	list_senders: UsersIcon,
	preview_email_notification: EyeIcon,
	search_submissions: FileSearchIcon,
	send_test_email_notification: SendIcon,
	test_integration: FlaskConicalIcon,
	update_email_notification: PencilIcon,
	update_form_fields: PencilIcon,
	update_integration: PencilIcon,
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

const countOf = (output: Record<string, unknown>) =>
	Array.isArray(output) ? output.length : "some";

/** One formatter per tool name, keyed the same as TOOL_LABELS/TOOL_ICONS — a
 * lookup table instead of a big switch, so this stays simple to extend. */
const OUTPUT_DESCRIBERS: Record<
	string,
	(output: Record<string, unknown>) => string
> = {
	create_email_notification: () => t("Created email notification"),
	create_form: (output) =>
		t('Created form "{title}"', { title: String(output.title ?? "") }),
	create_integration: (output) =>
		t("Created {integrationId} integration", {
			integrationId: String(output.integrationId ?? ""),
		}),
	explain_form_logic: (output) =>
		output.hasLogic
			? t("This form has conditional logic")
			: t("No conditional logic on this form"),
	get_form: (output) =>
		t('Read form "{title}"', { title: String(output.title ?? "") }),
	get_submission_stats: (output) =>
		t("{completedSubmissions} completed, {partialSubmissions} partial", {
			completedSubmissions: String(output.completedSubmissions ?? 0),
			partialSubmissions: String(output.partialSubmissions ?? 0),
		}),
	list_email_notifications: (output) =>
		t(
			"Found {output, plural, one {# email notification} other {# email notifications}}",
			{ output: countOf(output) }
		),
	list_forms: (output) =>
		t("Found {output, plural, one {# form} other {# forms}}", {
			output: countOf(output),
		}),
	list_integrations: (output) =>
		t("Found {output, plural, one {# integration} other {# integrations}}", {
			output: countOf(output),
		}),
	list_senders: (output) =>
		t("Found {output, plural, one {# sender} other {# senders}}", {
			output: countOf(output),
		}),
	preview_email_notification: (output) =>
		t("Preview: {subject}", { subject: String(output.subject ?? "") }),
	search_submissions: (output) =>
		t("Found {output, plural, one {# submission} other {# submissions}}", {
			output: countOf(output),
		}),
	send_test_email_notification: (output) =>
		t("Test email sent to {to}", { to: String(output.to ?? "") }),
	test_integration: (output) =>
		output.ok
			? t("Test send succeeded")
			: t("Test send failed: {error}", { error: String(output.error ?? "") }),
	update_form_fields: (output) =>
		t("Updated {fieldsCount, plural, one {# field} other {# fields}}", {
			fieldsCount: String(output.fieldsCount ?? ""),
		}),
};

/** What to show once the tool call has a result, per tool. Falls back to the friendly label. */
function describeOutput(name: string, output: unknown): string {
	if (!isRecord(output)) {
		return TOOL_LABELS[name] ?? name;
	}
	return OUTPUT_DESCRIBERS[name]?.(output) ?? TOOL_LABELS[name] ?? name;
}

/** A link to open the affected form, when the tool result carries a form id. */
function openFormLink(name: string, output: unknown) {
	if (!isRecord(output)) {
		return null;
	}
	if (name === "create_form" && typeof output.id === "string") {
		return output.id;
	}
	if (name === "update_form_fields" && typeof output.formId === "string") {
		return output.formId;
	}
	return null;
}

export function ToolCallCard({
	compact,
	name,
	output,
	state,
}: {
	/** Smaller padding/text — for the narrow editor AI tab. */
	compact?: boolean;
	name: string;
	output?: unknown;
	state: string;
}) {
	const Icon = TOOL_ICONS[name] ?? FileTextIcon;
	// ToolCallState: 'awaiting-input' | 'input-streaming' | 'input-complete' |
	// 'approval-requested' | 'approval-responded' | 'complete' | 'error'.
	const isError = state === "error";
	const isDone = state === "complete" || isError;
	const formId = isDone ? openFormLink(name, output) : null;

	let statusBadge: ReactNode = null;
	if (isError) {
		statusBadge = (
			<Badge variant="danger">
				<TriangleAlertIcon /> {t("Failed")}
			</Badge>
		);
	} else if (isDone) {
		statusBadge = <Badge variant="success">{t("Done")}</Badge>;
	} else {
		statusBadge = (
			<Badge variant="info">
				<span className="size-1.5 animate-pulse rounded-full bg-current" />{" "}
				{t("Working…")}
			</Badge>
		);
	}

	return (
		<Item
			className={compact ? "rounded-lg bg-card text-xs" : "rounded-xl bg-card"}
			size="sm"
			variant="outline"
		>
			<ItemMedia variant="icon">
				{isDone ? (
					<Icon className={isError ? "text-destructive" : undefined} />
				) : (
					<Loader2Icon className="animate-spin" />
				)}
			</ItemMedia>
			<ItemContent>
				<ItemTitle className={compact ? "text-xs" : undefined}>
					{isDone ? describeOutput(name, output) : (TOOL_LABELS[name] ?? name)}
				</ItemTitle>
				{isError && typeof output === "string" ? (
					<ItemDescription>{output}</ItemDescription>
				) : null}
			</ItemContent>
			<ItemActions className="items-center gap-2">
				{statusBadge}
				{formId && !compact ? (
					<Button
						render={<Link params={{ formId }} to="/editor/$formId" />}
						size="sm"
						variant="outline"
					>
						{t("Open in editor")}
					</Button>
				) : null}
			</ItemActions>
		</Item>
	);
}
