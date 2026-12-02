/**
 * Which workspaces an MCP connection may reach. The user picks them on the
 * OAuth consent screen; they're stored per (user, OAuth client) in
 * `oauth_workspace_grant`. No row, or a personal API token, means every
 * workspace the user belongs to.
 *
 * Every MCP tool takes a `formId` or a `workspaceId` (or is listed in
 * WORKSPACE_FREE_TOOLS), so one check before the tool runs covers all of
 * them. A tool with neither is refused for a limited connection: a new tool
 * that forgets this fails closed instead of leaking another workspace.
 */
import type { Database } from "@StryveForms/db";
import {
	form,
	oauthWorkspaceGrant,
	workspaceMember,
} from "@StryveForms/db/schema/forms";
import { TRPCError } from "@trpc/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

/** `null` = every workspace the user belongs to. */
export type WorkspaceScope = readonly string[] | null;

/** Tools that touch no single workspace (list_workspaces filters its own output). */
export const WORKSPACE_FREE_TOOLS: ReadonlySet<string> = new Set([
	"list_workspaces",
	"list_integration_types",
]);

export const MAX_GRANTED_WORKSPACES = 100;

export const workspaceGrantInput = z.object({
	clientId: z.string().min(1).max(255),
	/** `null` grants every workspace, including ones joined later. */
	workspaceIds: z
		.array(z.string().min(1))
		.min(1)
		.max(MAX_GRANTED_WORKSPACES)
		.nullable(),
});

export class WorkspaceScopeError extends Error {}

export async function getWorkspaceGrant(
	db: Database,
	userId: string,
	clientId: string
): Promise<WorkspaceScope> {
	const [row] = await db
		.select({ workspaceIds: oauthWorkspaceGrant.workspaceIds })
		.from(oauthWorkspaceGrant)
		.where(
			and(
				eq(oauthWorkspaceGrant.userId, userId),
				eq(oauthWorkspaceGrant.clientId, clientId)
			)
		)
		.limit(1);
	return row ? row.workspaceIds : null;
}

/**
 * Saves the consent screen's workspace choice for one OAuth client. Only
 * workspaces the user belongs to can be granted.
 */
export async function setWorkspaceGrant(
	db: Database,
	userId: string,
	input: z.infer<typeof workspaceGrantInput>
): Promise<{ workspaceIds: string[] | null }> {
	if (input.workspaceIds === null) {
		await db
			.delete(oauthWorkspaceGrant)
			.where(
				and(
					eq(oauthWorkspaceGrant.userId, userId),
					eq(oauthWorkspaceGrant.clientId, input.clientId)
				)
			);
		return { workspaceIds: null };
	}
	const wanted = [...new Set(input.workspaceIds)];
	const member = await db
		.select({ id: workspaceMember.workspaceId })
		.from(workspaceMember)
		.where(
			and(
				eq(workspaceMember.userId, userId),
				inArray(workspaceMember.workspaceId, wanted)
			)
		);
	if (member.length !== wanted.length) {
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "You can only grant access to workspaces you belong to.",
		});
	}
	await db
		.insert(oauthWorkspaceGrant)
		.values({ clientId: input.clientId, userId, workspaceIds: wanted })
		.onConflictDoUpdate({
			set: { updatedAt: new Date(), workspaceIds: wanted },
			target: [oauthWorkspaceGrant.userId, oauthWorkspaceGrant.clientId],
		});
	return { workspaceIds: wanted };
}

/** The ids a tool call names, read from its raw arguments. */
export function scopeTarget(args: unknown): {
	formId?: string;
	workspaceId?: string;
} {
	if (typeof args !== "object" || args === null) {
		return {};
	}
	const { formId, workspaceId } = args as Record<string, unknown>;
	return {
		...(typeof formId === "string" ? { formId } : {}),
		...(typeof workspaceId === "string" ? { workspaceId } : {}),
	};
}

const OUT_OF_SCOPE =
	"This connection was only given access to some of your workspaces, and this isn't one of them. Reconnect the app to change which workspaces it can use.";

/**
 * Throws WorkspaceScopeError when a limited connection calls a tool on a
 * workspace (or a form in a workspace) it wasn't granted. A form that
 * doesn't exist is left for the tool itself to report.
 */
export async function assertToolInScope(
	db: Database,
	scope: WorkspaceScope,
	toolName: string,
	args: unknown
): Promise<void> {
	if (scope === null || WORKSPACE_FREE_TOOLS.has(toolName)) {
		return;
	}
	const allowed = new Set(scope);
	const { formId, workspaceId } = scopeTarget(args);
	if (workspaceId !== undefined && !allowed.has(workspaceId)) {
		throw new WorkspaceScopeError(OUT_OF_SCOPE);
	}
	if (formId !== undefined) {
		const [row] = await db
			.select({ workspaceId: form.workspaceId })
			.from(form)
			.where(eq(form.id, formId))
			.limit(1);
		if (row && !allowed.has(row.workspaceId)) {
			throw new WorkspaceScopeError(OUT_OF_SCOPE);
		}
	}
	if (formId === undefined && workspaceId === undefined) {
		throw new WorkspaceScopeError(
			`${toolName} isn't available to a connection limited to some workspaces.`
		);
	}
}
