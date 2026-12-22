import type { Database } from "@StryveForms/db";
import { aiCredential } from "@StryveForms/db/schema/features";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";

import type { AppConfig } from "../../context";
import { decryptApiKey } from "./crypto";
import { buildTextAdapter, isAiProvider } from "./providers";

const CODE_FENCE = /^```(?:\w+)?\n([\s\S]*)\n```$/;

/** Models like to wrap an answer in a code block even when told not to. */
export function stripCodeFence(text: string): string {
	const match = text.match(CODE_FENCE);
	return match?.[1] ?? text;
}

/** The text model a workspace set up in Settings → AI assistant. Throws a message for the user when there is none. */
export async function workspaceTextAdapter(
	db: Database,
	config: AppConfig,
	workspaceId: string
): Promise<ReturnType<typeof buildTextAdapter>> {
	const [row] = await db
		.select()
		.from(aiCredential)
		.where(eq(aiCredential.workspaceId, workspaceId))
		.limit(1);
	if (!(row && isAiProvider(row.provider))) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message:
				"No AI provider is configured for this workspace yet. Set one up in Settings → AI assistant.",
		});
	}
	try {
		return buildTextAdapter({
			// Local providers (Ollama) have no key.
			apiKey: row.encryptedKey
				? decryptApiKey(config.signingSecret, row.encryptedKey)
				: null,
			baseUrl: row.baseUrl,
			model: row.model,
			provider: row.provider,
		});
	} catch (error) {
		// biome-ignore lint/style/useErrorCause: `cause` is passed, in the options object TRPCError takes
		throw new TRPCError({
			cause: error,
			code: "BAD_REQUEST",
			message:
				"The AI provider couldn't be set up. Check the key in Settings → AI assistant.",
		});
	}
}
