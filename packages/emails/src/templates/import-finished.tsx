/** @jsxImportSource react */
import { type EmailBranding, EmailLayout } from "../components/layout";
import {
	ActionButton,
	EmailHeading,
	Panel,
	Paragraph,
	PlainTextBody,
} from "../components/primitives";
import type { ImportFinishedContent } from "../template-content";
import { resolveTemplateContent } from "../template-content";

export interface ImportFinishedProps {
	branding?: EmailBranding;
	/** Overrides this template's heading/body/button copy; unset fields keep today's text. */
	content?: ImportFinishedContent;
	counts: {
		files: number;
		forms: number;
		integrations: number;
		submissions: number;
	};
	dashboardUrl: string;
	errors: string[];
	/** Where the data came from, e.g. "JotForm". */
	sourceName?: string;
	status: "completed" | "failed";
}

export function ImportFinishedEmail({
	branding,
	content,
	counts,
	dashboardUrl,
	errors,
	sourceName = "OpnForm",
	status,
}: ImportFinishedProps) {
	const resolved = resolveTemplateContent("import-finished", content, {
		files: String(counts.files),
		forms: String(counts.forms),
		integrations: String(counts.integrations),
		sourceName,
		statusWord: status === "completed" ? "is done" : "failed",
		submissions: String(counts.submissions),
	});
	return (
		<EmailLayout branding={branding} preview={resolved.subject}>
			<EmailHeading>{resolved.heading}</EmailHeading>
			<PlainTextBody text={resolved.body} />
			{errors.length > 0 ? (
				<>
					<Paragraph>Some items need your attention:</Paragraph>
					<Panel>{errors.slice(0, 20).join("\n")}</Panel>
				</>
			) : null}
			<ActionButton href={dashboardUrl}>{resolved.buttonLabel}</ActionButton>
		</EmailLayout>
	);
}

ImportFinishedEmail.PreviewProps = {
	counts: { files: 12, forms: 3, integrations: 2, submissions: 418 },
	dashboardUrl: "http://localhost:3001/dashboard",
	errors: [],
	sourceName: "OpnForm",
	status: "completed",
} satisfies ImportFinishedProps;

export default ImportFinishedEmail;
