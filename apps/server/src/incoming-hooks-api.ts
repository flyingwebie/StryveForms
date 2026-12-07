/**
 * `POST /api/v1/hooks/:hookId`: leads sent by other tools (Zapier, Make, a
 * CRM, a website's server…) to a form's Incoming webhook integration. The
 * logic lives in packages/api/src/services/integrations/incoming.ts.
 */
import { receiveIncomingWebhook } from "@StryveForms/api/services/integrations/incoming";
import { Hono } from "hono";

import { clientIp } from "./context";
import { createLimiter } from "./rate-limit";
import { db, services } from "./services";

const MINUTE_MS = 60_000;
const MAX_HOOK_ID = 64;
const BEARER = /^Bearer\s+(.+)$/i;

// Per webhook (a CRM sends every lead from one address) and per address.
const hookLimit = createLimiter({ limit: 300, windowMs: MINUTE_MS });
const addressLimit = createLimiter({ limit: 600, windowMs: MINUTE_MS });

export const incomingHooksApi = new Hono();

incomingHooksApi.post("/hooks/:hookId", async (c) => {
	const hookId = c.req.param("hookId");
	const ip = clientIp(c);
	const limit = [
		addressLimit.check(ip ?? "unknown"),
		hookLimit.check(hookId),
	].find((check) => !check.ok);
	if (limit) {
		c.header("Retry-After", String(limit.retryAfter));
		return c.json(
			{
				error: { code: "rate_limited", message: "Too many requests." },
				ok: false,
			},
			429
		);
	}
	if (hookId.length > MAX_HOOK_ID) {
		return c.json(
			{
				error: { code: "unauthorized", message: "Unknown webhook." },
				ok: false,
			},
			401
		);
	}
	const token =
		c.req.header("authorization")?.match(BEARER)?.[1] ??
		c.req.header("x-webhook-token") ??
		c.req.query("token") ??
		undefined;
	const test = ["1", "true"].includes(c.req.query("test") ?? "");
	const result = await receiveIncomingWebhook(db, services, hookId, {
		contentType: c.req.header("content-type") ?? "",
		idempotencyKey: c.req.header("idempotency-key") || undefined,
		ip,
		rawBody: await c.req.text(),
		signature:
			c.req.header("x-signature-256") ??
			c.req.header("x-hub-signature-256") ??
			undefined,
		test,
		token,
		userAgent: c.req.header("user-agent") ?? undefined,
	});
	return c.json(result.body, result.status as 200);
});
