import { NextResponse } from "next/server";
import { getErrorMessage } from "@/lib/api-error";
import {
  generateChatReply,
  isOpenAiConfigured,
  streamChatReply,
  type ChatCompletionMessage,
} from "@/lib/chat/ai-responder";
import type { ChatApiMessage, ChatApiResponse } from "@/lib/chat/types";
import { getAuthenticatedUserId } from "@/lib/user-auth";

export const dynamic = "force-dynamic";

/** 直近のやり取りだけ送る（トークン削減・応答高速化） */
const MAX_MESSAGES = 10;
const UNCONFIGURED_REPLY = "いまチャット機能の準備中だにゃ";
const ERROR_REPLY =
  "うまく答えられなかったにゃ 時間をおいてもう一度試してみてにゃ";

function sanitizeMessages(messages: unknown): ChatApiMessage[] {
  if (!Array.isArray(messages)) return [];

  return messages
    .filter(
      (message): message is ChatApiMessage =>
        Boolean(message) &&
        typeof message === "object" &&
        (message.role === "user" || message.role === "assistant") &&
        typeof message.content === "string" &&
        message.content.trim().length > 0,
    )
    .slice(-MAX_MESSAGES);
}

function sanitizeSelectedAreas(areas: unknown): string[] {
  if (!Array.isArray(areas)) return [];
  return areas
    .map((area) => String(area).trim())
    .filter((area) => area.length > 0);
}

function toCompletionMessages(
  messages: ChatApiMessage[],
  selectedAreas: string[],
): ChatCompletionMessage[] {
  const completionMessages = messages.map((message) => ({
    role: message.role,
    content: message.content.trim(),
  }));

  if (selectedAreas.length > 0) {
    return [
      {
        role: "user" as const,
        content: `（希望エリア：${selectedAreas.join("、")}。このエリアを前提に短く答えてください。）`,
      },
      {
        role: "assistant" as const,
        content: "はい、承知しました。",
      },
      ...completionMessages,
    ];
  }

  return completionMessages;
}

export async function POST(request: Request) {
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json({ message: "LINEログインが必要です。" }, { status: 401 });
    }

    const body = (await request.json()) as {
      messages?: unknown;
      selectedAreas?: unknown;
      stream?: unknown;
    };
    const messages = sanitizeMessages(body.messages);
    const selectedAreas = sanitizeSelectedAreas(body.selectedAreas);
    const wantStream = body.stream === true;

    if (messages.length === 0) {
      return NextResponse.json(
        { message: "メッセージを入力してください。" },
        { status: 400 },
      );
    }

    if (!isOpenAiConfigured()) {
      if (wantStream) {
        return new Response(UNCONFIGURED_REPLY, {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store",
          },
        });
      }
      const response: ChatApiResponse = {
        reply: UNCONFIGURED_REPLY,
        recommendations: [],
      };
      return NextResponse.json(response);
    }

    const completionMessages = toCompletionMessages(messages, selectedAreas);

    if (wantStream) {
      try {
        const stream = await streamChatReply(completionMessages);
        return new Response(stream, {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          },
        });
      } catch (error) {
        console.error("OpenAI chat stream failed:", error);
        return new Response(ERROR_REPLY, {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store",
          },
        });
      }
    }

    let reply: string;
    try {
      reply = await generateChatReply(completionMessages);
    } catch (error) {
      console.error("OpenAI chat failed:", error);
      const response: ChatApiResponse = {
        reply: ERROR_REPLY,
        recommendations: [],
      };
      return NextResponse.json(response);
    }

    const response: ChatApiResponse = {
      reply,
      recommendations: [],
    };

    return NextResponse.json(response);
  } catch (error) {
    return NextResponse.json(
      { message: getErrorMessage(error, "チャットの処理に失敗しました。") },
      { status: 500 },
    );
  }
}
