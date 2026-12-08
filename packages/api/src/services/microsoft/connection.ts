/**
 * A workspace's Microsoft 365 connection: the client's own Entra app
 * (tenant ID, client ID, client secret) plus a delegated sign-in whose
 * refresh token lets the server write to SharePoint on every submission.
 *
 * When Microsoft refuses the refresh token or the secret for good (secret
 * expired, password changed, account removed, permission revoked), the
 * connection is marked "needs_reconnect" and the workspace's admins are
 * emailed once. Temporary outages don't count.
 */

import type { Database } from "@StryveForms/db";
import { user } from "@StryveForms/db/schema/auth";
import { microsoftConnection } from "@StryveForms/db/schema/features";
import { workspace, workspaceMember } from "@StryveForms/db/schema/forms";
import { emails } from "@StryveForms/emails/messages";
import { microsoftConnectionSubject } from "@StryveForms/emails/templates/microsoft-connection";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNull, lt, lte, or } from "drizzle-orm";

import type { AppConfig, Services } from "../../context";
import { decryptApiKey, encryptApiKey } from "../ai/crypto";
import { emailBranding } from "../instance";
import { workspaceSendIdentity } from "../mail";

export type MicrosoftConnectionRow = typeof microsoftConnection.$inferSelect;

const LOGIN_URL = "https://login.microsoftonline.com";
export const GRAPH_SCOPE = "https://graph.microsoft.com/.default";
/** `.default` asks for every permission configured on the client's app registration. */
const SIGN_IN_SCOPES = `openid profile email offline_access ${GRAPH_SCOPE}`;
const PENDING_SIGN_IN_MS = 15 * 60 * 1000;
/** Refresh at least this often so an unused refresh token doesn't lapse (they expire after 90 idle days). */
const KEEPALIVE_MS = 3 * 86_400_000;
const SECRET_REMINDER_DAYS = 14;
const SECRET_REMINDER_REPEAT_MS = 7 * 86_400_000;
const DAY_MS = 86_400_000;
const TRAILING_SLASH = /\/$/;

/** Token errors that won't fix themselves: someone has to reconnect or fix the app. */
const PERMANENT_TOKEN_ERRORS = new Set([
	"consent_required",
	"interaction_required",
	"invalid_client",
	"invalid_grant",
	"invalid_request",
	"invalid_scope",
	"unauthorized_client",
]);

/** The workspace's SharePoint connection can't be used until someone reconnects it. */
export class MicrosoftConnectionLostError extends Error {
	constructor(message: string, options?: { cause?: unknown }) {
		super(message, options);
		this.name = "MicrosoftConnectionLostError";
	}
}

class MicrosoftTokenError extends Error {
	readonly code: string;
	readonly permanent: boolean;
	constructor(
		code: string,
		message: string,
		permanent: boolean,
		options?: { cause?: unknown }
	) {
		super(message, options);
		this.code = code;
		this.permanent = permanent;
	}
}

interface TokenResponse {
	access_token: string;
	expires_in: number;
	refresh_token?: string;
}

interface PendingSignIn {
	expiresAt: number;
	nonce: string;
	userId: string;
	verifier: string;
}

/** Where Microsoft sends the browser back after sign-in. Goes in the app registration. */
export function microsoftRedirectUri(config: AppConfig): string {
	return `${config.serverUrl.replace(TRAILING_SLASH, "")}/api/microsoft/callback`;
}

export function microsoftSettingsUrl(config: AppConfig): string {
	return `${config.appUrl.replace(TRAILING_SLASH, "")}/dashboard/settings?tab=microsoft`;
}

export async function loadMicrosoftConnection(
	db: Database,
	workspaceId: string
): Promise<MicrosoftConnectionRow | null> {
	const [row] = await db
		.select()
		.from(microsoftConnection)
		.where(eq(microsoftConnection.workspaceId, workspaceId));
	return row ?? null;
}

/* ------------------------------ Token cache ------------------------------- */

const tokenCache = new Map<string, { expiresAt: number; token: string }>();

/** Drops cached access tokens of a connection (after reconnect, disconnect or new app details). */
export function forgetMicrosoftTokens(connectionId: string) {
	for (const key of tokenCache.keys()) {
		if (key.startsWith(`${connectionId}|`)) {
			tokenCache.delete(key);
		}
	}
}

function cacheToken(connectionId: string, scope: string, res: TokenResponse) {
	tokenCache.set(`${connectionId}|${scope}`, {
		// A minute early, so a token never expires mid-request.
		expiresAt: Date.now() + (res.expires_in - 60) * 1000,
		token: res.access_token,
	});
}

/* ---------------------------- Token endpoint ------------------------------ */

