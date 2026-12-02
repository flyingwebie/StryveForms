import { describe, expect, test } from "bun:test";

import type { AppConfig } from "../context";
import {
	browserCaptchaWarning,
	hasEnforceableCaptcha,
	invalidOrigins,
	websiteAccessChanges,
	websiteEndpoint,
	websiteSummary,
} from "./website-access";

const config = {
	appUrl: "https://forms.example.com",
	captcha: { turnstileSecret: "secret" },
	serverUrl: "https://forms.example.com",
} as AppConfig;

const row = {
	allowedOrigins: ["https://example.com"],
	captchaProvider: "turnstile",
	customDomain: null,
	lockFieldIds: true,
	slug: "contact-ab12",
	submitKeyHash: "abc",
	submitKeyHint: "WXYZ",
	useCaptcha: true,
	websiteAccess: "browser" as "off" | "server" | "browser",
};

describe("websiteAccessChanges", () => {
	test("accepts the three access modes and rejects others", () => {
		for (const access of ["off", "server", "browser"]) {
			expect(websiteAccessChanges.safeParse({ access }).success).toBe(true);
		}
		expect(websiteAccessChanges.safeParse({ access: "public" }).success).toBe(
			false
		);
	});

	test("caps the origin list", () => {
		const many = Array.from({ length: 21 }, (_, i) => `https://s${i}.com`);
		expect(
			websiteAccessChanges.safeParse({ allowedOrigins: many }).success
		).toBe(false);
	});
});

describe("invalidOrigins", () => {
	test("keeps only entries that aren't web origins", () => {
		expect(
			invalidOrigins([
				"example.com",
				"https://*.example.com",
				"ftp://example.com",
				"*.com",
			])
		).toEqual(["ftp://example.com", "*.com"]);
	});
});

describe("captcha enforcement", () => {
	test("needs the captcha on and keys for its provider", () => {
		expect(hasEnforceableCaptcha(config, row)).toBe(true);
		expect(hasEnforceableCaptcha(config, { ...row, useCaptcha: false })).toBe(
			false
		);
		expect(
			hasEnforceableCaptcha(config, { ...row, captchaProvider: "hcaptcha" })
		).toBe(false);
	});

	test("warns only for browser access without an enforceable captcha", () => {
		expect(browserCaptchaWarning(config, row)).toBeNull();
		expect(
			browserCaptchaWarning(config, {
				...row,
				useCaptcha: false,
				websiteAccess: "server",
			})
		).toBeNull();
		expect(
			browserCaptchaWarning(config, { ...row, useCaptcha: false })
		).toContain("useCaptcha");
		expect(
			browserCaptchaWarning(config, { ...row, captchaProvider: "recaptcha" })
		).toContain("no recaptcha keys");
	});
});

describe("websiteSummary", () => {
	test("describes the settings without the key itself", () => {
		const summary = websiteSummary(config, row);
		expect(summary).toEqual({
			access: "browser",
			allowedOrigins: ["https://example.com"],
			captchaEnforceable: true,
			captchaProvider: "turnstile",
			endpoint: {
				method: "POST",
				url: "https://forms.example.com/api/v1/forms/contact-ab12/submissions",
			},
			hasSubmitKey: true,
			lockFieldIds: true,
			submitKeyHint: "WXYZ",
			useCaptcha: true,
		});
		expect(JSON.stringify(summary)).not.toContain("abc");
	});

	test("the endpoint follows a custom domain, like the share link", () => {
		expect(
			websiteEndpoint(config, { customDomain: "forms.acme.ie", slug: "x" })
		).toBe("https://forms.acme.ie/api/v1/forms/x/submissions");
	});
});
