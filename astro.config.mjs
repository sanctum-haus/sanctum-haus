// @ts-check
import { defineConfig } from "astro/config";

export default defineConfig({
    site: "https://sanctum.haus",
    trailingSlash: "always",
    // Astro 7 removes a line break between a word and a link, which joins them: "inthe docs".
    // This keeps 1 space there.
    compressHTML: true,
    build: {
        format: "directory",
    },
    devToolbar: {
        enabled: false,
    },
});
