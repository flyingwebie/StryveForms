import { microsoftConnection } from "@StryveForms/db/schema/features";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { protectedProcedure, router } from "../index";
import { requireWorkspace } from "../lib/access";
import { newId } from "../lib/ids";
import { encryptApiKey } from "../services/ai/crypto";
import {
	forgetMicrosoftTokens,
	loadMicrosoftConnection,
	MicrosoftConnectionLostError,
	microsoftRedirectUri,
} from "../services/microsoft/connection";
import {
	findSites,
	listColumns,
	listLists,
	SharePointError,
	sharePointClient,
} from "../services/microsoft/sharepoint";
import { suggestMappings } from "../services/microsoft/values";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TENANT_DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

const workspaceInput = z.object({ workspaceId: z.string() });

/** Turns Microsoft errors into messages the settings/integration screens can show. */
async function microsoftCall<T>(call: () => Promise<T>): Promise<T> {
	try {
		return await call();
	} catch (error) {
		if (
			error instanceof MicrosoftConnectionLostError ||
			error instanceof SharePointError
		) {
			// biome-ignore lint/style/useErrorCause: TRPCError takes the cause in its options object
			throw new TRPCError({
				cause: error,
				code: "BAD_REQUEST",
				message: error.message,
			});
		}
		throw error;
	}
}

/** Workspace members who may set up integrations can browse SharePoint through the connection. */
async function requireIntegrationAccess(
	db: Parameters<typeof requireWorkspace>[0],
	workspaceId: string,
	userId: string
) {
	await requireWorkspace(
		db,
		workspaceId,
		userId,
		"edit",
		"manage_integrations"
	);
}

