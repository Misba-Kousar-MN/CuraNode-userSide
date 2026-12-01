"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { usePathname } from "next/navigation";
import Logo from "@/components/Logo";
import { API_BASE_URL } from "@/lib/config";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  disclaimer?: string;
  isError?: boolean;
  failed?: boolean;
  retryPrompt?: string;
}

const STORAGE_KEY = "curanode_chat_messages_v1";
const MAX_STORED_MESSAGES = 30;
const REQUEST_TIMEOUT_MS = 27000;

const INITIAL_MESSAGE: ChatMessage = {
  id: "welcome",
  role: "assistant",
  content:
    "Hi! I'm the CuraNode Support Assistant. Ask me how injury triage, GPS permissions, hospital ranking, tracking statuses, or cancellation work.",
  disclaimer:
    "Support guide only — not medical advice. For urgent injuries, click \"Initiate Medical Emergency Triage\" or contact local emergency services.",
};

const QUICK_PROMPTS = [
  "How does CuraNode work?",
  "What do severity scores mean?",
  "Camera or GPS not working",
];

const LEGACY_FALLBACK_REPLIES = new Set([
  "The assistant is temporarily busy due to high demand. Please wait a moment and try again, or use \"Initiate Medical Emergency Triage\" directly if you need urgent help.",
  "The AI chat assistant is currently unavailable because the AI service is not configured. You can still use \"Initiate Medical Emergency Triage\" directly or call local emergency services for urgent care.",
  "The assistant took too long to respond. Please try again in a moment. For urgent help, use \"Initiate Medical Emergency Triage\" or call local emergency services immediately.",
  "I am temporarily unable to answer right now. Please try again shortly, or use \"Initiate Medical Emergency Triage\" / call local emergency services if this is urgent.",
  "I could not generate a response right now. If this is a medical emergency, please click \"Initiate Medical Emergency Triage\" or contact local emergency services immediately.",
]);

function renderInlineMarkdown(text: string, isUser = false): React.ReactNode {
  const tokenRegex = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*)/g;
  const parts = text.split(tokenRegex);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong
          key={index}
          className={`font-semibold ${isUser ? "text-white" : "text-[#0B2227]"}`}
        >
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={index}
          className={`font-mono text-[11px] px-1 py-0.5 rounded ${
            isUser
              ? "bg-white/15 text-white"
              : "bg-[#F4FAF9] border border-[#E1F2EE] text-[#087F7B]"
          }`}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={index} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={index}>{part}</React.Fragment>;
  });
}

