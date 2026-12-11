"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/contexts/AuthContext";
import { useRegisterZaneSidebar } from "@/contexts/ZaneSidebarContext";
import { useAnalytics } from "@/hooks/useAnalytics";
import { useAiChat } from "@/hooks/useAiChat";
import { useConversations } from "@/hooks/useConversations";
import { useSubjects } from "@/hooks/useSubjects";
import { useQuizzes } from "@/hooks/useQuizzes";
import { ChatHeader } from "@/components/ai/ChatHeader";
import { ChatContainer } from "@/components/ai/ChatContainer";
import { ChatInput } from "@/components/ai/ChatInput";
import { AIErrorBoundary } from "@/components/AIErrorBoundary";
import { useChatScroll } from "@/hooks/useChatScroll";
import { ArrowDown } from "lucide-react";
import { aiAssistant } from "@/lib/ai-assistant";
import {
  AI_PROMPT_MAX_CHARS,
  combinePromptWithAttachments,
  createPastedAttachment,
  type PastedAttachment,
} from "@/lib/ai/pasted-attachments";
import { toast } from "sonner";
import { useRouter } from '@/navigation';
import { initPuterDiagnostics } from "@/lib/puter";

const PuterSettingsModal = dynamic(
  () => import("@/components/ai/PuterSettingsModal"),
  {
    ssr: false,
  },
);

const LocalQuizPreviewModal = dynamic(
  () =>
    import("@/components/ai/LocalQuizPreviewModal").then(
      (mod) => mod.LocalQuizPreviewModal,
    ),
  {
    ssr: false,
  },
);

type LocalGeneratedQuiz = {
  id?: string;
  localId?: string;
  data?: {
    title?: string;
  };
};

