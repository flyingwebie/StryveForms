/** @jsxImportSource react */
import { type EmailBranding, EmailLayout } from "../components/layout";
import { ActionButton, Panel, Paragraph } from "../components/primitives";

export interface MicrosoftConnectionProps {
	branding?: EmailBranding;
	/** Microsoft's own error, for "lost". */
	error?: string;
	/** Days until the client secret expires, for "expiring". */
	expiresInDays?: number;
	/** "lost": deliveries to SharePoint are failing. "expiring": the app secret expires soon. */
	reason: "expiring" | "lost";
	settingsUrl: string;
	workspaceName: string;
}

export function microsoftConnectionSubject({
	reason,
	workspaceName,
}: Pick<MicrosoftConnectionProps, "reason" | "workspaceName">): string {
	return reason === "lost"
		? `Action needed: Microsoft 365 is disconnected from ${workspaceName}`
		: `Your Microsoft 365 app secret for ${workspaceName} expires soon`;
}

export function MicrosoftConnectionEmail({
	branding,
	error,
	expiresInDays,
	reason,
	settingsUrl,
	workspaceName,
}: MicrosoftConnectionProps) {
	const subject = microsoftConnectionSubject({ reason, workspaceName });
	return (
		<EmailLayout branding={branding} preview={subject}>
			<Paragraph>Hello,</Paragraph>
			{reason === "lost" ? (
				<>
					<Paragraph>
						The Microsoft 365 connection of the workspace "{workspaceName}"
						stopped working, so new submissions are not reaching SharePoint.
						Microsoft said:
					</Paragraph>
					{error ? <Panel>{error}</Panel> : null}
					<Paragraph>
						This usually means the app's client secret expired, the account that
						connected it changed its password or left, or a permission was
						removed. Open the settings, fix the app details if needed, and press
						Reconnect. Submissions keep being saved in the meantime.
					</Paragraph>
				</>
			) : (
				<Paragraph>
					The client secret of the Entra app used by the workspace "
					{workspaceName}" expires in {expiresInDays ?? 0} day
					{expiresInDays === 1 ? "" : "s"}. Create a new secret in the Entra
					admin center (App registrations → your app → Certificates & secrets),
					then paste it in the Microsoft 365 settings so SharePoint deliveries
					keep working.
				</Paragraph>
			)}
			<ActionButton href={settingsUrl}>
				Open Microsoft 365 settings
			</ActionButton>
		</EmailLayout>
	);
}

MicrosoftConnectionEmail.PreviewProps = {
	error:
		"AADSTS7000222: The provided client secret keys for app '…' are expired.",
	reason: "lost",
	settingsUrl: "http://localhost:3001/dashboard/settings?tab=microsoft",
	workspaceName: "EazyCity Forms",
} satisfies MicrosoftConnectionProps;

export default MicrosoftConnectionEmail;
