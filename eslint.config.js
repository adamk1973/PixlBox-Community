import js from "@eslint/js";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default [
  {
    ignores: ["dist/", "data/", "public/", "packaging/", "test-results/"],
  },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2025, sourceType: "module" },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: {
      "no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^(_|React$)" },
      ],
      // An empty catch is always paired with a comment or an obvious fallback.
      "no-empty": ["error", { allowEmptyCatch: true }],
      // File names and notes are cleaned with explicit control ranges.
      "no-control-regex": "off",
    },
  },
  {
    files: ["*.js", "tests/**", "e2e/**"],
    languageOptions: { globals: globals.node },
  },
  {
    // Browser tests pass functions that run inside the page.
    files: ["src/**", "phone/**", "e2e/**"],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["src/**/*.{js,jsx}", "phone/**/*.jsx"],
    plugins: { react, "react-hooks": reactHooks },
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    settings: { react: { version: "detect" } },
    rules: {
      "react/jsx-uses-vars": "error",
      "react/jsx-uses-react": "error",
      "react/jsx-key": "error",
      "react/jsx-no-undef": "error",
      // SQLite returns 0 and 1. {print.hasBack && <x/>} once printed a 0.
      "react/jsx-no-leaked-render": [
        "error",
        { validStrategies: ["coerce", "ternary"] },
      ],
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },
];