export default function AiAssistantPage() {
  const t = useTranslations("aiAssistant");
  const { user } = useAuth();
  const { trackEvent } = useAnalytics();
  const router = useRouter();

  const {
    messages,
    messagesRef,
    isLoading,
    isReady,
    loadError,
    retryLoad,
    sendMessage,
    clearChat,
    mode,
    setMode,
    studentSelectedSubject,
    setStudentSelectedSubject,
    loadOlder,
    hasMoreOlder,
    loadingOlder,
    conversationId,
    switchConversation,
    deleteConversation,
    renameConversation,
    startNewConversation,
  } = useAiChat(user, trackEvent);

  // Spec 051/061: paged, mode-scoped conversation list bridged into the unified sidebar.
  const {
    conversations,
    loading: conversationsLoading,
    hasMore: conversationsHasMore,
    loadMore: loadMoreConversations,
    refresh: refreshConversations,
    renameLocal,
    removeLocal,
  } = useConversations(user, mode);

  const handleDeleteConversation = useCallback(
    async (id: string) => {
      removeLocal(id);
      await deleteConversation(id);
      await refreshConversations();
    },
    [deleteConversation, refreshConversations, removeLocal],
  );

  const handleRenameConversation = useCallback(
    async (id: string, title: string): Promise<boolean> => {
      const ok = await renameConversation(id, title);
      if (ok) {
        renameLocal(id, title);
      }
      return ok;
    },
    [renameConversation, renameLocal],
  );

  // When a signed-in user starts from a fresh/empty chat and sends their first
  // message, conversationId transitions null -> newId; refresh the sidebar list
  // so the new conversation appears immediately without extra mount fetches.
  const prevConversationIdRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const prev = prevConversationIdRef.current;
    prevConversationIdRef.current = conversationId;
    if (prev === null && conversationId !== null) {
      void refreshConversations();
    }
  }, [conversationId, refreshConversations]);

  useRegisterZaneSidebar({
    status: isLoading ? "working" : "idle",
    isSignedIn: Boolean(user?.id),
    conversations,
    activeId: conversationId,
    loading: conversationsLoading,
    hasMore: conversationsHasMore,
    loadMore: loadMoreConversations,
    refresh: refreshConversations,
    onSwitch: switchConversation,
    onDelete: handleDeleteConversation,
    onRename: handleRenameConversation,
    onNewChat: startNewConversation,
  });

  const [selectedModel, setSelectedModel] = useState(() => {
    if (typeof window !== "undefined") {
      return (
        localStorage.getItem("zane_ai_selected_model") || "claude-sonnet-4-6"
      );
    }
    return "claude-sonnet-4-6";
  });

  // Spec 012: every callback below is useCallback-stable so that typing (the
  // only state that changes per keystroke) re-renders just ChatInput — the
  // memoized ChatContainer and every ChatMessageItem keep their identities.
  const handleModelChange = useCallback((model: string) => {
    const isPuterBackedModel = model.startsWith("claude");
    if (isPuterBackedModel && typeof window !== "undefined") {
      const key = "puter_diagnostics_initialized";
      if (sessionStorage.getItem(key) !== "1") {
        initPuterDiagnostics();
        sessionStorage.setItem(key, "1");
      }
    }
    setSelectedModel(model);
    localStorage.setItem("zane_ai_selected_model", model);
  }, []);

  const isInitialState = messages.length === 0;

  const handleSuggestionClick = useCallback(
    async (suggestion: string) => {
      await sendMessage(suggestion, selectedModel);
    },
    [sendMessage, selectedModel],
  );

  const handleUiMessage = useCallback(
    async (content: string) => {
      await sendMessage(content, selectedModel);
    },
    [sendMessage, selectedModel],
  );

  // Retry on a failed response: re-send the last user prompt as a fresh
  // exchange (the old error bubble stays in the transcript as history).
  // The retry button only renders on the latest error bubble while not
  // loading, so no in-flight guard is needed here.
  // Reads messagesRef (not messages) so the identity holds while the transcript
  // streams — a messages dep would recreate this callback per streamed delta
  // and defeat the memoized ChatContainer (spec 036 Track A).
  const handleRetryLast = useCallback(() => {
    const lastUser = [...messagesRef.current].reverse().find((m) => m.type === "user");
    if (lastUser) void sendMessage(lastUser.content, selectedModel);
  }, [messagesRef, sendMessage, selectedModel]);

  const [generatedQuiz, setGeneratedQuiz] = useState<LocalGeneratedQuiz | null>(
    null,
  );

  // WS1 (spec 060): subjects + quizzes feed only ChatHeader's student_agent
  // pickers (they render when mode === "student_agent" or a generated quiz
  // exists — LocalQuizPreviewModal takes neither). Defer both fetches until
  // that state is actually active instead of paying the full-table quizzes
  // select on every page load; the first switch into the mode pays the fetch.
  const studentPickersActive =
    mode === "student_agent" || generatedQuiz !== null;
  const { subjects: studentSubjects } = useSubjects({
    enabled: studentPickersActive,
  });
  const [studentSelectedQuizId, setStudentSelectedQuizId] = useState("");
  const { quizzes: studentQuizzes, loading: studentQuizzesLoading } =
    useQuizzes({ enabled: studentPickersActive });

  const [isSummarizing, setIsSummarizing] = useState(false);
  const [showPuterSettings, setShowPuterSettings] = useState(false);
  const [showGeneratedQuizModal, setShowGeneratedQuizModal] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null!);

  // Spec 011: stick-when-near-bottom scrolling (streaming + new messages),
  // instant jump to the newest message after a history sync, and the
  // isNearBottom flag that drives the scroll-to-end pill.
  const {
    containerRef: messagesContainerRef,
    isNearBottom,
    stickToBottom,
  } = useChatScroll(messages);

  const [inputMessage, setInputMessage] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null!);

  // Smart Paste Canvas (spec 022): large pastes become attachment objects
  // held alongside the typed prompt. The AI payload is a plain string
  // (Puter primary path), so attachments are injected as document blocks.
  const [pastedAttachments, setPastedAttachments] = useState<PastedAttachment[]>([]);

  const handleAddPastedText = useCallback((text: string) => {
    setPastedAttachments((prev) => [...prev, createPastedAttachment(text)]);
  }, []);

  const handleRemoveAttachment = useCallback((id: string) => {
    setPastedAttachments((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const handleSendMessage = useCallback(async () => {
    if (!inputMessage.trim() && pastedAttachments.length === 0) return;
    const content = combinePromptWithAttachments(inputMessage, pastedAttachments);
    if (content.length > AI_PROMPT_MAX_CHARS) {
      toast.error(t("promptTooLong"));
      return;
    }
    setInputMessage("");
    setPastedAttachments([]);
    await sendMessage(content, selectedModel);
  }, [inputMessage, pastedAttachments, sendMessage, selectedModel, t]);

  const handleSummarizeChat = useCallback(async () => {
    try {
      setIsSummarizing(true);

      let analysis;
      if (mode === "student_agent") {
        if (!studentSelectedSubject) {
          toast.error(t("selectSubjectForSummary"));
          return;
        }
        // Use the messages as context for student agent too if relevant,
        // but the method expects subject + context.
        // For now, let's use the current chat as context for the academic summary.
        const context = messages.map((m) => m.content).join("\n");
        analysis = await aiAssistant.summarizeAcademicContext(
          studentSelectedSubject,
          context,
        );
      } else if (mode === "cs_assistant") {
        const formattedMessages = messages.map((m) => ({
          role:
            m.type === "assistant" ? ("assistant" as const) : ("user" as const),
          content: m.content,
        }));
        analysis = await aiAssistant.summarizeCurrentChat(formattedMessages);
      } else {
        // group_rag
        analysis = await aiAssistant.summarizeLoadedData();
      }

      if (analysis?.summary) {
        toast.success(t("chatSummarized"));
        // Optional: show the summary in a toast or special message
        // For now, just a success toast as per existing logic
      }
    } catch (error) {
      void error;
      toast.error(t("summarizeError"));
    } finally {
      setIsSummarizing(false);
    }
  }, [mode, messages, studentSelectedSubject, t]);

  const handleStartQuiz = useCallback(() => {
    if (studentSelectedQuizId) {
      router.push(`/quiz-play/${studentSelectedQuizId}`);
    }
  }, [router, studentSelectedQuizId]);

  const handleShowGeneratedQuizModal = useCallback(() => {
    setShowGeneratedQuizModal(true);
  }, []);

  const handleOpenPuterSettings = useCallback(() => {
    initPuterDiagnostics();
    setShowPuterSettings(true);
  }, []);

  const handleClearChat = useCallback(() => {
    setPastedAttachments([]);
    setInputMessage("");
    void clearChat();
  }, [clearChat]);

  return (
    <AIErrorBoundary>
      {/* Spec 067: full-width chat column — ZANE conversation history now lives
          inside the unified SideNav (desktop) and MobileNav (mobile). */}
      <div className="flex h-full min-h-0 w-full flex-col">
        {!isReady ? (
          <div className="flex items-center justify-center min-h-dvh-safe">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
          </div>
        ) : (
          <>
            {!isInitialState && (
              <ChatHeader
                mode={mode}
                studentSelectedSubject={studentSelectedSubject}
                setStudentSelectedSubject={setStudentSelectedSubject}
                studentSubjects={studentSubjects}
                studentSelectedQuizId={studentSelectedQuizId}
                setStudentSelectedQuizId={setStudentSelectedQuizId}
                studentQuizzes={studentQuizzes}
                studentQuizzesLoading={studentQuizzesLoading}
                onStartQuiz={handleStartQuiz}
                generatedQuiz={generatedQuiz}
                onShowGeneratedQuizModal={handleShowGeneratedQuizModal}
                safeLocalGeneratedQuizzesCount={0}
                t={t}
              />
            )}

            {/* Issue #424: a failed switch keeps the previous transcript, so
                the failure is reported in place instead of replacing it. */}
            {loadError && !isInitialState && (
              <div
                role="alert"
                className="mx-auto mb-2 flex w-full max-w-3xl items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
              >
                <span>{t("loadErrorBody")}</span>
                <button
                  type="button"
                  onClick={retryLoad}
                  className="shrink-0 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-rose-700"
                >
                  {t("loadErrorRetry")}
                </button>
              </div>
            )}

            <div className="relative flex min-h-0 w-full flex-1 flex-col">
              {loadError && isInitialState ? (
                <div className="flex min-h-0 flex-1 items-center justify-center p-6">
                  <div
                    role="alert"
                    className="w-full max-w-md rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center dark:border-rose-500/30 dark:bg-rose-500/10"
                  >
                    <p className="text-sm font-bold text-rose-700 dark:text-rose-300">{t("loadErrorTitle")}</p>
                    <p className="mt-1 text-xs leading-5 text-rose-600 dark:text-rose-300/80">{t("loadErrorBody")}</p>
                    <button
                      type="button"
                      onClick={retryLoad}
                      className="mt-4 rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-rose-700"
                    >
                      {t("loadErrorRetry")}
                    </button>
                  </div>
                </div>
              ) : (
                <ChatContainer
                  messages={messages}
                  isLoading={isLoading}
                  messagesContainerRef={messagesContainerRef}
                  messagesEndRef={messagesEndRef}
                  t={t}
                  isInitialState={isInitialState}
                  onSuggestionClick={handleSuggestionClick}
                  onUiMessage={handleUiMessage}
                  onRetry={handleRetryLast}
                  hasMoreOlder={hasMoreOlder}
                  loadingOlder={loadingOlder}
                  onLoadOlder={loadOlder}
                />
              )}

              {/* Spec 011: floating jump-to-latest pill while scrolled away from
                  the bottom. Hidden while detached during the hero state. */}
              {!isInitialState && !isNearBottom && (
                <button
                  type="button"
                  onClick={() => stickToBottom("smooth")}
                  className="absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/90 px-3.5 py-1.5 text-xs font-bold text-slate-600 shadow-lg backdrop-blur-md transition-colors hover:border-cyan-500/40 hover:text-cyan-600 dark:border-slate-700/80 dark:bg-slate-900/85 dark:text-slate-300 dark:hover:text-cyan-400"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                  {t("scrollToEnd")}
                </button>
              )}
            </div>

            <ChatInput
              inputMessage={inputMessage}
              setInputMessage={setInputMessage}
              isLoading={isLoading}
              onSendMessage={handleSendMessage}
              inputRef={inputRef}
              t={t}
              isInitialState={isInitialState}
              user={user}
              mode={mode}
              setMode={setMode}
              selectedModel={selectedModel}
              setSelectedModel={handleModelChange}
              onSummarizeChat={handleSummarizeChat}
              onClearChat={handleClearChat}
              isSummarizing={isSummarizing}
              hasChatData={messages.length > 0}
              onOpenPuterSettings={handleOpenPuterSettings}
              pastedAttachments={pastedAttachments}
              onAddPastedText={handleAddPastedText}
              onRemoveAttachment={handleRemoveAttachment}
            />
          </>
        )}

        {showPuterSettings && (
          <PuterSettingsModal
            isOpen={showPuterSettings}
            onClose={() => setShowPuterSettings(false)}
          />
        )}

        {showGeneratedQuizModal && generatedQuiz && (
          <LocalQuizPreviewModal
            generatedQuiz={generatedQuiz}
            safeLocalGeneratedQuizzes={[]}
            setGeneratedQuiz={setGeneratedQuiz}
            resetLocalQuizPlayer={() => {}}
            onOpenLocalQuiz={() => {
              if (generatedQuiz?.id) {
                router.push(`/quiz-play/${generatedQuiz.id}`);
              }
            }}
            onClose={() => setShowGeneratedQuizModal(false)}
            user={user}
            t={t}
          />
        )}
      </div>
    </AIErrorBoundary>
  );
}
