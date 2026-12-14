import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
	plugins: [cloudflare(), {
		name: "worker-public-paths",
		transformIndexHtml: {
			order: "pre",
			handler: (html: string) => html.replaceAll("./public/", "/"),
		},
	}],
	fmt: { useTabs: true },
	lint: {
		options: { typeAware: true, typeCheck: true },
	},
});

