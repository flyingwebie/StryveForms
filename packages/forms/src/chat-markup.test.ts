import { describe, expect, test } from "bun:test";

import { chatLink, parseChatHtml, renderChat } from "./chat-markup";

const RICH =
	'<p><strong>Hi </strong><em>there</em> <u>u</u> <s>s</s> <code>a`b</code></p><ul><li><p>one</p></li><li><p>two</p></li></ul><p><a href="https://x.io/a_(b)">link</a></p>';
const tree = parseChatHtml(RICH);

describe("renderChat", () => {
	test("Telegram MarkdownV2", () => {
		expect(renderChat(tree, "telegram-markdown")).toBe(
			"*Hi* _there_ __u__ ~s~ `a\\`b`\n• one\n• two\n[link](https://x.io/a_(b\\))"
		);
	});

	test("Telegram HTML", () => {
		expect(renderChat(tree, "telegram-html")).toBe(
			'<b>Hi</b> <i>there</i> <u>u</u> <s>s</s> <code>a`b</code>\n• one\n• two\n<a href="https://x.io/a_(b)">link</a>'
		);
	});

	test("Slack, which has no underline", () => {
		expect(renderChat(tree, "slack")).toBe(
			"*Hi* _there_ u ~s~ `aʼb`\n• one\n• two\n<https://x.io/a_(b)|link>"
		);
	});

	test("plain text keeps the words and the address", () => {
		expect(renderChat(tree, "plain")).toBe(
			"Hi there u s a`b\n• one\n• two\nlink (https://x.io/a_(b))"
		);
	});

	test("answers can't add formatting, mentions or tags", () => {
		const answer = parseChatHtml(
			"<p>*x* _y_ @everyone &lt;!channel&gt; &lt;b&gt;</p>"
		);
		expect(renderChat(answer, "telegram-markdown")).toBe(
			"\\*x\\* \\_y\\_ @everyone <\\!channel\\> <b\\>"
		);
		expect(renderChat(answer, "slack")).toContain("&lt;!channel&gt;");
		expect(renderChat(answer, "discord")).not.toContain("@everyone");
		expect(renderChat(answer, "telegram-html")).toContain("&lt;b&gt;");
	});

	test("marks are applied per line", () => {
		const lines = parseChatHtml("<p><strong>a<br>b</strong></p>");
		expect(renderChat(lines, "slack")).toBe("*a*\n*b*");
	});

	test("nested italic and underline stay unambiguous", () => {
		expect(
			renderChat(parseChatHtml("<em><u>x</u></em>"), "telegram-markdown")
		).toBe("_**__x__**_");
	});

	test("unsafe links become text; stray < is kept", () => {
		expect(
			renderChat(
				parseChatHtml('<a href="javascript:alert(1)">x</a> a < b'),
				"telegram-html"
			)
		).toBe("x a &lt; b");
	});

	test("chatLink escapes its address", () => {
		expect(chatLink("Open", "https://x.io/?a=1&b=2", "telegram-html")).toBe(
			'<a href="https://x.io/?a=1&amp;b=2">Open</a>'
		);
	});
});
