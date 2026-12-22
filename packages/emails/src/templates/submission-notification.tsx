/** @jsxImportSource react */
import { Img, Link, Section, Text } from "@react-email/components";

import { type EmailBranding, EmailLayout } from "../components/layout";
import { ActionButton, PlainTextBody, RawHtml } from "../components/primitives";
import { useEmailTheme } from "../components/theme";
import type { SubmissionNotificationContent } from "../template-content";
import { resolveTemplateContent } from "../template-content";

export interface EmailFieldFile {
	isImage: boolean;
	label: string;
	url: string;
}

export interface EmailField {
	files?: EmailFieldFile[];
	name: string;
	/** Already formatted for display. Arrays are joined with commas. */
	value: string | string[] | null;
	/** True when `value` is trusted, sanitised HTML (e.g. rich text answers). */
	valueIsHtml?: boolean;
}

export interface SubmissionNotificationProps {
	branding?: EmailBranding;
	/**
	 * Overrides this template's fallback body/button copy; unset fields keep
	 * today's text. Only applies when the notification itself leaves
	 * `emailContentHtml` / `editButtonText` empty — a form owner's own
	 * wording always wins.
	 */
	content?: SubmissionNotificationContent;
	/** Set for an email in a right-to-left language. */
	direction?: "rtl" | undefined;
	/** Edit-submission button, shown when the form allows editing. */
	editButtonText?: string | null;
	editUrl?: string | null;
	/** Body HTML written by the form owner, with mentions already resolved and sanitised. Falls back to `content.body` when empty. */
	emailContentHtml: string;
	fields: EmailField[];
	includeSubmissionData: boolean;
	/** The language the email is written in, for screen readers. English when unset. */
	language?: string | undefined;
	preview?: string;
	/** The footer credit in the email's language, see `EmailLayout`. */
	sentWith?: string | undefined;
}

/**
 * Compact rows: a hairline, a small label, the answer right under it.
 * Spacing is padding (not margin) because Outlook and several webmail
 * clients ignore margins on tables. `pre-wrap` lives on the answer text
 * only — on the row it turned any whitespace a mail client inserts between
 * tags into blank lines, which is what blew the gaps up.
 */
const fieldRowStyle = {
	borderTop: "1px solid #d4d4d8",
	padding: "10px 0",
};

function FieldValue({ field }: { field: EmailField }) {
	const theme = useEmailTheme();
	if (field.files && field.files.length > 0) {
		return (
			<>
				{field.files.map((file) => (
					<Section key={file.url} style={{ paddingTop: "4px" }}>
						{file.isImage ? (
							<Link href={file.url}>
								<Img
									alt={file.label}
									src={file.url}
									style={{
										borderRadius: "6px",
										height: "auto",
										maxWidth: "100%",
									}}
								/>
							</Link>
						) : null}
						<Link
							href={file.url}
							style={{
								display: "inline-block",
								fontSize: "14px",
								marginTop: "4px",
							}}
						>
							{file.isImage ? "🖼️" : "📎"} {file.label}
						</Link>
					</Section>
				))}
			</>
		);
	}
	if (field.valueIsHtml && typeof field.value === "string") {
		return <RawHtml html={field.value} />;
	}
	const text = Array.isArray(field.value)
		? field.value.join(", ")
		: (field.value ?? "");
	return (
		<Text
			className="sf-text"
			style={{
				color: theme.textColor,
				fontSize: "14px",
				lineHeight: "20px",
				margin: "2px 0 0",
				whiteSpace: "pre-wrap",
			}}
		>
			{text}
		</Text>
	);
}

/**
 * Used for both owner notifications and respondent confirmations
 * (the “email” integration in OpnForm).
 */
export function SubmissionNotificationEmail({
	branding,
	content,
	direction,
	editButtonText,
	editUrl,
	emailContentHtml,
	fields,
	includeSubmissionData,
	language,
	preview,
	sentWith,
}: SubmissionNotificationProps) {
	const resolved = resolveTemplateContent(
		"submission-notification",
		content,
		{}
	);
	const visibleFields = fields.filter(
		(f) =>
			f.value !== null &&
			f.value !== "" &&
			!(Array.isArray(f.value) && f.value.length === 0)
	);
	return (
		<EmailLayout
			branding={branding}
			direction={direction}
			language={language}
			preview={preview}
			sentWith={sentWith}
		>
			{emailContentHtml ? (
				<RawHtml html={emailContentHtml} />
			) : (
				<PlainTextBody text={resolved.body} />
			)}
			{editUrl ? (
				<ActionButton href={editUrl}>
					{editButtonText || resolved.buttonLabel}
				</ActionButton>
			) : null}
			{includeSubmissionData && visibleFields.length > 0 ? (
				<Section style={{ paddingTop: "8px" }}>
					{visibleFields.map((field) => (
						<FieldRow field={field} key={field.name} />
					))}
				</Section>
			) : null}
		</EmailLayout>
	);
}

function FieldRow({ field }: { field: EmailField }) {
	const theme = useEmailTheme();
	return (
		<Section className="sf-border-top" style={fieldRowStyle}>
			<Text
				className="sf-heading"
				style={{
					color: theme.headingColor,
					fontSize: "13px",
					fontWeight: 600,
					lineHeight: "18px",
					margin: 0,
				}}
			>
				{field.name}
			</Text>
			<FieldValue field={field} />
		</Section>
	);
}

SubmissionNotificationEmail.PreviewProps = {
	emailContentHtml:
		"<p>Hello there 👋</p><p>Your form <b>Contact us</b> has a new submission.</p>",
	fields: [
		{ name: "Name", value: "Ada Lovelace" },
		{ name: "Email", value: "ada@example.com" },
		{ name: "Topics", value: ["Pricing", "Support"] },
	],
	includeSubmissionData: true,
} satisfies SubmissionNotificationProps;

export default SubmissionNotificationEmail;
