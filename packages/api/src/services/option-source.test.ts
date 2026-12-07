import { afterAll, afterEach, beforeAll, describe, expect, it } from "bun:test";

import {
	checkOptionSourceUrl,
	fetchOptionSource,
	guardedLookup,
	takeOptionFetchSlot,
} from "./option-source";

let server: ReturnType<typeof Bun.serve>;
let base = "";

beforeAll(() => {
	server = Bun.serve({
		port: 0,
		fetch(request) {
			const { pathname } = new URL(request.url);
			if (pathname === "/list") {
				return Response.json({ data: [{ name: "Dublin" }, { name: "Cork" }] });
			}
			if (pathname === "/hop") {
				return Response.redirect(`${base}/list`, 302);
			}
			if (pathname === "/loop") {
				return Response.redirect(`${base}/loop`, 302);
			}
			if (pathname === "/big") {
				return new Response("x\n".repeat(600_000), {
					headers: { "content-type": "text/plain" },
				});
			}
			if (pathname === "/page") {
				return new Response("<html></html>", {
					headers: { "content-type": "text/html" },
				});
			}
			return new Response("nope", { status: 404 });
		},
	});
	base = `http://127.0.0.1:${server.port}`;
});

afterAll(() => server.stop(true));

afterEach(() => {
	Reflect.deleteProperty(process.env, "ALLOW_PRIVATE_WEBHOOKS");
});

describe("checkOptionSourceUrl", () => {
	it("only allows https without credentials", () => {
		expect(() => checkOptionSourceUrl("http://example.com/a")).toThrow(
			"https://"
		);
		expect(() => checkOptionSourceUrl("ftp://example.com/a")).toThrow();
		expect(() => checkOptionSourceUrl("https://u:p@example.com/a")).toThrow(
			"password"
		);
		expect(() => checkOptionSourceUrl("not a url")).toThrow("valid URL");
		expect(checkOptionSourceUrl("https://example.com/a#x").toString()).toBe(
			"https://example.com/a"
		);
	});

	it("blocks private and local hosts", () => {
		for (const url of [
			"https://127.0.0.1/",
			"https://169.254.169.254/latest/meta-data",
			"https://10.0.0.5/",
			"https://[::1]/",
			"https://[::ffff:127.0.0.1]/",
			"https://localhost/",
			"https://api.localhost/",
		]) {
			expect(() => checkOptionSourceUrl(url)).toThrow("private");
		}
	});
});

describe("fetchOptionSource", () => {
	it("refuses a local server by default", async () => {
		await expect(fetchOptionSource({ url: `${base}/list` })).rejects.toThrow();
	});

	it("refuses, at connect time, a host name that resolves to a private address", async () => {
		const error = await new Promise<Error | null>((resolve) => {
			guardedLookup("localhost", { all: true }, (err) => resolve(err));
		});
		expect(error?.message).toContain("private");
	});

	it("fetches, follows redirects and parses when private hosts are allowed", async () => {
		process.env.ALLOW_PRIVATE_WEBHOOKS = "true";
		const result = await fetchOptionSource({ url: `${base}/hop` });
		expect(result.options.map((o) => o.name)).toEqual(["Dublin", "Cork"]);
	});

	it("stops at redirect loops, big bodies, web pages and errors", async () => {
		process.env.ALLOW_PRIVATE_WEBHOOKS = "true";
		await expect(fetchOptionSource({ url: `${base}/loop` })).rejects.toThrow(
			"too many"
		);
		await expect(fetchOptionSource({ url: `${base}/big` })).rejects.toThrow(
			"1 MB"
		);
		await expect(fetchOptionSource({ url: `${base}/page` })).rejects.toThrow(
			"JSON or plain text"
		);
		await expect(fetchOptionSource({ url: `${base}/missing` })).rejects.toThrow(
			"HTTP 404"
		);
	});
});

describe("takeOptionFetchSlot", () => {
	it("allows 20 fetches a minute per user", () => {
		const results = Array.from({ length: 21 }, () =>
			takeOptionFetchSlot("rate-test-user")
		);
		expect(results.slice(0, 20).every(Boolean)).toBe(true);
		expect(results[20]).toBe(false);
	});
});
