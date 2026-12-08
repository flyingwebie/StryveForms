/** @jsxImportSource react */
import {
	type ChatElement,
	parseChatHtml,
} from "@StryveForms/forms/chat-markup";
import { Text } from "@react-email/components";
import { Fragment, type ReactNode } from "react";

/** A body saved by the rich text editor starts with a tag; older bodies are plain text. */
const LOOKS_LIKE_HTML = /^\s*</;

export function isRichText(value: string): boolean {
	return LOOKS_LIKE_HTML.test(value);
}

/**
 * Rich text as React elements: bold, italic, underline, strike, links, line
 * breaks and lists. It goes through `parseChatHtml`, which keeps only those
 * tags, so nothing is ever injected as raw HTML.
 */
export function chatNodes(element: ChatElement, path = "n"): ReactNode[] {
	return element.children.map((child, index) => {
		const key = `${path}.${index}`;
		if (typeof child === "string") {
			return <Fragment key={key}>{child}</Fragment>;
		}
		const inner = chatNodes(child, key);
		switch (child.tag) {
			case "bold":
				return <strong key={key}>{inner}</strong>;
			case "italic":
				return <em key={key}>{inner}</em>;
			case "underline":
				return <u key={key}>{inner}</u>;
			case "strike":
				return <s key={key}>{inner}</s>;
			case "link":
				return (
					<a href={child.href} key={key} style={{ color: "inherit" }}>
						{inner}
					</a>
				);
			case "br":
				return <br key={key} />;
			case "li":
				return (
					<Fragment key={key}>
						{"• "}
						{inner}
						<br />
					</Fragment>
				);
			case "p":
				return (
					<Fragment key={key}>
						{inner}
						{index < element.children.length - 1 ? <br /> : null}
					</Fragment>
				);
			default:
				return <Fragment key={key}>{inner}</Fragment>;
		}
	});
}

/** Footer text: one block, paragraphs separated by line breaks. */
export function inlineRichText(html: string): ReactNode[] {
	return chatNodes(parseChatHtml(html));
}

/** True when a rich text value has no visible text (e.g. an empty `<p></p>`). */
export function isBlankRichText(html: string): boolean {
	const text = (node: ChatElement): string =>
		node.children
			.map((child) => (typeof child === "string" ? child : text(child)))
			.join("");
	return text(parseChatHtml(html)).trim().length === 0;
}

/**
 * A rich text body: every top-level paragraph or list becomes its own
 * `<Text>` block, styled by the caller.
 */
export function RichTextBlocks({
	className,
	html,
	style,
}: {
	className?: string;
	html: string;
	style: React.CSSProperties;
}) {
	const root = parseChatHtml(html);
	const blocks = root.children.filter(
		(child) => typeof child !== "string" || child.trim().length > 0
	);
	return (
		<>
			{blocks.map((block, index) => {
				const key = `b.${index}`;
				const content =
					typeof block === "string"
						? block
						: chatNodes({ children: [block], tag: "root" }, key);
				return (
					<Text className={className} key={key} style={style}>
						{content}
					</Text>
				);
			})}
		</>
	);
}
