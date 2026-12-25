// v35: AI providers the operator can pick in the admin panel, with the model used when none is set.
// Kept apart from ai.js so the dashboard can show them without bundling the Anthropic SDK.
export const AI_PROVIDERS = {
  claude: { label: "Claude (Anthropic)", model: "claude-opus-5-5", key: "anthropicKey", env: "ANTHROPIC_API_KEY" },
  gemini: { label: "Gemini (Google)", model: "gemini-3.6-flash", key: "geminiKey", env: "GEMINI_API_KEY" },
};
export const MODEL_RE = /^[a-z0-9][a-z0-9.-]{0,79}$/; // same as the ai_settings.model check in schema.sql
