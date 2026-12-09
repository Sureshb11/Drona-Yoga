// ESLint config for the Expo app (kept separate from the web app's config).
const { defineConfig, globalIgnores } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    // Explicit version: eslint-plugin-react's auto-detection is incompatible with ESLint 10.
    settings: { react: { version: "19.3" } },
    rules: {
      // The mobile app talks to the backend only through @repo/api-client and contracts.
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@repo/*/src/*"],
              message: "Import shared packages through their public entry point.",
            },
            {
              group: ["@repo/core", "@repo/core/*", "@repo/db", "@repo/db/*"],
              message: "The mobile app reaches the backend only through @repo/api-client.",
            },
          ],
        },
      ],
    },
  },
  globalIgnores(["dist/*", ".expo/*", "ios/*", "android/*", "expo-env.d.ts"]),
]);
