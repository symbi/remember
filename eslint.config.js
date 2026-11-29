import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "node_modules"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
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
    },
  },
);
