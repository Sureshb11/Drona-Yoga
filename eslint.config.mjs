// ESLint config for the shared packages (packages/*).
// apps/web and apps/mobile each own their ESLint config so their build tooling stays separate.
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores(["**/node_modules/**", "**/dist/**", "**/coverage/**", "apps/**"]),
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["packages/**/*.ts"],
    languageOptions: {
      globals: { ...globals["shared-node-browser"] },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      // Shared packages run on web, mobile and server: keep them free of platform frameworks.
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["next", "next/*", "react-native", "react-native/*", "expo", "expo-*"],
              message: "Shared packages must stay platform-agnostic.",
            },
            {
              group: ["@repo/*/src/*"],
              message: "Import shared packages through their public entry point.",
            },
          ],
        },
      ],
    },
  },
]);
