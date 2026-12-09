import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "amigo-invisible",
		compatibilityDate: "2026-12-03",
		entrypoint,
		assets: {
			notFoundHandling: "single-page-application",
			runWorkerFirst: ["/api/*"],
		},
		observability: {
			enabled: true,
			logs: { enabled: true },
			traces: { enabled: true },
		},
		env: {
			ASSETS: bindings.assets(),
			DB: bindings.d1({ name: "amigo-invisible-db" }),
		},
	},
});
