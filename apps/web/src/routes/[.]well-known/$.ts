import { createFileRoute } from "@tanstack/react-router";

import { proxyHandlers } from "@/server/proxy";

/**
 * /.well-known/* (OAuth / MCP discovery: RFC 8414 authorization-server and
 * RFC 9728 protected-resource metadata) is served by the API server. MCP
 * clients look for these at the origin root, not under /api.
 */
export const Route = createFileRoute("/.well-known/$")({
	server: { handlers: proxyHandlers },
});
