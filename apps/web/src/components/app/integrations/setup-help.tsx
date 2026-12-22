import { t } from "@StryveForms/i18n/t";
import { ExternalLinkIcon } from "lucide-react";

export interface SetupHelp {
	/** Link text + URL to the integration's own setup docs. */
	docs: { label: string; url: string };
	steps: string[];
}

/** Short "how to connect this" steps per integration, from vendor docs. */
const SETUP_HELP: Record<string, SetupHelp> = {
	activepieces: {
		docs: {
			label: t("Open Activepieces webhook docs"),
			url: "https://www.activepieces.com/pieces/webhook",
		},
		steps: [
			t(
				'In Activepieces, start a new flow and add the Webhook piece\'s "Catch Webhook" trigger.'
			),
			t("Copy the trigger's URL and paste it below as the webhook URL."),
			t(
				"Use Send test below so Activepieces has a sample payload to reference in later steps."
			),
		],
	},
	albato: {
		docs: {
			label: t("Open Albato webhook docs"),
			url: "https://albato.com/app-webhooks",
		},
		steps: [
			t(
				'In Albato, create a Scenario and choose the Webhook app\'s "Incoming webhook" trigger.'
			),
			t("Copy the generated URL and paste it below."),
			t(
				"Run Albato's own test (or Send test below) before activating the scenario."
			),
		],
	},
	discord: {
		docs: {
			label: t("Open Discord webhook docs"),
			url: "https://docs.discord.com/developers/resources/webhook",
		},
		steps: [
			t(
				"In your Discord server, open channel Settings → Integrations → Webhooks → New Webhook."
			),
			t(
				"Name it, pick a channel, then copy the Webhook URL and paste it below."
			),
			t(
				"Optionally set a username/avatar override and a thread to post into under Payload/Advanced."
			),
		],
	},
	make: {
		docs: {
			label: t("Open Make webhook docs"),
			url: "https://developers.make.com/custom-apps-documentation/app-components/webhooks",
		},
		steps: [
			t(
				'In Make, add a "Custom webhook" module and create a new webhook to get its URL.'
			),
			t(
				"Paste that URL below, then use Send test — Make can't map fields until it has one sample call."
			),
			t(
				"Back in Make, confirm the data structure was detected before building the rest of the scenario."
			),
		],
	},
	n8n: {
		docs: {
			label: t("Open n8n Webhook node docs"),
			url: "https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/",
		},
		steps: [
			t(
				"In n8n, add a Webhook node and copy its Test URL (or Production URL once the workflow is active)."
			),
			t("Paste that URL below."),
			t(
				'Click "Listen for test event" in n8n, then use Send test here — n8n only receives test calls while listening.'
			),
		],
	},
	pabbly: {
		docs: {
			label: t("Open Pabbly Connect guide"),
			url: "https://www.pabbly.com/pabbly-connect-documentation-complete-integration-guide/",
		},
		steps: [
			t(
				'In Pabbly Connect, create a workflow with "Webhook" as the trigger app.'
			),
			t("Copy the generated webhook URL and paste it below."),
			t(
				'Use Pabbly\'s "Save and Send Test Request" (or Send test below) to capture a sample for field mapping.'
			),
		],
	},
	slack: {
		docs: {
			label: t("Open Slack incoming webhooks docs"),
			url: "https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks",
		},
		steps: [
			t(
				'In your Slack app\'s settings, enable Incoming Webhooks, then "Add New Webhook to Workspace".'
			),
			t(
				"Pick a channel and copy the generated https://hooks.slack.com/... URL below."
			),
			t(
				"Note: Slack fixes the channel/name/icon to what you picked here — they can't be overridden per message."
			),
		],
	},
	telegram: {
		docs: {
			label: t("Open Telegram Bot API docs"),
			url: "https://core.telegram.org/bots/api#sendmessage",
		},
		steps: [
			t(
				"Message @BotFather on Telegram to create a bot and get a bot token (set as TELEGRAM_BOT_TOKEN on the server)."
			),
			t(
				"Add the bot to your chat/channel/group, then find its numeric chat id (e.g. via @userinfobot or the Bot API's getUpdates)."
			),
			t("Paste the chat id below."),
		],
	},
	webhook: {
		docs: {
			label: t("Open webhook security reference"),
			url: "https://docs.stripe.com/webhooks",
		},
		steps: [
			t(
				"Paste any URL you control below — it receives a JSON POST on every submission."
			),
			t(
				"If your receiver can verify a signature, set a signing secret under Security; otherwise use a bearer token, basic auth, or an API-key header."
			),
			t(
				"Use Send test to confirm the receiver accepts the payload before relying on it."
			),
		],
	},
	sharepoint: {
		docs: {
			label: t("Open Microsoft 365 settings"),
			url: "/dashboard/settings?tab=microsoft",
		},
		steps: [
			t(
				"A workspace admin connects Microsoft 365 once, in Settings → Microsoft 365 (step-by-step guide included)."
			),
			t(
				"Pick the site and the list. Columns are matched to form fields with the same name; adjust the rest."
			),
			t(
				"Lookup columns are matched by the linked list's text (e.g. a property name), person columns by email."
			),
			t("Use Send test to add a [Test] item, then check it in SharePoint."),
		],
	},
	power_automate: {
		docs: {
			label: t("Open Power Automate HTTP trigger docs"),
			url: "https://learn.microsoft.com/en-us/azure/connectors/connectors-native-reqres",
		},
		steps: [
			t(
				'In Power Automate, create a flow with the "When an HTTP request is received" trigger and set "Who can trigger the flow" to "Anyone".'
			),
			t(
				"Save the flow — the HTTP URL only appears after saving. Copy it and paste it below."
			),
			t(
				'Copy the payload from Preview below, then in the trigger choose "Use sample payload to generate schema" and paste it, so each form field shows up as dynamic content.'
			),
			t(
				'Add the SharePoint "Create item" action, pick your site and list, and map each column to a field from the trigger. Use Send test to check a row appears.'
			),
		],
	},
	zapier: {
		docs: {
			label: t("Open Zapier Webhooks docs"),
			url: "https://help.zapier.com/hc/en-us/articles/8496288690317",
		},
		steps: [
			t(
				'In Zapier, create a Zap with "Webhooks by Zapier" → "Catch Hook" as the trigger.'
			),
			t(
				"Copy the generated https://hooks.zapier.com/... URL and paste it below."
			),
			t(
				"Use Send test (or Zapier's own Test step) so Zapier can map the incoming fields."
			),
		],
	},
};

/** Setup help for an integration, or null if there's none written yet. */
export function getSetupHelp(integrationId: string): SetupHelp | null {
	return SETUP_HELP[integrationId] ?? null;
}

export function SetupHelpCard({ integrationId }: { integrationId: string }) {
	const help = getSetupHelp(integrationId);
	if (!help) {
		return null;
	}
	return (
		<div className="space-y-2 rounded-xl border border-border bg-muted/40 p-3">
			<p className="font-medium text-sm">{t("Setup")}</p>
			<ol className="list-decimal space-y-1 pl-4 text-muted-foreground text-xs">
				{help.steps.map((step) => (
					<li key={step}>{step}</li>
				))}
			</ol>
			<a
				className="inline-flex items-center gap-1 text-primary text-xs hover:underline"
				href={help.docs.url}
				rel="noopener noreferrer"
				target="_blank"
			>
				{help.docs.label} <ExternalLinkIcon className="size-3" />
			</a>
		</div>
	);
}
