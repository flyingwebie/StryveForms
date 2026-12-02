import { describe, expect, test } from "bun:test";

import { pickEmailSettings } from "../routers/workspace-email";
import {
	applyWorkspaceEmailBranding,
	WORKSPACE_EMAIL_DESIGN_KEY,
	workspaceEmailDesign,
} from "./instance";

const APP = "https://forms.example.com";
const instance = {
	accentColor: "#EA580C",
	appName: "FWS",
	logoDarkUrl: "https://forms.example.com/square-mark.png",
	logoUrl: "https://forms.example.com/wordmark.png",
};

describe("applyWorkspaceEmailBranding", () => {
	test("a workspace with no brand or design keeps the instance's branding", () => {
		expect(
			applyWorkspaceEmailBranding(instance, { brand: {}, settings: {} }, APP)
		).toEqual(instance);
	});

	test("a workspace logo also replaces the instance's dark-mode logo", () => {
		const branding = applyWorkspaceEmailBranding(
			instance,
			{
				brand: { color: "#111111", logoPicture: "/files/ws.png" },
				settings: {},
			},
			APP
		);
		expect(branding.accentColor).toBe("#111111");
		expect(branding.logoUrl).toBe("https://forms.example.com/files/ws.png");
		expect(branding.logoDarkUrl).toBeNull();
	});

	test("the workspace's own email design wins over everything", () => {
		const branding = applyWorkspaceEmailBranding(
			instance,
			{
				brand: { color: "#111111" },
				settings: {
					[WORKSPACE_EMAIL_DESIGN_KEY]: {
						accentColor: "#22C55E",
						logoDarkUrl: null,
						logoUrl: "/files/design.png",
					},
				},
			},
			APP
		);
		expect(branding.accentColor).toBe("#22C55E");
		expect(branding.logoUrl).toBe("https://forms.example.com/files/design.png");
		expect(branding.logoDarkUrl).toBeNull();
		expect(branding.appName).toBe("FWS");
	});
});

describe("workspaceEmailDesign", () => {
	test("missing or null means follow the instance", () => {
		expect(workspaceEmailDesign({})).toBeNull();
		expect(
			workspaceEmailDesign({ [WORKSPACE_EMAIL_DESIGN_KEY]: null })
		).toBeNull();
		expect(workspaceEmailDesign(null)).toBeNull();
	});
});

describe("pickEmailSettings", () => {
	test("keeps design fields, drops the rest, fills defaults", () => {
		const picked = pickEmailSettings({
			...instance,
			appUrl: APP,
		} as Parameters<typeof pickEmailSettings>[0]);
		expect(picked.accentColor).toBe("#EA580C");
		expect(picked.logoUrl).toBe(instance.logoUrl);
		expect("appName" in picked).toBe(false);
		expect(picked.logoWidth).toBe(140);
	});
});
