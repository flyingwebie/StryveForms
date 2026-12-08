/** @jsxImportSource react */
import { type EmailBranding, EmailLayout } from "../components/layout";
import {
	ActionButton,
	Panel,
	Paragraph,
	PlainTextBody,
} from "../components/primitives";
import type { IntegrationFailedContent } from "../template-content";
import { resolveTemplateContent } from "../template-content";

export interface IntegrationFailedProps {
	branding?: EmailBranding;
	/** Overrides this template's body/button copy; unset fields keep today's text. */
	content?: IntegrationFailedContent;
	error: string;
	formTitle: string;
	formUrl: string;
	integrationName: string;
}

export function IntegrationFailedEmail({
	branding,
	content,
	error,
	formTitle,
	formUrl,
	integrationName,
}: IntegrationFailedProps) {
	const resolved = resolveTemplateContent("integration-failed", content, {
		formTitle,
		integrationName,
	});
	return (
		<EmailLayout branding={branding} preview={resolved.subject}>
			<Paragraph>Hello,</Paragraph>
			<PlainTextBody text={resolved.body} />
			<Panel>{error}</Panel>
			<ActionButton href={formUrl}>{resolved.buttonLabel}</ActionButton>
		</EmailLayout>
	);
}

IntegrationFailedEmail.PreviewProps = {
	error: "Webhook responded with HTTP 500",
	formTitle: "Contact us",
	formUrl: "http://localhost:3001",
	integrationName: "Webhook",
} satisfies IntegrationFailedProps;

export default IntegrationFailedEmail;
