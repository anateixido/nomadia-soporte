import { generateObject } from "ai";
import { google } from "@ai-sdk/google";
import {
  buildSystemPrompt,
  buildUserPrompt,
  classificationSchema,
  type CategoryInfo,
  type Classification,
  type EmailInput,
} from "./classifier-core";

const DEFAULT_MODEL = "gemini-3.5-flash-lite";

/**
 * Llama al LLM con Vercel AI SDK. generateObject valida la salida contra el esquema Zod
 * y lanza error si no cumple, de modo que nada invalido llega a la base de datos.
 */
export async function classifyEmail(
  email: EmailInput,
  categories: CategoryInfo[],
): Promise<Classification> {
  const { object } = await generateObject({
    model: google(process.env.CLASSIFIER_MODEL || DEFAULT_MODEL),
    schema: classificationSchema,
    temperature: 0,
    maxRetries: 6,
    system: buildSystemPrompt(categories),
    prompt: buildUserPrompt(email),
  });
  return object;
}
