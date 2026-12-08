/** @jsxImportSource react */
import { type EmailBranding, EmailLayout } from "../components/layout";
import {
	ActionButton,
	EmailHeading,
	Panel,
	Paragraph,
	PlainTextBody,
} from "../components/primitives";
import type { FormCreatedContent } from "../template-content";
import { resolveTemplateContent } from "../template-content";

export interface FormCreatedProps {
	branding?: EmailBranding;
	/** Overrides this template's heading/body/button copy; unset fields keep today's text. */
	content?: FormCreatedContent;
	embedCode: string;
	formTitle: string;
	shareUrl: string;
}

export function FormCreatedEmail({
	branding,
	content,
	embedCode,
	formTitle,
	shareUrl,
}: FormCreatedProps) {
	const resolved = resolveTemplateContent("form-created", content, {
		appName: branding?.appName ?? "StryveForms",
		formTitle,
	});
	return (
		<EmailLayout branding={branding} preview={resolved.subject}>
			<EmailHeading>{resolved.heading}</EmailHeading>
			<PlainTextBody text={resolved.body} />
			<Panel>{shareUrl}</Panel>
			<Paragraph>To embed it on your website, paste this code:</Paragraph>
			<Panel>{embedCode}</Panel>
			<ActionButton href={shareUrl}>{resolved.buttonLabel}</ActionButton>
		</EmailLayout>
	);
}

FormCreatedEmail.PreviewProps = {
	embedCode:
		'<iframe src="http://localhost:3001/forms/contact-abc123"></iframe>',
	formTitle: "Contact us",
	shareUrl: "http://localhost:3001/forms/contact-abc123",
} satisfies FormCreatedProps;

export default FormCreatedEmail;
