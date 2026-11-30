/**
 * Turns a TipTap message into the markup a chat app understands. The message
 * is parsed into a small tree (only what chat apps can show) and rendered per
 * app. Text is always escaped for the target, so an answer can never add
 * formatting, links or mentions of its own.
 */
import { decodeEntities } from "./mentions";

export type ChatTag =
	| "blockquote"
	| "bold"
	| "br"
	| "code"
	| "italic"
	| "li"
	| "link"
	| "ol"
	| "p"
	| "pre"
	| "root"
	| "strike"
	| "ul"
	| "underline";

export interface ChatElement {
	children: ChatNode[];
	href?: string;
	tag: ChatTag;
}
export type ChatNode = ChatElement | string;

export const CHAT_FORMATS = [
	"discord",
	"plain",
	"slack",
	"telegram-html",
	"telegram-markdown",
] as const;
export type ChatFormat = (typeof CHAT_FORMATS)[number];

const TOKEN = /<(\/?)([a-z][a-z0-9]*)\b([^>]*)>|[^<]+|</gi;
const HREF = /\bhref=(["'])(.*?)\1/i;
const SAFE_URL = /^(https?:|mailto:|tel:)/i;
const EDGE_SPACE = /^(\s*)([\s\S]*?)(\s*)$/;
const BLANK_LINES = /\n{3,}/g;
const TRAILING_NEWLINES = /\n+$/;
const MARKDOWN_V2 = /([_*[\]()~`>#+\-=|{}.!\\])/g;
const DISCORD_SPECIAL = /([\\*_~`>|[\]()#])/g;

const TAGS: Record<string, ChatTag> = {
	a: "link",
	b: "bold",
	blockquote: "blockquote",
	br: "br",
	code: "code",
	del: "strike",
	div: "p",
	em: "italic",
	h1: "p",
	h2: "p",
	h3: "p",
	h4: "p",
	i: "italic",
	li: "li",
	ol: "ol",
	p: "p",
	pre: "pre",
	s: "strike",
	strong: "bold",
	u: "underline",
	ul: "ul",
};
const BLOCKS = new Set<ChatTag>(["blockquote", "li", "ol", "p", "pre", "ul"]);

function openElement(tag: ChatTag, attributes: string): ChatElement {
	const href = tag === "link" ? attributes.match(HREF)?.[2] : undefined;
	const url = href ? decodeEntities(href).trim() : "";
	return SAFE_URL.test(url)
		? { children: [], href: url, tag }
		: { children: [], tag };
}

/** Parses TipTap HTML, dropping anything chat apps can't show but keeping its text. */
export function parseChatHtml(html: string): ChatElement {
	const root: ChatElement = { children: [], tag: "root" };
	const stack: ChatElement[] = [root];
	for (const [raw, closing, name, attributes] of html.matchAll(TOKEN)) {
		const parent = stack.at(-1) ?? root;
		if (name === undefined) {
			parent.children.push(decodeEntities(raw));
			continue;
		}
		const tag = TAGS[name.toLowerCase()];
		if (!tag) {
			continue;
		}
		if (closing) {
			const at = stack.map((open) => open.tag).lastIndexOf(tag);
			if (at > 0) {
				stack.length = at;
			}
			continue;
		}
		const element = openElement(tag, attributes ?? "");
		parent.children.push(element);
		if (tag !== "br") {
			stack.push(element);
		}
	}
	return root;
}

function rawText(node: ChatNode): string {
	if (typeof node === "string") {
		return node;
	}
	return node.tag === "br" ? "\n" : node.children.map(rawText).join("");
}

/** Applies a mark line by line, outside any edge spaces: `** x **` isn't bold anywhere. */
function wrapLines(text: string, wrap: (line: string) => string): string {
	return text
		.split("\n")
		.map((line) => {
			const [, before = "", core = "", after = ""] =
				EDGE_SPACE.exec(line) ?? [];
			return core ? `${before}${wrap(core)}${after}` : line;
		})
		.join("\n");
}

const escapeXml = (text: string): string =>
	text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttribute = (text: string): string =>
	escapeXml(text).replace(/"/g, "&quot;");
const around =
	(mark: string) =>
	(line: string): string =>
		`${mark}${line}${mark}`;
const prefixLines = (text: string, prefix: string): string =>
	text
		.split("\n")
		.map((line) => `${prefix}${line}`)
		.join("\n");
/** `_` next to `__` is ambiguous in MarkdownV2; an empty bold keeps them apart. */
const apart = (line: string): string =>
	`${line.startsWith("_") ? "**" : ""}${line}${line.endsWith("_") ? "**" : ""}`;

interface Renderer {
	blockquote: (text: string) => string;
	code: (raw: string) => string;
	escape: (text: string) => string;
	link: (text: string, url: string) => string;
	marks: Partial<Record<ChatTag, (line: string) => string>>;
	pre: (raw: string) => string;
}

const escapeCodeV2 = (raw: string): string => raw.replace(/([`\\])/g, "\\$1");
/** Markdown without escapes inside code: a backtick would end the code early. */
const escapeTicks = (raw: string): string => raw.replace(/`/g, "ʼ");
const escapeDiscordText = (text: string): string =>
	text.replace(DISCORD_SPECIAL, "\\$1").replace(/@/g, "@\u200b");

const RENDERERS: Record<ChatFormat, Renderer> = {
	discord: {
		blockquote: (text) => prefixLines(text, "> "),
		code: (raw) => wrapLines(escapeTicks(raw), around("`")),
		escape: escapeDiscordText,
		link: (text, url) =>
			`[${text}](${url.replace(/[()\s]/g, encodeURIComponent)})`,
		marks: {
			bold: around("**"),
			italic: around("*"),
			strike: around("~~"),
			underline: around("__"),
		},
		pre: (raw) => `\`\`\`\n${escapeTicks(raw)}\n\`\`\``,
	},
	plain: {
		blockquote: (text) => text,
		code: (raw) => raw,
		escape: (text) => text,
		link: (text, url) => (text === url ? url : `${text} (${url})`),
		marks: {},
		pre: (raw) => raw,
	},
	slack: {
		blockquote: (text) => prefixLines(text, "> "),
		code: (raw) => wrapLines(escapeXml(escapeTicks(raw)), around("`")),
		escape: escapeXml,
		link: (text, url) =>
			`<${escapeXml(url).replace(/\|/g, "%7C")}|${text.replace(/[|\n]/g, " ")}>`,
		// Slack has no underline.
		marks: { bold: around("*"), italic: around("_"), strike: around("~") },
		pre: (raw) => `\`\`\`\n${escapeXml(escapeTicks(raw))}\n\`\`\``,
	},
	"telegram-html": {
		blockquote: (text) => `<blockquote>${text}</blockquote>`,
		code: (raw) => `<code>${escapeXml(raw)}</code>`,
		escape: escapeXml,
		link: (text, url) => `<a href="${escapeAttribute(url)}">${text}</a>`,
		marks: {
			bold: (line) => `<b>${line}</b>`,
			italic: (line) => `<i>${line}</i>`,
			strike: (line) => `<s>${line}</s>`,
			underline: (line) => `<u>${line}</u>`,
		},
		pre: (raw) => `<pre>${escapeXml(raw)}</pre>`,
	},
	"telegram-markdown": {
		blockquote: (text) => prefixLines(text, ">"),
		code: (raw) => `\`${escapeCodeV2(raw)}\``,
		escape: (text) => text.replace(MARKDOWN_V2, "\\$1"),
		link: (text, url) => `[${text}](${url.replace(/([)\\])/g, "\\$1")})`,
		marks: {
			bold: around("*"),
			italic: (line) => `_${apart(line)}_`,
			strike: around("~"),
			underline: (line) => `__${apart(line)}__`,
		},
		pre: (raw) => `\`\`\`\n${escapeCodeV2(raw)}\n\`\`\``,
	},
};

function renderList(element: ChatElement, r: Renderer): string {
	let number = 0;
	return element.children
		.filter((child) => typeof child !== "string")
		.map((item) => {
			number += 1;
			const bullet = element.tag === "ol" ? `${r.escape(`${number}.`)} ` : "• ";
			const [first = "", ...rest] = renderChildren(item, r).split("\n");
			return [`${bullet}${first}`, ...rest.map((line) => `  ${line}`)].join(
				"\n"
			);
		})
		.join("\n");
}

function renderElement(element: ChatElement, r: Renderer): string {
	switch (element.tag) {
		case "br":
			return "\n";
		case "code":
			return r.code(rawText(element));
		case "pre":
			return r.pre(rawText(element).replace(TRAILING_NEWLINES, ""));
		case "ol":
		case "ul":
			return renderList(element, r);
		case "blockquote":
			return r.blockquote(renderChildren(element, r));
		case "link": {
			const text = renderChildren(element, r);
			return element.href && text ? r.link(text, element.href) : text;
		}
		default: {
			const text = renderChildren(element, r);
			const mark = r.marks[element.tag];
			return mark ? wrapLines(text, mark) : text;
		}
	}
}

function renderChildren(element: ChatElement, r: Renderer): string {
	let out = "";
	let afterBlock = false;
	for (const child of element.children) {
		const isBlock = typeof child !== "string" && BLOCKS.has(child.tag);
		if (out && (isBlock || afterBlock)) {
			out += "\n";
		}
		out +=
			typeof child === "string" ? r.escape(child) : renderElement(child, r);
		afterBlock = isBlock;
	}
	return out;
}

/** Renders a parsed message for one chat app. */
export function renderChat(root: ChatElement, format: ChatFormat): string {
	return renderChildren(root, RENDERERS[format])
		.replace(BLANK_LINES, "\n\n")
		.trim();
}

/** Escapes plain text (an answer, a label) for one chat app. */
export function escapeChat(text: string, format: ChatFormat): string {
	return RENDERERS[format].escape(text);
}

/** A link in one chat app's markup. */
export function chatLink(
	label: string,
	url: string,
	format: ChatFormat
): string {
	const r = RENDERERS[format];
	return r.link(r.escape(label), url);
}