async function tokenRequest(
	connection: Pick<MicrosoftConnectionRow, "clientId" | "tenantId">,
	clientSecret: string,
	params: Record<string, string>
): Promise<TokenResponse> {
	let response: Response;
	try {
		response = await fetch(
			`${LOGIN_URL}/${encodeURIComponent(connection.tenantId)}/oauth2/v2.0/token`,
			{
				body: new URLSearchParams({
					client_id: connection.clientId,
					client_secret: clientSecret,
					...params,
				}),
				headers: { "Content-Type": "application/x-www-form-urlencoded" },
				method: "POST",
				signal: AbortSignal.timeout(15_000),
			}
		);
	} catch (error) {
		// biome-ignore lint/style/useErrorCause: the cause goes through the options argument
		throw new MicrosoftTokenError(
			"network",
			`Could not reach Microsoft: ${error instanceof Error ? error.message : String(error)}`,
			false,
			{ cause: error }
		);
	}
	const body = (await response.json().catch(() => ({}))) as Record<
		string,
		unknown
	>;
	if (!response.ok) {
		const code = typeof body.error === "string" ? body.error : "unknown";
		const description =
			typeof body.error_description === "string"
				? // Microsoft appends trace/correlation ids on new lines; the first line is the useful part.
					(body.error_description.split("\n")[0] ?? body.error_description)
				: `HTTP ${response.status}`;
		throw new MicrosoftTokenError(
			code,
			description,
			response.status < 500 && PERMANENT_TOKEN_ERRORS.has(code)
		);
	}
	return body as unknown as TokenResponse;
}

/* -------------------------------- Sign-in --------------------------------- */

const base64Url = (bytes: Buffer) => bytes.toString("base64url");

/**
 * Starts "Sign in with Microsoft": remembers a one-time nonce and PKCE
 * verifier on the connection and returns the Microsoft URL to send the
 * browser to.
 */
export async function startMicrosoftSignIn(
	db: Database,
	services: Services,
	connection: MicrosoftConnectionRow,
	userId: string
): Promise<string> {
	const { config } = services;
	const pending: PendingSignIn = {
		expiresAt: Date.now() + PENDING_SIGN_IN_MS,
		nonce: base64Url(randomBytes(24)),
		userId,
		verifier: base64Url(randomBytes(32)),
	};
	await db
		.update(microsoftConnection)
		.set({
			encryptedPendingAuth: encryptApiKey(
				config.signingSecret,
				JSON.stringify(pending)
			),
		})
		.where(eq(microsoftConnection.id, connection.id));
	const challenge = base64Url(
		createHash("sha256").update(pending.verifier).digest()
	);
	const params = new URLSearchParams({
		client_id: connection.clientId,
		code_challenge: challenge,
		code_challenge_method: "S256",
		prompt: "select_account",
		redirect_uri: microsoftRedirectUri(config),
		response_mode: "query",
		response_type: "code",
		scope: SIGN_IN_SCOPES,
		state: `${connection.id}.${pending.nonce}`,
	});
	return `${LOGIN_URL}/${encodeURIComponent(connection.tenantId)}/oauth2/v2.0/authorize?${params}`;
}

function sameText(a: string, b: string): boolean {
	const left = Buffer.from(a);
	const right = Buffer.from(b);
	return left.length === right.length && timingSafeEqual(left, right);
}

export interface FinishSignInInput {
	code?: string;
	error?: string;
	errorDescription?: string;
	state?: string;
}

