import { describe, expect, test } from "bun:test";

import {
	acceptedScopes,
	asksForWrite,
	grantedWorkspaces,
} from "./oauth-consent";

const requested = [
	"openid",
	"profile",
	"offline_access",
	"mcp:read",
	"mcp:write",
];

describe("acceptedScopes", () => {
	test("read only drops mcp:write and keeps the rest", () => {
		expect(acceptedScopes(requested, "read")).toEqual([
			"openid",
			"profile",
			"offline_access",
			"mcp:read",
		]);
	});

	test("read & write keeps everything that was asked for", () => {
		expect(acceptedScopes(requested, "write")).toEqual(requested);
	});

	test("never adds a scope the app didn't ask for", () => {
		expect(acceptedScopes(["mcp:read"], "write")).toEqual(["mcp:read"]);
	});
});

describe("asksForWrite", () => {
	test("only when mcp:write was requested", () => {
		expect(asksForWrite(requested)).toBe(true);
		expect(asksForWrite(["openid", "mcp:read"])).toBe(false);
	});
});

describe("grantedWorkspaces", () => {
	test("all workspaces is saved as null", () => {
		expect(grantedWorkspaces("all", ["w1"])).toBeNull();
	});

	test("some workspaces needs at least one ticked", () => {
		expect(grantedWorkspaces("some", ["w1", "w2"])).toEqual(["w1", "w2"]);
		expect(grantedWorkspaces("some", [])).toBe("none");
	});
});
