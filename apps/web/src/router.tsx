import type { AppRouter } from "@StryveForms/api/routers/index";
import { t } from "@StryveForms/i18n/t";
import { QueryCache, QueryClient } from "@tanstack/react-query";
import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { createIsomorphicFn } from "@tanstack/react-start";
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { toast } from "sonner";
import Loader from "./components/loader";
import { apiBase } from "./lib/api-url";
import { configureServerI18n } from "./lib/i18n-server";
import { translateErrors } from "./lib/translate-errors";
import { routeTree } from "./routeTree.gen";
import { TRPCProvider } from "./utils/trpc";

/** In the browser `client.tsx` did this already. */
const setUpI18n = createIsomorphicFn()
	.server(() => configureServerI18n())
	.client(() => undefined);
setUpI18n();

function createQueryClient() {
	return new QueryClient({
		queryCache: new QueryCache({
			onError: (error, query) => {
				toast.error(error.message, {
					action: {
						label: t("Retry"),
						onClick: () => {
							query.invalidate();
						},
					},
				});
			},
		}),
		defaultOptions: { queries: { staleTime: 60 * 1000 } },
	});
}

const trpcClient = createTRPCClient<AppRouter>({
	links: [
		translateErrors,
		httpBatchLink({
			url: `${apiBase()}/trpc`,
			// biome-ignore lint/suspicious/noParametersOnlyUsedInRecursion: calls the global fetch, not itself
			fetch(url, options) {
				return fetch(url, {
					...options,
					credentials: "include",
				});
			},
		}),
	],
});

export const getRouter = () => {
	const queryClient = createQueryClient();
	const trpc = createTRPCOptionsProxy({
		client: trpcClient,
		queryClient,
	});

	const router = createTanStackRouter({
		routeTree,
		scrollRestoration: true,
		defaultPreloadStaleTime: 0,
		context: { trpc, queryClient },
		defaultPendingComponent: () => <Loader />,
		defaultNotFoundComponent: () => <div>{t("Not Found")}</div>,
		Wrap: ({ children }) => (
			<TRPCProvider queryClient={queryClient} trpcClient={trpcClient}>
				{children}
			</TRPCProvider>
		),
	});

	setupRouterSsrQueryIntegration({
		router,
		queryClient,
	});

	return router;
};

declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof getRouter>;
	}
}
