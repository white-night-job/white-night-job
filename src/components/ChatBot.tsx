"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { MemberGateModal } from "@/components/MemberGateModal";
import { useUserSession } from "@/components/UserSessionProvider";
import { MEMBER_PATHS } from "@/lib/member-access";
import { CHAT_AREA_OPTIONS } from "@/lib/chat/area-options";
import { formatDistrictLabel } from "@/data/districts";
import { applyCatSpeechStyle } from "@/lib/chat/cat-speech";
import { ChatMessageContent } from "@/lib/chat/format-message";
import {
  INITIAL_QUICK_REPLIES,
  suggestFollowUpQuestions,
} from "@/lib/chat/suggest-followups";
import type { ChatRecommendation } from "@/lib/chat/types";

const STORAGE_KEY = "white-night-chat-state";
const MAX_STORED_MESSAGES = 50;
/** APIへ送る会話履歴の上限（直近のみ） */
const MAX_API_HISTORY = 10;
const NIGHT_KUN_IMAGE = "/images/brand/night-kun.jpg";

type ChatStep = "area" | "chat";

type ChatMessage = {
  id: string;
  role: "user" | "bot";
  content: string;
  recommendations?: ChatRecommendation[];
};

type StoredChatState = {
  step: ChatStep;
  selectedAreas: string[];
  messages: ChatMessage[];
};

function createId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const CHAT_START_MESSAGE = "夜職についてお気軽にご質問くださいにゃ";
const CHAT_START_MESSAGE_LEGACY = "夜職についてお気軽にご質問ください。";

function isChatStartMessage(content: string): boolean {
  return content === CHAT_START_MESSAGE || content === CHAT_START_MESSAGE_LEGACY;
}

function isAreaSelectPrompt(content: string): boolean {
  return (
    content === "先に希望エリアを選んでにゃ" ||
    content === "先に希望エリアを選択してください"
  );
}

function createAreaStartMessage(): ChatMessage {
  return {
    id: createId(),
    role: "bot",
    content: CHAT_START_MESSAGE,
  };
}

function NightKunAvatar() {
  return (
    <Image
      src={NIGHT_KUN_IMAGE}
      alt=""
      width={32}
      height={32}
      className="mt-0.5 h-8 w-8 shrink-0 rounded-full border border-gold/30 bg-white object-cover"
      sizes="32px"
      aria-hidden
    />
  );
}

/** 入力中表示は常にこの1箇所だけ */
function TypingIndicator() {
  return (
    <div className="flex items-start gap-2" aria-live="polite">
      <NightKunAvatar />
      <div className="rounded-2xl border border-gold/20 bg-white px-3 py-2 text-sm text-muted">
        入力中...
      </div>
    </div>
  );
}

function shouldShowRecommendLink(
  message: ChatMessage,
  messages: ChatMessage[],
  messageIndex: number,
): boolean {
  if (message.role !== "bot") return false;
  if (!message.content.trim()) return false;
  if (message.recommendations && message.recommendations.length > 0) return false;
  if (isChatStartMessage(message.content)) return false;
  if (isAreaSelectPrompt(message.content)) return false;
  if (message.content.startsWith("エリアを「")) return false;

  const hasPriorUser = messages
    .slice(0, messageIndex)
    .some((item) => item.role === "user");

  return hasPriorUser;
}

function loadStoredState(): StoredChatState {
  if (typeof window === "undefined") {
    return { step: "area", selectedAreas: [], messages: [] };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { step: "area", selectedAreas: [], messages: [] };
    }
    const parsed = JSON.parse(raw) as Partial<StoredChatState>;
    const step = parsed.step === "chat" ? "chat" : "area";
    const selectedAreas = Array.isArray(parsed.selectedAreas)
      ? parsed.selectedAreas.map(String)
      : [];
    const messages = Array.isArray(parsed.messages)
      ? parsed.messages.slice(-MAX_STORED_MESSAGES)
      : [];
    if (step === "chat" && selectedAreas.length === 0) {
      return { step: "area", selectedAreas: [], messages: [] };
    }
    return { step, selectedAreas, messages };
  } catch {
    return { step: "area", selectedAreas: [], messages: [] };
  }
}