/** Completes the sign-in from Microsoft's redirect. Never throws: returns where to send the browser. */
export async function finishMicrosoftSignIn(
	db: Database,
	services: Services,
	input: FinishSignInInput
): Promise<{ error?: string; workspaceId?: string }> {
	const { config } = services;
	const [connectionId, nonce] = (input.state ?? "").split(".");
	if (!(connectionId && nonce)) {
		return { error: "The sign-in link is invalid. Start again from Settings." };
	}
	const [connection] = await db
		.select()
		.from(microsoftConnection)
		.where(eq(microsoftConnection.id, connectionId));
	if (!connection?.encryptedPendingAuth) {
		return { error: "This sign-in expired. Start again from Settings." };
	}
	const { workspaceId } = connection;
	let pending: PendingSignIn;
	try {
		pending = JSON.parse(
			decryptApiKey(config.signingSecret, connection.encryptedPendingAuth)
		) as PendingSignIn;
	} catch {
		return { error: "This sign-in expired. Start again.", workspaceId };
	}
	// One use only, whatever happens next.
	await db
		.update(microsoftConnection)
		.set({ encryptedPendingAuth: null })
		.where(eq(microsoftConnection.id, connection.id));
	if (!sameText(pending.nonce, nonce) || pending.expiresAt < Date.now()) {
		return { error: "This sign-in expired. Start again.", workspaceId };
	}
	if (input.error) {
		return {
			error: input.errorDescription?.split("\n")[0] ?? input.error,
			workspaceId,
		};
	}
	if (!input.code) {
		return { error: "Microsoft didn't return a sign-in code.", workspaceId };
	}
	try {
		const clientSecret = decryptApiKey(
			config.signingSecret,
			connection.encryptedClientSecret
		);
		const tokens = await tokenRequest(connection, clientSecret, {
			code: input.code,
			code_verifier: pending.verifier,
			grant_type: "authorization_code",
			redirect_uri: microsoftRedirectUri(config),
			scope: SIGN_IN_SCOPES,
		});
		if (!tokens.refresh_token) {
			return {
				error:
					'Microsoft didn\'t grant offline access. Add the "offline_access" permission to the app and try again.',
				workspaceId,
			};
		}
		const account = await fetchAccount(tokens.access_token);
		const now = new Date();
		await db
			.update(microsoftConnection)
			.set({
				accountEmail: account.email,
				accountName: account.name,
				connectedAt: now,
				connectedById: pending.userId,
				encryptedRefreshToken: encryptApiKey(
					config.signingSecret,
					tokens.refresh_token
				),
				lastError: null,
				lastRefreshedAt: now,
				lostNotifiedAt: null,
				status: "connected",
			})
			.where(eq(microsoftConnection.id, connection.id));
		forgetMicrosoftTokens(connection.id);
		cacheToken(connection.id, GRAPH_SCOPE, tokens);
		return { workspaceId };
	} catch (error) {
		return {
			error: error instanceof Error ? error.message : String(error),
			workspaceId,
		};
	}
}

async function fetchAccount(
	accessToken: string
): Promise<{ email: string | null; name: string | null }> {
	const response = await fetch(
		"https://graph.microsoft.com/v1.0/me?$select=displayName,mail,userPrincipalName",
		{
			headers: { Authorization: `Bearer ${accessToken}` },
			signal: AbortSignal.timeout(15_000),
		}
	);
	if (!response.ok) {
		return { email: null, name: null };
	}
	const me = (await response.json()) as {
		displayName?: string;
		mail?: string | null;
		userPrincipalName?: string;
	};
	return {
		email: me.mail || me.userPrincipalName || null,
		name: me.displayName ?? null,
	};
}

/* ------------------------------ Access tokens ----------------------------- */

/**
 * An access token for `scope` (Graph, or one SharePoint host's `.default`),
 * from the cache or by refreshing. Throws `MicrosoftConnectionLostError` when
 * the workspace isn't connected or Microsoft refuses the refresh for good.
 */
export async function microsoftAccessToken(
	db: Database,
	services: Services,
	workspaceId: string,
	scope: string
): Promise<string> {
	const connection = await loadMicrosoftConnection(db, workspaceId);
	if (!connection?.encryptedRefreshToken || connection.status !== "connected") {
		throw new MicrosoftConnectionLostError(
			connection?.status === "needs_reconnect"
				? `Microsoft 365 is disconnected: ${connection.lastError ?? "reconnect it in Settings → Microsoft 365"}`
				: "Microsoft 365 isn't connected. Connect it in Settings → Microsoft 365."
		);
	}
	const cached = tokenCache.get(`${connection.id}|${scope}`);
	if (cached && cached.expiresAt > Date.now()) {
		return cached.token;
	}
	const { signingSecret } = services.config;
	let tokens: TokenResponse;
	try {
		tokens = await tokenRequest(
			connection,
			decryptApiKey(signingSecret, connection.encryptedClientSecret),
			{
				grant_type: "refresh_token",
				refresh_token: decryptApiKey(
					signingSecret,
					connection.encryptedRefreshToken
				),
				scope: `${scope} offline_access`,
			}
		);
	} catch (error) {
		if (error instanceof MicrosoftTokenError && error.permanent) {
			await markMicrosoftConnectionLost(
				db,
				services,
				connection,
				error.message
			);
			throw new MicrosoftConnectionLostError(
				`Microsoft 365 is disconnected: ${error.message}`,
				{ cause: error }
			);
		}
		throw error;
	}
	await db
		.update(microsoftConnection)
		.set({
			lastRefreshedAt: new Date(),
			...(tokens.refresh_token
				? {
						encryptedRefreshToken: encryptApiKey(
							signingSecret,
							tokens.refresh_token
						),
					}
				: {}),
		})
		.where(eq(microsoftConnection.id, connection.id));
	cacheToken(connection.id, scope, tokens);
	return tokens.access_token;
}

