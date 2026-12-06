import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "daftar-hesab",
		compatibilityDate: "2026-12-05",
		entrypoint,
		assets: { notFoundHandling: "single-page-application", runWorkerFirst: ["/api/*"] },
		env: {
			ASSETS: bindings.assets(),
			DB: bindings.d1({ id: "53feb651-6652-482a-bf82-54a2d539bf42", name: "daftar-hesab-db" }),
			GOOGLE_CLIENT_ID: bindings.text("169283426569-h35ne9ki31a5qchpn8ivo1oqeqs3nbam.apps.googleusercontent.com"),
			ADMIN_EMAIL: bindings.text("73saeed.z@gmail.com"),
		},
		observability: {
			enabled: true,
			traces: { enabled: true, headSamplingRate: 0.1 },
		},
	},
});

