/**
 * Everything about the AI provider lives here. To switch provider or model,
 * change this file.
 */
import Groq from "groq-sdk";
import { SAFETY_PROMPT } from "./prompts";

const SAFETY_MODEL = "openai/gpt-oss-20b";

// Tried in order. The second has its own free limits but is a preview model,
// so it is only a fallback.
const BUILDERS = [
  { model: "openai/gpt-oss-120b", reasoning_effort: "low", include_reasoning: false },
  { model: "qwen/qwen3.8-27b", reasoning_effort: "none", reasoning_format: "hidden" },
] as const;

export type ChatMessage = { role: "system" | "user"; content: string };

export class Resting extends Error {}
export class TooBig extends Error {}

const client = () => new Groq({ apiKey: process.env.GROQ_API_KEY, maxRetries: 0, timeout: 45_000 });

/** A rough count that errs on the high side. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 3.3);

/**
 * The free tier limits tokens per minute, and the space we ask for counts
 * toward it, so ask only for what fits.
 */
export function outputBudget(messages: ChatMessage[], mode: "new" | "edit"): number {
  const perMinute = Number(process.env.GROQ_TPM) || 8000;
  const input = estimateTokens(messages.map((m) => m.content).join("\n"));
  const budget = Math.min(mode === "new" ? 7000 : 4000, perMinute - input - 200);
  if (budget < 800) throw new TooBig();
  return budget;
}

const isLimit = (error: unknown) =>
  error instanceof Groq.APIError && (error.status === 429 || error.status === 413);

/**
 * Anything other than a clear SAFE counts as unsafe. The model sometimes writes
 * "**Answer: SAFE**" instead of the one word, which is still a clear SAFE.
 */
export const saysSafe = (reply: string) => /^\W*(answer\W+)?safe\W*$/i.test(reply);

export async function isSafe(text: string): Promise<boolean> {
  try {
    const reply = await client().chat.completions.create({
      model: SAFETY_MODEL,
      messages: [
        { role: "system", content: SAFETY_PROMPT },
        { role: "user", content: text },
      ],
      reasoning_effort: "low",
      include_reasoning: false,
      max_completion_tokens: 300,
      temperature: 0,
    });
    return saysSafe(reply.choices[0]?.message.content ?? "");
  } catch (error) {
    if (isLimit(error)) throw new Resting();
    throw error;
  }
}

async function openStream(messages: ChatMessage[], maxTokens: number, signal: AbortSignal, think: boolean) {
  for (const builder of BUILDERS) {
    try {
      return await client().chat.completions.create(
        {
          ...builder,
          // A whole new game is worth more thought than a small change.
          ...(think && builder.reasoning_effort === "low" ? { reasoning_effort: "medium" as const } : {}),
          messages,
          max_completion_tokens: maxTokens,
          temperature: 0.6,
          stream: true,
        },
        { signal },
      );
    } catch (error) {
      // 404: the preview model has been withdrawn.
      const gone = error instanceof Groq.APIError && error.status === 404;
      if (!isLimit(error) && !gone) throw error;
    }
  }
  throw new Resting();
}

/** Yields the answer piece by piece. Throws TooBig if it gets cut off. */
export async function* writeCode(messages: ChatMessage[], maxTokens: number, signal: AbortSignal, think = false) {
  const stream = await openStream(messages, maxTokens, signal, think);
  for await (const chunk of stream) {
    const choice = chunk.choices[0];
    if (choice?.delta.content) yield choice.delta.content;
    if (choice?.finish_reason === "length") throw new TooBig();
  }
}
