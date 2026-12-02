/**
 * What the OAuth consent screen grants. The app asks for scopes; the user can
 * keep write access off and limit the connection to some workspaces.
 */

export type ConsentAccess = "read" | "write";

/** True when the app asked for write access, so the user has a choice to make. */
export function asksForWrite(requested: readonly string[]): boolean {
	return requested.includes("mcp:write");
}

/**
 * The scopes to accept: everything the app asked for, minus `mcp:write` when
 * the user picked read only. Always a subset of `requested`, as the
 * authorization server requires.
 */
export function acceptedScopes(
	requested: readonly string[],
	access: ConsentAccess
): string[] {
	return access === "write"
		? [...requested]
		: requested.filter((scope) => scope !== "mcp:write");
}

/**
 * The workspace ids to save for the connection, `null` meaning all of them
 * (including ones joined later). Returns `"none"` when "only these" is
 * picked with nothing ticked, which can't be approved.
 */
export function grantedWorkspaces(
	mode: "all" | "some",
	selected: readonly string[]
): string[] | null | "none" {
	if (mode === "all") {
		return null;
	}
	return selected.length > 0 ? [...selected] : "none";
}
