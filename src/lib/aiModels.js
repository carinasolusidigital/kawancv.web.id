// v35: AI providers the operator can pick in the admin panel, with the model used when none is set.
// Kept apart from ai.js so the dashboard can show them without bundling the Anthropic SDK.
// No env variable names here: CI fails a build whose browser bundle names a server secret.
export const AI_PROVIDERS = {
  // models: suggestions in the admin form only; any valid name can be typed.
  claude: { label: "Claude (Anthropic)", model: "claude-opus-5-5", key: "anthropicKey", models: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] },
  gemini: { label: "Gemini (Google)", model: "gemini-3.6-flash", key: "geminiKey", models: ["gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-4-neon", "gemini-4-carbon"] },
};
export const MODEL_RE = /^[a-z0-9][a-z0-9.-]{0,79}$/; // same as the ai_settings.model check in schema.sql