/* ------------------------------ Notifications ----------------------------- */

async function workspaceAdminEmails(
	db: Database,
	workspaceId: string
): Promise<string[]> {
	const rows = await db
		.select({ email: user.email })
		.from(workspaceMember)
		.innerJoin(user, eq(user.id, workspaceMember.userId))
		.where(
			and(
				eq(workspaceMember.workspaceId, workspaceId),
				eq(workspaceMember.role, "admin")
			)
		);
	return rows.map((r) => r.email);
}

async function emailAdmins(
	db: Database,
	services: Services,
	workspaceId: string,
	props: { error?: string; expiresInDays?: number; reason: "expiring" | "lost" }
) {
	const to = await workspaceAdminEmails(db, workspaceId);
	if (to.length === 0) {
		return;
	}
	const [ws] = await db
		.select({ name: workspace.name, settings: workspace.settings })
		.from(workspace)
		.where(eq(workspace.id, workspaceId));
	const { config } = services;
	const branding = await emailBranding(db, config, { workspaceId });
	const workspaceName = ws?.name ?? "Workspace";
	const { from, mailer, replyTo } = workspaceSendIdentity(
		services,
		ws?.settings ?? {},
		branding.appName ?? config.appName
	);
	await mailer.send({
		from,
		react: emails.microsoftConnection({
			...props,
			branding,
			settingsUrl: microsoftSettingsUrl(config),
			workspaceName,
		}),
		replyTo,
		subject: microsoftConnectionSubject({
			reason: props.reason,
			workspaceName,
		}),
		to,
	});
}

/**
 * Marks a connection as needing a reconnect and emails the workspace's
 * admins — only on the change from "connected", so a burst of submissions
 * sends one email, not one each.
 */
export async function markMicrosoftConnectionLost(
	db: Database,
	services: Services,
	connection: Pick<MicrosoftConnectionRow, "id" | "workspaceId">,
	error: string
) {
	const changed = await db
		.update(microsoftConnection)
		.set({
			lastError: error,
			lostNotifiedAt: new Date(),
			status: "needs_reconnect",
		})
		.where(
			and(
				eq(microsoftConnection.id, connection.id),
				eq(microsoftConnection.status, "connected")
			)
		)
		.returning({ id: microsoftConnection.id });
	forgetMicrosoftTokens(connection.id);
	if (changed.length > 0) {
		await emailAdmins(db, services, connection.workspaceId, {
			error,
			reason: "lost",
		}).catch((mailError: unknown) => {
			console.error("[microsoft] lost-connection email failed", mailError);
		});
	}
}

/**
 * Hourly upkeep: refreshes connections idle for a few days (keeps their
 * refresh token alive, and notices a lost connection before the next
 * submission does), and reminds admins before the app's client secret
 * expires.
 */
export async function checkMicrosoftConnections(
	db: Database,
	services: Services
) {
	const now = Date.now();
	const idle = await db
		.select()
		.from(microsoftConnection)
		.where(
			and(
				eq(microsoftConnection.status, "connected"),
				or(
					isNull(microsoftConnection.lastRefreshedAt),
					lt(microsoftConnection.lastRefreshedAt, new Date(now - KEEPALIVE_MS))
				)
			)
		);
	for (const connection of idle) {
		// biome-ignore lint/performance/noAwaitInLoops: a handful of workspaces, one token call each
		await microsoftAccessToken(
			db,
			services,
			connection.workspaceId,
			GRAPH_SCOPE
		).catch(() => undefined);
	}

	const expiring = await db
		.select()
		.from(microsoftConnection)
		.where(
			and(
				gt(microsoftConnection.clientSecretExpiresAt, new Date(now)),
				lte(
					microsoftConnection.clientSecretExpiresAt,
					new Date(now + SECRET_REMINDER_DAYS * DAY_MS)
				),
				or(
					isNull(microsoftConnection.expiryRemindedAt),
					lt(
						microsoftConnection.expiryRemindedAt,
						new Date(now - SECRET_REMINDER_REPEAT_MS)
					)
				)
			)
		);
	for (const connection of expiring) {
		const expiresAt = connection.clientSecretExpiresAt?.getTime() ?? now;
		// biome-ignore lint/performance/noAwaitInLoops: rare, one email per workspace
		await emailAdmins(db, services, connection.workspaceId, {
			expiresInDays: Math.max(0, Math.ceil((expiresAt - now) / DAY_MS)),
			reason: "expiring",
		}).catch((error: unknown) => {
			console.error("[microsoft] secret reminder email failed", error);
		});
		await db
			.update(microsoftConnection)
			.set({ expiryRemindedAt: new Date() })
			.where(eq(microsoftConnection.id, connection.id));
	}
}
