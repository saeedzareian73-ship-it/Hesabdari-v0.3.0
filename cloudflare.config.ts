import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// Set the comma-separated admin list in the deployment environment only.
if (!process.env.ADMIN_EMAIL?.trim()) throw new Error("Set ADMIN_EMAIL before building the Worker.");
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
			ADMIN_EMAIL: bindings.text(process.env.ADMIN_EMAIL || ""),
		},
		observability: {
			enabled: true,
			traces: { enabled: true, headSamplingRate: 0.1 },
		},
	},
});