function renderFormattedMessage(content: string, isUser = false): React.ReactNode {
  const normalized = content.replace(/\r\n/g, "\n").trim();
  if (!normalized) return null;

  const lines = normalized.split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      blocks.push(
        <h3
          key={`h-${blockKey++}`}
          className={`font-display text-[13px] font-semibold leading-snug pt-1 first:pt-0 ${
            isUser ? "text-white" : "text-[#112F35]"
          }`}
        >
          {renderInlineMarkdown(headingMatch[1], isUser)}
        </h3>
      );
      i += 1;
      continue;
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      const items: string[] = [];
      while (i < lines.length) {
        const nextTrimmed = lines[i].trim();
        const m = nextTrimmed.match(/^[-*•]\s+(.+)$/);
        if (!m) break;
        items.push(m[1]);
        i += 1;
      }
      blocks.push(
        <ul
          key={`ul-${blockKey++}`}
          className="list-disc pl-5 space-y-1.5 text-[12.5px] leading-[1.55]"
        >
          {items.map((item, idx) => (
            <li key={idx} className="break-words pl-0.5">
              {renderInlineMarkdown(item, isUser)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    const orderedMatch = trimmed.match(/^(\d+)[.)]\s+(.+)$/);
    if (orderedMatch) {
      const startNum = parseInt(orderedMatch[1], 10) || 1;
      const items: string[] = [];
      while (i < lines.length) {
        const nextTrimmed = lines[i].trim();
        const m = nextTrimmed.match(/^\d+[.)]\s+(.+)$/);
        if (!m) break;
        items.push(m[1]);
        i += 1;
      }
      blocks.push(
        <ol
          key={`ol-${blockKey++}`}
          start={startNum}
          className="list-decimal pl-5 space-y-1.5 text-[12.5px] leading-[1.55]"
        >
          {items.map((item, idx) => (
            <li key={idx} className="break-words pl-0.5">
              {renderInlineMarkdown(item, isUser)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length) {
      const nextTrimmed = lines[i].trim();
      if (
        !nextTrimmed ||
        /^#{1,4}\s+/.test(nextTrimmed) ||
        /^[-*•]\s+/.test(nextTrimmed) ||
        /^\d+[.)]\s+/.test(nextTrimmed)
      ) {
        break;
      }
      paraLines.push(nextTrimmed);
      i += 1;
    }

    if (paraLines.length > 0) {
      blocks.push(
        <p key={`p-${blockKey++}`} className="text-[12.5px] leading-[1.55] break-words">
          {paraLines.map((line, lineIdx) => (
            <React.Fragment key={lineIdx}>
              {lineIdx > 0 && <br />}
              {renderInlineMarkdown(line, isUser)}
            </React.Fragment>
          ))}
        </p>
      );
    }
  }

  return <div className="space-y-2">{blocks}</div>;
}

function buildConversationHistory(list: ChatMessage[]) {
  const validTurns: { role: "user" | "assistant"; content: string }[] = [];
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    if (m.id === "welcome" || m.isError || m.failed) continue;
    if (m.role === "user") {
      // Only include user messages that already have a successful assistant reply
      const next = list[i + 1];
      if (!next || next.role !== "assistant" || next.isError) continue;
    }
    validTurns.push({ role: m.role, content: m.content });
  }
  return validTurns.slice(-10);
}

export default function ChatWidget() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_MESSAGE]);
  const [inputValue, setInputValue] = useState("");
  const [isSending, setIsSending] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const isSendingRef = useRef(false);
  const hasHydratedRef = useRef(false);
  const requestSeqRef = useRef(0);
  const clearedSeqRef = useRef(0);

  // Hydrate valid conversation turns from sessionStorage after mount
  useEffect(() => {
    let hydrateTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      const saved = window.sessionStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as ChatMessage[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          const validSaved = parsed.filter(
            (m) =>
              m &&
              (m.role === "user" || m.role === "assistant") &&
              typeof m.content === "string" &&
              m.content.trim().length > 0 &&
              !m.isError &&
              !m.failed &&
              !LEGACY_FALLBACK_REPLIES.has(m.content.trim())
          );
          const cleanSaved = validSaved.filter((m, idx, arr) => {
            if (m.id === "welcome") return true;
            if (m.role === "user") {
              const next = arr[idx + 1];
              return Boolean(next && next.role === "assistant");
            }
            return true;
          });
          if (cleanSaved.length > 1) {
            hydrateTimer = setTimeout(() => {
              hasHydratedRef.current = true;
              setMessages(cleanSaved.slice(-MAX_STORED_MESSAGES));
            }, 0);
            return () => {
              if (hydrateTimer) clearTimeout(hydrateTimer);
            };
          }
        }
      }
    } catch {
      // Ignore storage read errors in restricted browser contexts
    }
    hasHydratedRef.current = true;
    return undefined;
  }, []);

  // Persist successful messages across navigation/refresh without restoring cleared or failed state
  useEffect(() => {
    if (!hasHydratedRef.current) return;
    try {
      const nonError = messages.filter((m) => !m.isError && !m.failed);
      const persistable = nonError
        .filter((m, idx, arr) => {
          if (m.id === "welcome") return true;
          if (m.role === "user") {
            const next = arr[idx + 1];
            return Boolean(next && next.role === "assistant");
          }
          return true;
        })
        .slice(-MAX_STORED_MESSAGES);
      if (persistable.length <= 1) {
        window.sessionStorage.removeItem(STORAGE_KEY);
      } else {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(persistable));
      }
    } catch {
      // Ignore storage write errors
    }
  }, [messages]);

  // Scroll to bottom when messages change or drawer opens
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen, isSending]);

  // Focus input when opened & support Escape key to close
  useEffect(() => {
    if (!isOpen) return;
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 60);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  // Abort any in-flight chat request on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const sendMessage = useCallback(
    async (rawText: string, options?: { retryErrorId?: string }) => {
      const trimmed = rawText.trim();
      if (!trimmed || isSendingRef.current) return;

      isSendingRef.current = true;
      setIsSending(true);

      const requestSeq = ++requestSeqRef.current;
      const userMsgId = `user-${Date.now()}-${requestSeq}`;
      const userMsg: ChatMessage = {
        id: userMsgId,
        role: "user",
        content: trimmed,
      };

      const baseMessages = options?.retryErrorId
        ? messages.filter((m) => m.id !== options.retryErrorId)
        : messages;
      const historySnapshot = buildConversationHistory(baseMessages);

      setMessages((prev) => {
        const filtered = options?.retryErrorId
          ? prev.filter((m) => m.id !== options.retryErrorId)
          : prev;
        // Avoid duplicating the user message when retrying the most recent failed turn
        const last = filtered[filtered.length - 1];
        if (options?.retryErrorId && last?.role === "user" && last.content === trimmed) {
          return filtered.map((m, idx) =>
            idx === filtered.length - 1 ? { ...m, failed: false } : m
          );
        }
        return [...filtered, userMsg].slice(-MAX_STORED_MESSAGES);
      });

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      let timedOut = false;
      const timeoutId = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, REQUEST_TIMEOUT_MS);

      try {
        const response = await fetch(`${API_BASE_URL}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            message: trimmed,
            history: historySnapshot,
            context: {
              pathname: pathname || "/",
            },
          }),
        });

        if (!response.ok) {
          let detail = `Unable to reach the CuraNode assistant (HTTP ${response.status}).`;
          try {
            const errJson = (await response.json()) as { detail?: string };
            if (typeof errJson.detail === "string" && errJson.detail.trim()) {
              detail = errJson.detail.trim();
            }
          } catch {
            // Keep HTTP status fallback detail when error body is not JSON
          }
          throw new Error(detail);
        }

        let data: { reply?: unknown; disclaimer?: unknown; fallback?: unknown };
        try {
          data = (await response.json()) as {
            reply?: unknown;
            disclaimer?: unknown;
            fallback?: unknown;
          };
        } catch {
          throw new Error("Received an invalid response format from the assistant.");
        }

        if (
          !data ||
          typeof data.reply !== "string" ||
          !data.reply.trim() ||
          data.fallback === true
        ) {
          const fallbackDetail =
            typeof data?.reply === "string" && data.reply.trim()
              ? data.reply.trim()
              : "The AI assistant could not generate a valid response. Please try again.";
          throw new Error(fallbackDetail);
        }

        // Ignore response if conversation was cleared while in-flight
        if (requestSeq <= clearedSeqRef.current) return;

        const assistantMsg: ChatMessage = {
          id: `assistant-${Date.now()}-${requestSeq}`,
          role: "assistant",
          content: data.reply.trim(),
          disclaimer:
            typeof data.disclaimer === "string" && data.disclaimer.trim()
              ? data.disclaimer.trim()
              : undefined,
        };

        setMessages((prev) => [...prev, assistantMsg].slice(-MAX_STORED_MESSAGES));
        setInputValue("");
      } catch (err: unknown) {
        // Silently ignore aborts triggered by Clear or component unmount
        if (requestSeq <= clearedSeqRef.current) return;
        const isAbort = err instanceof Error && err.name === "AbortError";
        if (isAbort && !timedOut) return;

        const errorText = timedOut
          ? "The assistant timed out while responding. Your message has been kept below so you can retry."
          : err instanceof Error && err.message
          ? err.message
          : "Unable to connect to the assistant service. Please check your connection and retry.";

        // Preserve failed question in input so user does not have to retype it
        setInputValue(trimmed);
        setMessages((prev) => {
          const markedPrev = prev.map((m) =>
            m.id === userMsgId || (m.role === "user" && m.content === trimmed)
              ? { ...m, failed: true }
              : m
          );
          return [
            ...markedPrev,
            {
              id: `error-${Date.now()}-${requestSeq}`,
              role: "assistant" as const,
              content: errorText,
              isError: true,
              retryPrompt: trimmed,
            },
          ].slice(-MAX_STORED_MESSAGES);
        });
      } finally {
        clearTimeout(timeoutId);
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        if (requestSeq > clearedSeqRef.current) {
          isSendingRef.current = false;
          setIsSending(false);
        }
      }
    },
    [messages, pathname]
  );

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendMessage(inputValue);
  };

  const handleClearChat = () => {
    clearedSeqRef.current = requestSeqRef.current;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    isSendingRef.current = false;
    setIsSending(false);
    setInputValue("");
    setMessages([INITIAL_MESSAGE]);
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
  };

  return (
    <>
      {/* Floating Launcher Button (z-40 sits below z-50 emergency modals on Home) */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open CuraNode Support Assistant"
          className="fixed bottom-3.5 right-4 z-40 h-11 px-4 rounded-full bg-gradient-to-r from-[#19B5B1] to-[#087F7B] hover:from-[#087F7B] hover:to-[#066562] text-white shadow-md hover:shadow-lg border border-white/25 flex items-center space-x-2 transition-all duration-200 cursor-pointer active:scale-[0.98] focus:outline-none focus:ring-4 focus:ring-[#19B5B1]/25"
        >
          <svg
            className="w-4 h-4 shrink-0"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2.2"
              d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"
            />
          </svg>
          <span className="font-ui text-xs font-bold tracking-tight whitespace-nowrap">
            CuraNode Help
          </span>
        </button>
      )}

      {/* Floating Responsive Chat Window */}
      {isOpen && (
        <aside
          role="dialog"
          aria-label="CuraNode Support Assistant"
          className="fixed bottom-4 right-4 z-[60] w-[calc(100vw-2rem)] sm:w-[380px] h-[min(520px,calc(100dvh-2rem))] bg-white rounded-2xl border border-[#E1F2EE] shadow-xl flex flex-col overflow-hidden"
        >
          {/* Chat Header */}
          <div className="px-4 py-3 bg-white border-b border-[#E1F2EE] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center space-x-2.5 min-w-0">
              <Logo iconOnly size="sm" />
              <div className="min-w-0 text-left">
                <h2 className="font-display text-sm font-bold text-[#112F35] truncate leading-tight">
                  CuraNode Assistant
                </h2>
                <div className="flex items-center space-x-1.5 mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#22B573] shrink-0" />
                  <span className="font-ui text-[11px] font-medium text-[#64748B] truncate">
                    Patient Support Assistant
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center space-x-1 shrink-0">
              <button
                type="button"
                onClick={handleClearChat}
                title="Clear conversation"
                className="font-ui text-xs font-medium text-[#64748B] hover:text-[#112F35] hover:bg-[#F4FAF9] px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#19B5B1]/20"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close assistant"
                className="rounded-lg p-1.5 text-[#64748B] hover:text-[#112F35] hover:bg-[#F4FAF9] transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#19B5B1]/20"
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2.2"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>
          </div>

          {/* Compact Non-Clinical Safety Notice */}
          <div className="px-3.5 py-2 bg-[#F4FAF9] border-b border-[#E1F2EE] flex items-start space-x-2 shrink-0 text-left">
            <svg
              className="w-3.5 h-3.5 text-[#087F7B] shrink-0 mt-0.5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
              />
            </svg>
            <p className="text-[11px] font-body text-[#475569] leading-snug">
              App guidance only — not medical advice. For emergencies, start{" "}
              <span className="font-semibold text-[#112F35]">
                Medical Emergency Triage
              </span>{" "}
              or contact local emergency services.
            </p>
          </div>

          {/* Messages Feed */}
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar bg-[#F8FFFD] px-3.5 py-3.5 space-y-3 text-left">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 font-body break-words overflow-hidden ${
                    msg.role === "user"
                      ? "bg-[#087F7B] text-white rounded-br-sm"
                      : msg.isError
                      ? "bg-rose-50 border border-rose-200 text-rose-800 rounded-bl-sm"
                      : "bg-white border border-[#E1F2EE] text-[#112F35] rounded-bl-sm"
                  }`}
                >
                  {renderFormattedMessage(msg.content, msg.role === "user")}
                  {msg.isError && msg.retryPrompt && (
                    <div className="mt-2 pt-1.5 border-t border-rose-200/70">
                      <button
                        type="button"
                        disabled={isSending}
                        onClick={() =>
                          void sendMessage(msg.retryPrompt!, {
                            retryErrorId: msg.id,
                          })
                        }
                        className="font-ui text-[11px] font-semibold underline text-rose-800 hover:text-rose-950 disabled:opacity-50 cursor-pointer"
                      >
                        Retry
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}

            {/* Quick-start suggestions on fresh chat */}
            {messages.length === 1 && !isSending && (
              <div className="pt-0.5 flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="font-ui text-[11px] font-semibold text-[#087F7B] bg-[#EAF8F5] hover:bg-[#DDF4EF] border border-[#BDE9E4] px-2.5 py-1 rounded-full transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            {isSending && (
              <div className="flex items-start">
                <div className="bg-white border border-[#E1F2EE] rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs font-body text-[#64748B] flex items-center space-x-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#19B5B1] animate-pulse" />
                  <span>Thinking...</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={handleSubmit}
            className="p-3 bg-white border-t border-[#E1F2EE] flex items-center gap-2 shrink-0"
          >
            <input
              ref={inputRef}
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Ask how CuraNode works..."
              maxLength={1000}
              disabled={isSending}
              aria-label="Chat message"
              className="flex-1 h-10 px-3.5 rounded-xl bg-[#F4FAF9] border border-[#DCEBE8] focus:bg-white focus:border-[#19B5B1] focus:ring-2 focus:ring-[#19B5B1]/15 focus:outline-none text-xs font-ui text-[#112F35] placeholder:text-[#64748B] disabled:opacity-60 transition-colors"
            />
            <button
              type="submit"
              disabled={isSending || !inputValue.trim()}
              aria-label="Send message"
              className="h-10 px-4 rounded-xl bg-[#087F7B] hover:bg-[#066562] focus:outline-none focus:ring-2 focus:ring-[#19B5B1]/30 disabled:opacity-45 disabled:cursor-not-allowed text-white font-ui text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center shrink-0"
            >
              {isSending ? "..." : "Send"}
            </button>
          </form>
        </aside>
      )}
    </>
  );
}
