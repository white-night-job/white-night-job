import OpenAI from "openai";
import { applyCatSpeechStyle } from "./cat-speech";
import { CHAT_SYSTEM_PROMPT } from "./system-prompt";

export type ChatCompletionMessage = {
  role: "user" | "assistant";
  content: string;
};

/** 速度とコストのバランスが良い軽量モデル（料金増加なし） */
export const CHAT_MODEL = "gpt-4o-mini";

/** 10行前後の短文回答向け */
const CHAT_MAX_TOKENS = 320;
const CHAT_TEMPERATURE = 0.65;

export function isOpenAiConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

function createOpenAiClient(): OpenAI {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not configured");
  }
  return new OpenAI({ apiKey });
}

function buildMessages(messages: ChatCompletionMessage[]) {
  return [{ role: "system" as const, content: CHAT_SYSTEM_PROMPT }, ...messages];
}

export async function generateChatReply(
  messages: ChatCompletionMessage[],
): Promise<string> {
  const client = createOpenAiClient();

  const response = await client.chat.completions.create({
    model: CHAT_MODEL,
    messages: buildMessages(messages),
    temperature: CHAT_TEMPERATURE,
    max_tokens: CHAT_MAX_TOKENS,
  });

  const reply = response.choices[0]?.message?.content?.trim();
  if (!reply) {
    throw new Error("Empty response from OpenAI");
  }

  return applyCatSpeechStyle(reply);
}

/** OpenAI のストリームをテキストチャンクの ReadableStream に変換する */
export async function streamChatReply(
  messages: ChatCompletionMessage[],
): Promise<ReadableStream<Uint8Array>> {
  const client = createOpenAiClient();
  const completion = await client.chat.completions.create({
    model: CHAT_MODEL,
    messages: buildMessages(messages),
    temperature: CHAT_TEMPERATURE,
    max_tokens: CHAT_MAX_TOKENS,
    stream: true,
  });

  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const chunk of completion) {
          const text = chunk.choices[0]?.delta?.content;
          if (text) {
            controller.enqueue(encoder.encode(text));
          }
        }
        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
  });
}
