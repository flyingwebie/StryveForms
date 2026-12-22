/** The "email" integration's `data` jsonb shape, as edited by this tab. */
export interface EmailNotificationData {
	attach_pdf_template_id?: string;
	/** Optional note about what this notification is for; never sent. */
	description?: string;
	email_content?: string;
	/** "html" (designed, default) or "text" (plain text, no design). */
	email_format?: "html" | "text";
	include_hidden_fields_submission_data?: boolean;
	include_submission_data?: boolean;
	link_edit_submission?: boolean;
	reply_to?: string;
	send_to?: string;
	sender_name?: string;
	/** Picked via `SenderSelect`; null means "workspace default sender". */
	senderId?: string | null;
	subject?: string;
	/** Optional name shown in the notifications list, e.g. "Confirmation to respondent". */
	title?: string;
	/** Subject and message per language; read it with `emailTranslations`. */
	translations?: Record<string, unknown>;
	// Index signature: matches `formIntegration.data`'s `Record<string, unknown>`
	// and the server's passthrough zod schema, so this can be passed straight
	// to `integration.create/update` and `writer.*` without reshaping.
	[key: string]: unknown;
}

export type SetData = (
	updater: (data: EmailNotificationData) => EmailNotificationData
) => void;