function saveState(state: StoredChatState) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      step: state.step,
      selectedAreas: state.selectedAreas,
      messages: state.messages.slice(-MAX_STORED_MESSAGES),
    }),
  );
}

function isNoiseForApi(message: ChatMessage): boolean {
  if (!message.content.trim()) return true;
  if (isChatStartMessage(message.content)) return true;
  if (isAreaSelectPrompt(message.content)) return true;
  if (message.content.startsWith("エリアを「")) return true;
  if (
    message.recommendations &&
    message.recommendations.length > 0 &&
    (message.content.includes("見つかりました") ||
      message.content.includes("見つかりませんでした"))
  ) {
    return true;
  }
  return false;
}

function toApiMessages(messages: ChatMessage[]) {
  return messages
    .filter((message) => message.role === "user" || message.role === "bot")
    .filter((message) => !isNoiseForApi(message))
    .slice(-MAX_API_HISTORY)
    .map((message) => ({
      role: message.role === "bot" ? ("assistant" as const) : ("user" as const),
      content: message.content,
    }));
}

function RecommendationCard({ item }: { item: ChatRecommendation }) {
  return (
    <div className="w-full overflow-hidden rounded-xl border border-gold/25 bg-white text-left shadow-sm">
      {item.imageUrl ? (
        <div className="relative aspect-[16/9] w-full bg-zinc-100">
          <Image
            src={item.imageUrl}
            alt={item.shopName}
            fill
            className="object-cover"
            sizes="320px"
            unoptimized
          />
        </div>
      ) : (
        <div className="flex aspect-[16/9] w-full items-center justify-center bg-gradient-to-br from-ivory to-gold/10 text-xs text-muted">
          店舗画像なし
        </div>
      )}
      <div className="p-3">
        <p className="font-semibold text-charcoal">{item.shopName}</p>
        <p className="mt-0.5 text-xs text-muted">
          {item.area} / {formatDistrictLabel(item.district)} / {item.jobType}
        </p>
        <p className="mt-1 text-sm font-medium text-gold-dark">{item.salary}</p>
        <p className="mt-2 text-xs leading-relaxed text-charcoal/80">{item.reason}</p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Link
            href={`/jobs/${item.id}`}
            onClick={() => {
              window.dispatchEvent(new CustomEvent("wn:close-chat"));
            }}
            className="rounded-full border border-gold/40 px-3 py-2 text-center text-xs font-medium text-gold-dark hover:bg-ivory"
          >
            求人詳細を見る
          </Link>
          <a
            href={item.lineUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full bg-[#06C755] px-3 py-2 text-center text-xs font-medium text-white hover:opacity-90"
          >
            LINEで相談
          </a>
        </div>
      </div>
    </div>
  );
}

export function ChatBot() {
  const pathname = usePathname();
  const { isLoggedIn, ready } = useUserSession();
  const [open, setOpen] = useState(false);
  const [memberGateOpen, setMemberGateOpen] = useState(false);
  const [step, setStep] = useState<ChatStep>("area");
  const [selectedAreas, setSelectedAreas] = useState<string[]>([]);
  const [draftAreas, setDraftAreas] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  /** 入力中インジケータはこれ1つだけ（返信開始で false） */
  const [awaitingBotReply, setAwaitingBotReply] = useState(false);
  const [quickReplies, setQuickReplies] = useState<string[]>([
    ...INITIAL_QUICK_REPLIES,
  ]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [scrollAnchor, setScrollAnchor] = useState<{
    kind: "user-question" | "recommendations";
    messageId: string;
  } | null>(null);
  const messageRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const recommendTitleRefs = useRef<Map<string, HTMLParagraphElement>>(new Map());
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const bodyScrollLockRef = useRef(0);
  const bodyScrollPreviousRef = useRef<{
    overflow: string;
    position: string;
    top: string;
    left: string;
    right: string;
    width: string;
  } | null>(null);

  const unlockBodyScroll = useCallback(() => {
    const snapshot = bodyScrollPreviousRef.current;
    if (!snapshot) return;
    const { style } = document.body;
    style.overflow = snapshot.overflow || "";
    style.position = snapshot.position || "";
    style.top = snapshot.top || "";
    style.left = snapshot.left || "";
    style.right = snapshot.right || "";
    style.width = snapshot.width || "";
    bodyScrollPreviousRef.current = null;
    window.scrollTo(0, bodyScrollLockRef.current);
  }, []);

  const closeChat = useCallback(() => {
    // メニュー操作より先にロック解除できるよう、state更新前に即時解除する
    unlockBodyScroll();
    setOpen(false);
  }, [unlockBodyScroll]);

  const attemptOpenChat = useCallback(() => {
    if (!ready) return;
    if (!isLoggedIn) {
      setMemberGateOpen(true);
      return;
    }
    setOpen(true);
  }, [isLoggedIn, ready]);

  // レイアウト常駐のため、ルート変更時に必ず閉じる（オーバーレイ／bodyロック残留防止）
  useEffect(() => {
    unlockBodyScroll();
    setOpen(false);
    setMemberGateOpen(false);
  }, [pathname, unlockBodyScroll]);

  useEffect(() => {
    function handleOpenChat() {
      attemptOpenChat();
    }
    function handleCloseChat() {
      closeChat();
    }

    window.addEventListener("wn:open-chat", handleOpenChat);
    window.addEventListener("wn:close-chat", handleCloseChat);
    return () => {
      window.removeEventListener("wn:open-chat", handleOpenChat);
      window.removeEventListener("wn:close-chat", handleCloseChat);
    };
  }, [attemptOpenChat, closeChat]);

  const scrollToAnchor = useCallback(
    (anchor: { kind: "user-question" | "recommendations"; messageId: string }) => {
      const container = messagesContainerRef.current;
      const element =
        anchor.kind === "recommendations"
          ? recommendTitleRefs.current.get(anchor.messageId)
          : messageRefs.current.get(anchor.messageId);

      if (!element || !container) return;

      const containerRect = container.getBoundingClientRect();
      const elementRect = element.getBoundingClientRect();
      const nextTop =
        container.scrollTop + (elementRect.top - containerRect.top) - 8;

      container.scrollTo({
        top: Math.max(0, nextTop),
        behavior: "smooth",
      });
    },
    [],
  );

  useEffect(() => {
    const stored = loadStoredState();
    setStep(stored.step);
    setSelectedAreas(stored.selectedAreas);
    setDraftAreas(stored.selectedAreas);
    setMessages(
      stored.messages.length > 0
        ? stored.messages
        : stored.step === "chat"
          ? [createAreaStartMessage()]
          : [],
    );
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) {
      saveState({ step, selectedAreas, messages });
    }
  }, [step, selectedAreas, messages, hydrated]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const scrollY = window.scrollY;
    bodyScrollLockRef.current = scrollY;
    const { style } = document.body;
    const previous = {
      overflow: style.overflow,
      position: style.position,
      top: style.top,
      left: style.left,
      right: style.right,
      width: style.width,
    };
    bodyScrollPreviousRef.current = previous;

    style.overflow = "hidden";
    style.position = "fixed";
    style.top = `-${scrollY}px`;
    style.left = "0";
    style.right = "0";
    style.width = "100%";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        unlockBodyScroll();
        setOpen(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      // closeChat で既に解除済みなら何もしない
      if (!bodyScrollPreviousRef.current) return;
      style.overflow = previous.overflow;
      style.position = previous.position;
      style.top = previous.top;
      style.left = previous.left;
      style.right = previous.right;
      style.width = previous.width;
      bodyScrollPreviousRef.current = null;
      window.scrollTo(0, bodyScrollLockRef.current);
    };
  }, [open, unlockBodyScroll]);

  // アンマウント時の保険（通常は layout 常駐だが、cleanup漏れを防ぐ）
  useEffect(() => {
    return () => {
      unlockBodyScroll();
    };
  }, [unlockBodyScroll]);

  useEffect(() => {
    if (!open || step !== "chat") return;
    if (window.matchMedia("(pointer: fine)").matches) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 200);
      return () => window.clearTimeout(timer);
    }
  }, [open, step]);

  useEffect(() => {
    if (!scrollAnchor) return;
    if (loading && scrollAnchor.kind !== "user-question") return;

    const frameId = window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        scrollToAnchor(scrollAnchor);
        setScrollAnchor(null);
      }, 80);
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [scrollAnchor, loading, messages, scrollToAnchor]);

  const toggleDraftArea = useCallback((area: string) => {
    setDraftAreas((current) =>
      current.includes(area)
        ? current.filter((item) => item !== area)
        : [...current, area],
    );
  }, []);

  const startChatWithAreas = useCallback(() => {
    if (draftAreas.length === 0) return;
    const areas = [...draftAreas];
    setSelectedAreas(areas);
    setStep("chat");
    setQuickReplies([...INITIAL_QUICK_REPLIES]);
    setMessages((current) => {
      if (current.length === 0) {
        return [createAreaStartMessage()];
      }
      return [
        ...current,
        {
          id: createId(),
          role: "bot",
          content: applyCatSpeechStyle(
            `エリアを「${areas.map(formatDistrictLabel).join("、")}」に変更したにゃ`,
          ),
        },
      ];
    });
  }, [draftAreas]);

  const goToAreaSelection = useCallback(() => {
    setDraftAreas(selectedAreas);
    setStep("area");
  }, [selectedAreas]);

  const resetConversation = useCallback(() => {
    setStep("area");
    setSelectedAreas([]);
    setDraftAreas([]);
    setMessages([]);
    setInput("");
    setAwaitingBotReply(false);
    setQuickReplies([...INITIAL_QUICK_REPLIES]);
    saveState({ step: "area", selectedAreas: [], messages: [] });
  }, []);

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || loading || step !== "chat") return;

      setLoading(true);
      setAwaitingBotReply(true);

      const userMessage: ChatMessage = {
        id: createId(),
        role: "user",
        content: trimmed,
      };

      const historyForApi = toApiMessages([...messages, userMessage]);
      const botMessageId = createId();

      setMessages((current) => [...current, userMessage]);
      setInput("");
      setScrollAnchor({ kind: "user-question", messageId: userMessage.id });

      let latestBotText = "";

      const setBotContent = (content: string) => {
        const styled = applyCatSpeechStyle(content);
        latestBotText = styled;
        setAwaitingBotReply(false);
        setMessages((current) => {
          const exists = current.some((message) => message.id === botMessageId);
          if (!exists) {
            return [
              ...current,
              { id: botMessageId, role: "bot", content: styled },
            ];
          }
          return current.map((message) =>
            message.id === botMessageId
              ? { ...message, content: styled }
              : message,
          );
        });
      };

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: historyForApi,
            selectedAreas,
            stream: true,
          }),
        });

        if (response.status === 401) {
          setAwaitingBotReply(false);
          setOpen(false);
          setMemberGateOpen(true);
          return;
        }

        const contentType = response.headers.get("content-type") ?? "";

        if (contentType.includes("application/json")) {
          const data = (await response.json()) as {
            reply?: string;
            message?: string;
          };

          if (!response.ok) {
            throw new Error(data.message ?? "送信に失敗したにゃ");
          }

          setBotContent(
            data.reply ?? "ごめんにゃ もう一度送ってみてにゃ",
          );
        } else {
          if (!response.ok || !response.body) {
            throw new Error("送信に失敗したにゃ");
          }

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let accumulated = "";

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            accumulated += decoder.decode(value, { stream: true });
            if (accumulated.trim()) {
              setBotContent(accumulated);
            }
          }

          accumulated += decoder.decode();
          const finalText = accumulated.trim();
          if (!finalText) {
            setBotContent(
              "うまく答えられなかったにゃ 時間をおいてもう一度試してみてにゃ",
            );
          } else {
            setBotContent(finalText);
          }
        }

        if (latestBotText) {
          setQuickReplies(
            suggestFollowUpQuestions(trimmed, latestBotText, 3),
          );
        }

        setScrollAnchor({ kind: "user-question", messageId: userMessage.id });
      } catch (error) {
        setBotContent(
          applyCatSpeechStyle(
            error instanceof Error
              ? error.message
              : "うまく答えられなかったにゃ 時間をおいてもう一度試してみてにゃ",
          ),
        );
        if (latestBotText) {
          setQuickReplies(
            suggestFollowUpQuestions(trimmed, latestBotText, 3),
          );
        }
        setScrollAnchor({ kind: "user-question", messageId: userMessage.id });
      } finally {
        setAwaitingBotReply(false);
        setLoading(false);
      }
    },
    [loading, messages, selectedAreas, step],
  );

  const showRecommendations = useCallback(async () => {
    if (loading) return;

    if (selectedAreas.length === 0) {
      setMessages((current) => [
        ...current,
        {
          id: createId(),
          role: "bot",
          content: "先に希望エリアを選んでにゃ",
        },
      ]);
      goToAreaSelection();
      return;
    }

    setLoading(true);
    setAwaitingBotReply(true);

    try {
      const response = await fetch("/api/chat/recommendations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          selectedAreas,
          messages: toApiMessages(messages),
        }),
      });

      const data = (await response.json()) as {
        recommendations?: ChatRecommendation[];
        message?: string;
      };

      if (response.status === 401) {
        setAwaitingBotReply(false);
        setOpen(false);
        setMemberGateOpen(true);
        return;
      }

      if (!response.ok) {
        throw new Error(data.message ?? "おすすめ店舗の取得に失敗したにゃ");
      }

      const recommendations = data.recommendations ?? [];
      const botMessageId = createId();
      const content = applyCatSpeechStyle(
        recommendations.length > 0
          ? `ご希望のエリアで${recommendations.length}件見つかったにゃ`
          : "条件に合う店舗が見つからなかったにゃ エリアや希望を変えてみてにゃ",
      );

      setAwaitingBotReply(false);
      setMessages((current) => [
        ...current,
        {
          id: botMessageId,
          role: "bot",
          content,
          recommendations,
        },
      ]);
      if (recommendations.length > 0) {
        setScrollAnchor({ kind: "recommendations", messageId: botMessageId });
      } else {
        setScrollAnchor({ kind: "user-question", messageId: botMessageId });
      }
    } catch (error) {
      const botMessageId = createId();
      setAwaitingBotReply(false);
      setMessages((current) => [
        ...current,
        {
          id: botMessageId,
          role: "bot",
          content: applyCatSpeechStyle(
            error instanceof Error
              ? error.message
              : "おすすめ店舗の取得に失敗したにゃ 時間をおいてもう一度試してみてにゃ",
          ),
        },
      ]);
      setScrollAnchor({ kind: "user-question", messageId: botMessageId });
    } finally {
      setAwaitingBotReply(false);
      setLoading(false);
    }
  }, [goToAreaSelection, loading, messages, selectedAreas]);

  const showQuickReplies =
    step === "chat" && !loading && !awaitingBotReply && quickReplies.length > 0;

  if (pathname.startsWith("/admin")) {
    return null;
  }

  return (
    <>
      {open ? (
        <>
          {/* ヘッダー下のみ覆う。ハンバーガー／ロゴ／マイページは操作可能 */}
          <div
            className="fixed inset-x-0 bottom-0 z-[80] bg-black/30"
            style={{ top: "3.5rem" }}
            onClick={closeChat}
            aria-hidden
          />
          <div
            className="chatbot-panel-slot pointer-events-none fixed inset-x-0 z-[85] flex justify-center"
            style={{
              top: "calc(3.5rem + 8px + env(safe-area-inset-top, 0px))",
            }}
          >
            <div
              className="pointer-events-auto flex w-full max-w-[700px] flex-col overflow-hidden rounded-[20px] border border-gold/30 bg-ivory shadow-2xl"
              style={{
                width: "calc(100% - 24px)",
                height: "min(86dvh, 900px)",
                maxHeight: "100%",
              }}
              role="dialog"
              aria-modal="true"
              aria-label="White Night相談Bot"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-2 border-b border-gold/20 bg-gradient-to-r from-gold to-gold-dark px-3 py-2.5 text-white sm:px-4 sm:py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">White Night相談Bot</p>
                  <p className="truncate text-xs text-white/80">
                    {step === "chat" && selectedAreas.length > 0
                      ? `エリア: ${selectedAreas.map(formatDistrictLabel).join("、")}`
                      : "夜職の相談"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={resetConversation}
                    className="rounded-full px-2 py-1 text-xs hover:bg-white/15"
                    title="会話をリセット"
                  >
                    リセット
                  </button>
                  <button
                    type="button"
                    onClick={closeChat}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-white/15"
                    aria-label="AI相談を閉じる"
                  >
                    <svg
                      className="h-6 w-6"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      aria-hidden
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                </div>
              </div>

              {step === "area" ? (
                <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 py-5">
                  <p className="text-sm font-medium text-charcoal">
                    まず希望エリアを選んでください。複数選択できます。
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    {CHAT_AREA_OPTIONS.map((area) => {
                      const selected = draftAreas.includes(area);
                      return (
                        <button
                          key={area}
                          type="button"
                          onClick={() => toggleDraftArea(area)}
                          className={`min-h-[48px] rounded-xl border px-3 py-3 text-sm font-medium transition ${
                            selected
                              ? "border-gold bg-gold text-white shadow-sm"
                              : "border-gold/30 bg-white text-charcoal hover:border-gold"
                          }`}
                        >
                          {formatDistrictLabel(area)}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    disabled={draftAreas.length === 0}
                    onClick={startChatWithAreas}
                    className="mt-5 w-full rounded-full bg-gradient-to-r from-gold to-gold-dark px-4 py-3 text-sm font-semibold text-white shadow-md disabled:opacity-50"
                  >
                    このエリアで相談を始める
                  </button>
                </div>
              ) : (
                <>
                  <div
                    ref={messagesContainerRef}
                    className="min-h-0 flex-1 space-y-3 overflow-y-auto overflow-x-hidden overscroll-contain px-3 py-4"
                  >
                    {messages.map((message, messageIndex) => (
                      <div
                        key={message.id}
                        ref={(element) => {
                          if (element) {
                            messageRefs.current.set(message.id, element);
                          } else {
                            messageRefs.current.delete(message.id);
                          }
                        }}
                        className={`scroll-mt-2 flex ${
                          message.role === "user"
                            ? "justify-end"
                            : "items-start justify-start gap-2"
                        }`}
                      >
                        {message.role === "bot" ? <NightKunAvatar /> : null}
                        <div
                          className={`min-w-0 rounded-2xl px-3 py-2 text-sm leading-relaxed ${
                            message.role === "user"
                              ? "max-w-[85%] whitespace-pre-wrap break-words bg-gold text-white [overflow-wrap:anywhere] sm:max-w-[80%]"
                              : "max-w-[calc(100%-2.5rem)] break-words border border-gold/20 bg-white text-charcoal [overflow-wrap:anywhere] sm:max-w-[calc(92%-2.5rem)]"
                          }`}
                        >
                          {message.role === "bot" ? (
                            <ChatMessageContent
                              content={applyCatSpeechStyle(message.content)}
                            />
                          ) : (
                            message.content
                          )}
                          {shouldShowRecommendLink(
                            message,
                            messages,
                            messageIndex,
                          ) && (
                            <button
                              type="button"
                              onClick={() => void showRecommendations()}
                              disabled={loading}
                              className="mt-3 inline-flex min-h-[44px] items-center py-1 text-sm font-medium text-gold-dark no-underline transition hover:underline disabled:opacity-50"
                            >
                              条件に合う店舗を見る →
                            </button>
                          )}
                          {message.recommendations &&
                            message.recommendations.length > 0 && (
                              <div className="mt-3 flex flex-col gap-3">
                                <p
                                  ref={(element) => {
                                    if (element) {
                                      recommendTitleRefs.current.set(
                                        message.id,
                                        element,
                                      );
                                    } else {
                                      recommendTitleRefs.current.delete(
                                        message.id,
                                      );
                                    }
                                  }}
                                  className="scroll-mt-2 text-sm font-semibold text-charcoal"
                                >
                                  おすすめ店舗
                                </p>
                                {message.recommendations.map((item) => (
                                  <RecommendationCard
                                    key={item.id}
                                    item={item}
                                  />
                                ))}
                              </div>
                            )}
                        </div>
                      </div>
                    ))}
                    {awaitingBotReply ? <TypingIndicator /> : null}
                    {showQuickReplies ? (
                      <div className="pt-1">
                        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
                          {quickReplies.map((reply) => (
                            <button
                              key={reply}
                              type="button"
                              disabled={loading || awaitingBotReply}
                              onClick={() => void sendMessage(reply)}
                              className="min-h-[40px] shrink-0 rounded-full border border-gold/35 bg-white px-3.5 py-2 text-xs font-medium text-charcoal shadow-sm transition hover:border-gold disabled:opacity-50"
                            >
                              {reply}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {!loading && (
                    <div className="shrink-0 border-t border-gold/15 px-3 py-2">
                      <button
                        type="button"
                        onClick={goToAreaSelection}
                        className="w-full py-1 text-xs text-muted hover:text-charcoal"
                      >
                        エリアを変更する
                      </button>
                    </div>
                  )}

                  <form
                    className="chat-bot-field flex shrink-0 gap-2 border-t border-gold/20 bg-white p-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                    }}
                  >
                    <input
                      ref={inputRef}
                      type="text"
                      enterKeyHint="send"
                      value={input}
                      onChange={(event) => setInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (
                          event.key === "Enter" &&
                          !event.nativeEvent.isComposing
                        ) {
                          event.preventDefault();
                          void sendMessage(input);
                        }
                      }}
                      placeholder="メッセージを入力..."
                      disabled={loading}
                      className="min-w-0 flex-1 rounded-full border border-gold/30 bg-ivory px-4 py-2.5 text-base outline-none focus:border-gold"
                      style={{ fontSize: 16 }}
                    />
                    <button
                      type="button"
                      disabled={loading || !input.trim()}
                      onClick={() => void sendMessage(input)}
                      className="shrink-0 rounded-full bg-gold px-4 py-2.5 text-base font-medium text-white disabled:opacity-50"
                    >
                      送信
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        </>
      ) : null}

      {!open ? (
        <div className="chatbot-fab-anchor">
          <button
            type="button"
            onClick={attemptOpenChat}
            className="chatbot-fab-button flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-r from-gold to-gold-dark text-white shadow-lg transition hover:scale-105 sm:h-12 sm:w-12"
            aria-label="White Night相談Botを開く"
            aria-expanded={false}
          >
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
              />
            </svg>
          </button>
        </div>
      ) : null}

      <MemberGateModal
        open={memberGateOpen}
        onClose={() => setMemberGateOpen(false)}
        title="AI相談はLINEログイン後に利用できます"
        description="LINEログインすると、相談履歴を保存しながらAIへ相談できます。"
        redirectPath={MEMBER_PATHS.consultation}
        action="consultation"
      />
    </>
  );
}
