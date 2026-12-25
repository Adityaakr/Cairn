import { EngineError } from "./errors.js";
import type { HardenOptions, ModelProvider, ModelRequest } from "./harden.js";

const DEFAULT_MODEL = "claude-opus-5-6";

/** Claude as a provider. The SDK loads only when this is used. */
export async function anthropicProvider(apiKey: string, model: string = DEFAULT_MODEL): Promise<ModelProvider> {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey });
  return {
    name: model,
    async complete({ system, prompt, schema }: ModelRequest): Promise<unknown> {
      const stream = client.beta.messages.stream({
        model,
        max_tokens: 64_000,
        system,
        messages: [{ role: "user", content: prompt }],
        output_config: { effort: "high", format: { type: "json_schema", schema } },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      });
      const message = await stream.finalMessage();
      if (message.stop_reason !== "end_turn") throw new EngineError(`${model} stopped early: ${message.stop_reason}`);
      const text = message.content.map((block) => (block.type === "text" ? block.text : "")).join("");
      try {
        return JSON.parse(text);
      } catch {
        throw new EngineError(`${model} did not return JSON.`);
      }
    },
  };
}

/**
 * Hardening spends money, so it needs its own key and never picks up one that is set for something else.
 * Returns null when CAIRN_HARDEN_API_KEY is not set.
 */
export async function hardenFromEnv(env: NodeJS.ProcessEnv = process.env): Promise<HardenOptions | null> {
  const key = env.CAIRN_HARDEN_API_KEY;
  if (!key) return null;
  const writer = await anthropicProvider(key, env.CAIRN_HARDEN_MODEL);
  return { writer, attacker: await anthropicProvider(key, env.CAIRN_HARDEN_ATTACKER_MODEL ?? env.CAIRN_HARDEN_MODEL) };
}
