import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

// Layers: pages and routes call services, and only src/server touches the database.
const noDatabase = {
  regex: "^(@prisma/client|@/server/db|@/generated/prisma/client)$",
  message: "Call a service in src/server/services instead.",
};
const noServer = { regex: "^@/server/", message: "This code also runs in the browser." };

export default defineConfig(
  globalIgnores([".next", "src/generated", "**/next-env.d.ts"]),
  tseslint.configs.strict,
  { files: ["tests/**", "prisma/**"], rules: { "@typescript-eslint/no-non-null-assertion": "off" } },
  { files: ["src/app/**"], rules: { "no-restricted-imports": ["error", { patterns: [noDatabase] }] } },
  {
    files: ["src/components/**", "src/lib/**"],
    rules: { "no-restricted-imports": ["error", { patterns: [noDatabase, noServer] }] },
  },
);
