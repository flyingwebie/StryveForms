import type { EmailTemplateId } from "@StryveForms/emails/preview";
import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import { Input } from "@StryveForms/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@StryveForms/ui/components/select";
import { Skeleton } from "@StryveForms/ui/components/skeleton";
import { MonitorIcon, MoonIcon, SmartphoneIcon, SunIcon } from "lucide-react";
import { useState } from "react";

const PREVIEW_WIDTH = { desktop: 640, mobile: 375 } as const;

export type PreviewColorScheme = "light" | "dark";

/** What the preview column controls; the page owning it runs the preview query from it. */
export function useEmailPreviewState() {
	const [template, setTemplate] = useState<EmailTemplateId>(
		"submission-notification"
	);
	const [colorScheme, setColorScheme] = useState<PreviewColorScheme>("light");
	const [testTo, setTestTo] = useState("");
	return {
		colorScheme,
		setColorScheme,
		setTemplate,
		setTestTo,
		template,
		testTo,
	};
}

export type EmailPreviewState = ReturnType<typeof useEmailPreviewState>;

interface PreviewResult {
	html: string;
	preheader?: string;
	subject: string;
}

/**
 * The live preview column shared by Admin → Emails and a workspace's
 * Settings → Email design: template switcher, light/dark and desktop/mobile
 * toggles, the rendered email, and "Send test email".
 */
export function EmailPreviewPanel({
	darkModeDisabled,
	from,
	note,
	onSendTest,
	preview,
	sending,
	state,
	templates,
	to,
	toPlaceholder,
}: {
	darkModeDisabled: boolean;
	from: string;
	/** Where test emails go out from; replaces the generic SMTP hint. */
	note?: string;
	onSendTest: () => void;
	preview: PreviewResult | undefined;
	sending: boolean;
	state: EmailPreviewState;
	templates: readonly { id: string; name: string }[];
	to: string;
	toPlaceholder: string;
}) {
	const [width, setWidth] = useState<"desktop" | "mobile">("desktop");
	const { colorScheme, setColorScheme, setTemplate, setTestTo, template } =
		state;

	return (
		<div className="space-y-3 self-start lg:sticky lg:top-6">
			<p className="font-medium text-subtle-foreground text-xs uppercase tracking-wide">
				{t("Live preview")}
			</p>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<Select
					items={templates.map((option) => ({
						label: t(option.name),
						value: option.id,
					}))}
					onValueChange={(v) => v && setTemplate(v as EmailTemplateId)}
					value={template}
				>
					<SelectTrigger className="w-64">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{templates.map((option) => (
							<SelectItem key={option.id} value={option.id}>
								{t(option.name)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<div className="flex items-center gap-1">
					<div className="flex items-center gap-1 rounded-lg border border-border p-0.5">
						<Button
							onClick={() => setColorScheme("light")}
							size="icon-sm"
							title={t("Preview in light mode")}
							variant={colorScheme === "light" ? "secondary" : "ghost"}
						>
							<SunIcon />
						</Button>
						<Button
							disabled={darkModeDisabled}
							onClick={() => setColorScheme("dark")}
							size="icon-sm"
							title={
								darkModeDisabled
									? t("Dark mode support is turned off for this design")
									: t("Preview in dark mode")
							}
							variant={colorScheme === "dark" ? "secondary" : "ghost"}
						>
							<MoonIcon />
						</Button>
					</div>
					<div className="flex items-center gap-1 rounded-lg border border-border p-0.5">
						<Button
							onClick={() => setWidth("desktop")}
							size="icon-sm"
							title={t("Desktop width")}
							variant={width === "desktop" ? "secondary" : "ghost"}
						>
							<MonitorIcon />
						</Button>
						<Button
							onClick={() => setWidth("mobile")}
							size="icon-sm"
							title={t("Mobile width")}
							variant={width === "mobile" ? "secondary" : "ghost"}
						>
							<SmartphoneIcon />
						</Button>
					</div>
				</div>
			</div>

			<div
				className="mx-auto overflow-hidden rounded-xl border border-border"
				style={{ maxWidth: PREVIEW_WIDTH[width] }}
			>
				<div className="space-y-1 border-border border-b bg-muted/30 p-3 text-xs">
					<p>
						<span className="text-muted-foreground">{t("From:")} </span>
						{from}
					</p>
					<p>
						<span className="text-muted-foreground">{t("To:")} </span>
						{to}
					</p>
					<p>
						<span className="text-muted-foreground">{t("Subject:")} </span>
						{preview?.subject ?? "…"}
					</p>
					<p className="text-muted-foreground">{preview?.preheader}</p>
				</div>
				{preview ? (
					<iframe
						// The iframe stands in for the reader's email app, so a transparent
						// page background shows that app's own light or dark background.
						className={`h-[min(560px,calc(100svh-20rem))] w-full border-0 ${colorScheme === "dark" ? "bg-[#1c1c1e]" : "bg-white"}`}
						key={colorScheme}
						sandbox=""
						srcDoc={preview.html}
						title={t("Email preview")}
					/>
				) : (
					<Skeleton className="h-[560px] w-full rounded-none" />
				)}
			</div>

			<div className="flex items-center gap-2 rounded-lg border border-border p-3">
				<Input
					aria-label={t("Send test email to")}
					onChange={(e) => setTestTo(e.target.value)}
					placeholder={toPlaceholder}
					type="email"
					value={state.testTo}
				/>
				<Button disabled={sending} onClick={onSendTest} variant="outline">
					{sending ? t("Sending…") : t("Send test email")}
				</Button>
			</div>
			<p className="text-subtle-foreground text-xs">
				{t(
					"Sends the current draft (unsaved changes included) using this template's sample data. {note}",
					{
						note:
							note ??
							t(
								"If SMTP isn't configured, it's logged on the server instead of delivered."
							),
					}
				)}
			</p>
		</div>
	);
}