export const microsoftRouter = router({
	/** The connection's state, without any secret. */
	get: protectedProcedure
		.input(workspaceInput)
		.query(async ({ ctx, input }) => {
			await requireWorkspace(ctx.db, input.workspaceId, ctx.session.user.id);
			const row = await loadMicrosoftConnection(ctx.db, input.workspaceId);
			return {
				accountEmail: row?.accountEmail ?? null,
				accountName: row?.accountName ?? null,
				clientId: row?.clientId ?? "",
				clientSecretExpiresAt: row?.clientSecretExpiresAt ?? null,
				configured: Boolean(row),
				connectedAt: row?.connectedAt ?? null,
				lastError: row?.lastError ?? null,
				redirectUri: microsoftRedirectUri(ctx.services.config),
				status: row?.status ?? ("not_connected" as const),
				tenantId: row?.tenantId ?? "",
			};
		}),

	/**
	 * Saves the client's Entra app details. Pointing at a different app or
	 * tenant signs the old account out, since its token belongs to the old app.
	 */
	saveApp: protectedProcedure
		.input(
			z.object({
				clientId: z
					.string()
					.trim()
					.regex(GUID, "Paste the Application (client) ID"),
				/** Leave out to keep the saved secret. */
				clientSecret: z.string().trim().min(10).max(500).optional(),
				clientSecretExpiresAt: z.coerce.date().nullable().optional(),
				tenantId: z
					.string()
					.trim()
					.refine(
						(v) => GUID.test(v) || TENANT_DOMAIN.test(v),
						"Paste the Directory (tenant) ID"
					),
				workspaceId: z.string(),
			})
		)
		.mutation(async ({ ctx, input }) => {
			await requireWorkspace(
				ctx.db,
				input.workspaceId,
				ctx.session.user.id,
				"manage",
				"manage_workspace"
			);
			const existing = await loadMicrosoftConnection(ctx.db, input.workspaceId);
			const { signingSecret } = ctx.services.config;
			const encryptedClientSecret = input.clientSecret
				? encryptApiKey(signingSecret, input.clientSecret)
				: existing?.encryptedClientSecret;
			if (!encryptedClientSecret) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Paste the client secret's Value.",
				});
			}
			const values = {
				clientId: input.clientId,
				clientSecretExpiresAt: input.clientSecretExpiresAt ?? null,
				encryptedClientSecret,
				tenantId: input.tenantId,
			};
			if (!existing) {
				await ctx.db.insert(microsoftConnection).values({
					id: newId(),
					workspaceId: input.workspaceId,
					...values,
				});
				return { ok: true };
			}
			const appChanged =
				existing.clientId !== input.clientId ||
				existing.tenantId.toLowerCase() !== input.tenantId.toLowerCase();
			await ctx.db
				.update(microsoftConnection)
				.set({
					...values,
					// A new secret is a fresh start for the expiry reminder.
					...(input.clientSecret ? { expiryRemindedAt: null } : {}),
					...(appChanged
						? {
								accountEmail: null,
								accountName: null,
								encryptedRefreshToken: null,
								lastError: null,
								status: "not_connected" as const,
							}
						: {}),
				})
				.where(eq(microsoftConnection.id, existing.id));
			forgetMicrosoftTokens(existing.id);
			return { ok: true };
		}),

	/** Signs the Microsoft account out. The app details stay, for an easy reconnect. */
	disconnect: protectedProcedure
		.input(workspaceInput)
		.mutation(async ({ ctx, input }) => {
			await requireWorkspace(
				ctx.db,
				input.workspaceId,
				ctx.session.user.id,
				"manage",
				"manage_workspace"
			);
			const existing = await loadMicrosoftConnection(ctx.db, input.workspaceId);
			if (existing) {
				await ctx.db
					.update(microsoftConnection)
					.set({
						accountEmail: null,
						accountName: null,
						encryptedRefreshToken: null,
						lastError: null,
						status: "not_connected",
					})
					.where(eq(microsoftConnection.id, existing.id));
				forgetMicrosoftTokens(existing.id);
			}
			return { ok: true };
		}),

	/** Removes the app details and the sign-in altogether. */
	remove: protectedProcedure
		.input(workspaceInput)
		.mutation(async ({ ctx, input }) => {
			await requireWorkspace(
				ctx.db,
				input.workspaceId,
				ctx.session.user.id,
				"manage",
				"manage_workspace"
			);
			const existing = await loadMicrosoftConnection(ctx.db, input.workspaceId);
			if (existing) {
				await ctx.db
					.delete(microsoftConnection)
					.where(eq(microsoftConnection.id, existing.id));
				forgetMicrosoftTokens(existing.id);
			}
			return { ok: true };
		}),

	/** SharePoint sites matching a search, or the site a pasted URL points to. */
	sites: protectedProcedure
		.input(workspaceInput.extend({ query: z.string().max(500).default("") }))
		.query(async ({ ctx, input }) => {
			await requireIntegrationAccess(
				ctx.db,
				input.workspaceId,
				ctx.session.user.id
			);
			return await microsoftCall(() =>
				findSites(
					sharePointClient(ctx.db, ctx.services, input.workspaceId),
					input.query
				)
			);
		}),

	lists: protectedProcedure
		.input(workspaceInput.extend({ siteId: z.string().min(1).max(500) }))
		.query(async ({ ctx, input }) => {
			await requireIntegrationAccess(
				ctx.db,
				input.workspaceId,
				ctx.session.user.id
			);
			return await microsoftCall(() =>
				listLists(
					sharePointClient(ctx.db, ctx.services, input.workspaceId),
					input.siteId
				)
			);
		}),

	/** The list's writable columns, plus a suggested mapping from field names. */
	columns: protectedProcedure
		.input(
			workspaceInput.extend({
				fields: z
					.array(z.object({ id: z.string(), name: z.string() }))
					.max(500)
					.default([]),
				listId: z.string().min(1).max(100),
				siteId: z.string().min(1).max(500),
			})
		)
		.query(async ({ ctx, input }) => {
			await requireIntegrationAccess(
				ctx.db,
				input.workspaceId,
				ctx.session.user.id
			);
			const columns = await microsoftCall(() =>
				listColumns(
					sharePointClient(ctx.db, ctx.services, input.workspaceId),
					input.siteId,
					input.listId,
					{ fresh: true }
				)
			);
			return { columns, suggested: suggestMappings(columns, input.fields) };
		}),
});
