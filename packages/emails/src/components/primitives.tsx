/** @jsxImportSource react */
import { Button, Heading, Section, Text } from "@react-email/components";
import type { ReactNode } from "react";

import { useEmailTheme } from "./theme";

/** Splits a plain-text body override into paragraphs on a blank line. */
const PARAGRAPH_BREAK = /\n{2,}/;
/** A paragraph that is only whitespace, dropped before rendering. */
const BLANK_PARAGRAPH = /^\s*$/;

export function EmailHeading({ children }: { children: ReactNode }) {
	const theme = useEmailTheme();
	return (
		<Heading
			as="h1"
			className="sf-heading"
			style={{
				color: theme.headingColor,
				fontFamily: theme.fontStack,
				fontSize: "22px",
				margin: "0 0 16px",
			}}
		>
			{children}
		</Heading>
	);
}

export function Paragraph({ children }: { children: ReactNode }) {
	const theme = useEmailTheme();
	return (
		<Text
			className="sf-text"
			style={{
				color: theme.textColor,
				fontFamily: theme.fontStack,
				fontSize: "15px",
				lineHeight: "24px",
				margin: "0 0 16px",
			}}
		>
			{children}
		</Text>
	);
}

export function ActionButton({
	children,
	href,
}: {
	children: ReactNode;
	href: string;
}) {
	const theme = useEmailTheme();
	const filled = theme.buttonStyle !== "outline";
	return (
		<Section style={{ margin: "24px 0" }}>
			<Button
				className={filled ? "sf-btn-fill" : "sf-btn-outline"}
				href={href}
				style={{
					backgroundColor: filled ? theme.accentColor : "transparent",
					border: filled ? "none" : `2px solid ${theme.accentColor}`,
					borderRadius: theme.buttonRadius,
					color: filled ? "#ffffff" : theme.accentColor,
					display: "inline-block",
					fontFamily: theme.fontStack,
					fontSize: "15px",
					fontWeight: 600,
					padding: filled ? "12px 20px" : "10px 18px",
					textDecoration: "none",
				}}
			>
				{children}
			</Button>
		</Section>
	);
}

export function Panel({ children }: { children: ReactNode }) {
	const theme = useEmailTheme();
	return (
		<Section
			className="sf-panel"
			style={{
				backgroundColor: theme.panelColor,
				borderRadius: theme.buttonRadius,
				margin: "0 0 16px",
				padding: "12px 16px",
			}}
		>
			<Text
				className="sf-text"
				style={{
					color: theme.textColor,
					fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
					fontSize: "13px",
					margin: 0,
					whiteSpace: "pre-wrap",
					wordBreak: "break-all",
				}}
			>
				{children}
			</Text>
		</Section>
	);
}

/**
 * Renders a resolved `body` content override as safe inline paragraphs: a
 * blank line starts a new paragraph, a single line break becomes `<br />`.
 * The text is never interpreted as HTML — it only ever reaches this
 * component already resolved by `resolveTemplateContent` (template-content.ts),
 * so an admin's plain-text copy can't inject markup into the email.
 */
export function PlainTextBody({ text }: { text: string }) {
	const theme = useEmailTheme();
	const paragraphs = text
		.split(PARAGRAPH_BREAK)
		.map((p) => p.trim())
		.filter((p) => !BLANK_PARAGRAPH.test(p));
	return (
		<>
			{paragraphs.map((paragraph) => (
				<Text
					className="sf-text"
					key={paragraph}
					style={{
						color: theme.textColor,
						fontFamily: theme.fontStack,
						fontSize: "15px",
						lineHeight: "24px",
						margin: "0 0 16px",
						// A manual `\n` inside one paragraph becomes a line break; the
						// text itself is never interpreted as HTML.
						whiteSpace: "pre-wrap",
					}}
				>
					{paragraph}
				</Text>
			))}
		</>
	);
}

/** Renders HTML that has already been sanitised on the server. */
export function RawHtml({ html }: { html: string }) {
	const theme = useEmailTheme();
	return (
		<div
			className="sf-text"
			// biome-ignore lint/security/noDangerouslySetInnerHtml: callers pass sanitised HTML only
			dangerouslySetInnerHTML={{ __html: html }}
			style={{ color: theme.textColor, fontFamily: theme.fontStack }}
		/>
	);
}
