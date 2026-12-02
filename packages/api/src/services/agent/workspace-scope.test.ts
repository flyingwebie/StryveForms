import type { Database } from "@StryveForms/db";
import { describe, expect, test } from "bun:test";
import type { z } from "zod";

import type { Services } from "../../context";
import { buildMcpServerFactory } from "./mcp-server";
import {
	assertToolInScope,
	scopeTarget,
	WORKSPACE_FREE_TOOLS,
	WorkspaceScopeError,
	workspaceGrantInput,
} from "./workspace-scope";

/** A query-builder stand-in: every call chains, and awaiting it yields `rows`. */
function fakeDb(rows: unknown[]): Database {
	const chain: Record<string, unknown> = {};
	const handler: ProxyHandler<object> = {
		get(_target, prop) {
			if (prop === "then") {
				return (resolve: (value: unknown) => void) => resolve(rows);
			}
			return () => proxy;
		},
	};
	const proxy = new Proxy(chain, handler);
	return proxy as unknown as Database;
}

const noDb = fakeDb([]);

describe("scopeTarget", () => {
	test("reads formId and workspaceId, ignoring other shapes", () => {
		expect(scopeTarget({ formId: "f", other: 1 })).toEqual({ formId: "f" });
		expect(scopeTarget({ workspaceId: "w" })).toEqual({ workspaceId: "w" });
		expect(scopeTarget({ formId: 3 })).toEqual({});
		expect(scopeTarget(null)).toEqual({});
	});
});

describe("assertToolInScope", () => {
	test("an unlimited connection can call anything", async () => {
		await expect(
			assertToolInScope(noDb, null, "list_forms", { workspaceId: "other" })
		).resolves.toBeUndefined();
	});

	test("a granted workspace passes, another is refused", async () => {
		await expect(
			assertToolInScope(noDb, ["w1"], "list_forms", { workspaceId: "w1" })
		).resolves.toBeUndefined();
		await expect(
			assertToolInScope(noDb, ["w1"], "list_forms", { workspaceId: "w2" })
		).rejects.toBeInstanceOf(WorkspaceScopeError);
	});

	test("a form is checked by the workspace it lives in", async () => {
		await expect(
			assertToolInScope(fakeDb([{ workspaceId: "w1" }]), ["w1"], "get_form", {
				formId: "f",
			})
		).resolves.toBeUndefined();
		await expect(
			assertToolInScope(fakeDb([{ workspaceId: "w2" }]), ["w1"], "get_form", {
				formId: "f",
			})
		).rejects.toThrow("isn't one of them");
	});

	test("a missing form is left for the tool to report", async () => {
		await expect(
			assertToolInScope(noDb, ["w1"], "get_form", { formId: "nope" })
		).resolves.toBeUndefined();
	});

	test("workspace-free tools pass; any other tool without ids fails closed", async () => {
		await expect(
			assertToolInScope(noDb, ["w1"], "list_workspaces", {})
		).resolves.toBeUndefined();
		await expect(
			assertToolInScope(noDb, ["w1"], "some_new_tool", {})
		).rejects.toThrow("isn't available");
	});
});

describe("workspaceGrantInput", () => {
	test("null means all; a list needs at least one id", () => {
		expect(
			workspaceGrantInput.safeParse({ clientId: "c", workspaceIds: null })
				.success
		).toBe(true);
		expect(
			workspaceGrantInput.safeParse({ clientId: "c", workspaceIds: [] }).success
		).toBe(false);
		expect(
			workspaceGrantInput.safeParse({ clientId: "c", workspaceIds: ["w"] })
				.success
		).toBe(true);
	});
});

describe("every MCP tool can be scoped to a workspace", () => {
	test("each tool takes a formId or workspaceId, or is workspace-free", async () => {
		const factory = buildMcpServerFactory({
			db: fakeDb([{ agentSettings: {} }]),
			services: {} as Services,
		});
		const server = await factory();
		const tools = (
			server as unknown as {
				_registeredTools: Record<string, { inputSchema?: z.ZodObject }>;
			}
		)._registeredTools;
		const names = Object.keys(tools);
		expect(names.length).toBeGreaterThan(20);
		for (const name of names) {
			if (WORKSPACE_FREE_TOOLS.has(name)) {
				continue;
			}
			const shape = tools[name]?.inputSchema?.shape ?? {};
			expect({
				name,
				scoped: "formId" in shape || "workspaceId" in shape,
			}).toEqual({ name, scoped: true });
		}
	});
});
