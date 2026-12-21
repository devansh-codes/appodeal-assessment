/**
 * Three test suites, one runner:
 *   app        React Native components, hooks and utilities (jest-expo preset)
 *   functions  Edge Function logic, run in Node with fake LLM/DB collaborators
 *   db         The real SQL migrations against in-process Postgres (PGlite)
 *
 * @type {import('jest').Config}
 */
const nodeProject = {
  testEnvironment: "node",
  transform: { "\\.[jt]sx?$": "babel-jest" },
  // Deno-style imports carry explicit .ts extensions; Node resolves them as-is.
  moduleFileExtensions: ["ts", "tsx", "js", "mjs", "cjs", "json"],
};

module.exports = {
  projects: [
    {
      displayName: "app",
      preset: "jest-expo",
      testMatch: ["<rootDir>/src/**/*.test.{ts,tsx}"],
      setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
      transformIgnorePatterns: [
        "node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg|@supabase/.*|zod)",
      ],
    },
    {
      ...nodeProject,
      displayName: "functions",
      testMatch: ["<rootDir>/supabase/functions/**/*.test.ts"],
    },
    {
      ...nodeProject,
      displayName: "db",
      testMatch: ["<rootDir>/supabase/tests/**/*.test.ts"],
    },
  ],
};
