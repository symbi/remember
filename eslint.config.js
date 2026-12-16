import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "node_modules"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["public/sw.js"],
    languageOptions: {
      globals: {
        caches: "readonly",
        fetch: "readonly",
        self: "readonly",
        URL: "readonly",
      },
    },
  },
  {
    files: ["src/core/**/*.ts"],
    languageOptions: {
      globals: {},
    },
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "document", message: "src/core must not use DOM APIs." },
        { name: "window", message: "src/core must not use DOM APIs." },
        { name: "navigator", message: "src/core must not use platform APIs." },
        { name: "wx", message: "src/core must not use WeChat APIs." },
      ],
      "no-restricted-properties": [
        "error",
        {
          object: "Math",
          property: "random",
          message:
            "src/core must not use Math.random; use the seeded RNG in src/core/rng.ts.",
        },
      ],
    },
  },
);
