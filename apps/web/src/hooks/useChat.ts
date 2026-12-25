import { useCallback, useEffect, useRef, useState } from 'react';
import { chatApi, type SuggestedDishCard, type ToolTrace } from '../services/api';

export interface ChatBubble {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tool_calls?: ToolTrace[];
  suggested_dishes?: SuggestedDishCard[];
  isError?: boolean;
}

export function useChat(options: {
  onTurnComplete?: () => void;
  speakReplies?: boolean;
}) {
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatBubble[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [statusText, setStatusText] = useState<string>('');
  const [llmStatus, setLlmStatus] = useState<{
    llm_configured: boolean;
    provider: string;
    model: string;
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    void chatApi
      .status()
      .then(setLlmStatus)
      .catch(() => setLlmStatus(null));
  }, []);

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || streaming) return;

      const userBubble: ChatBubble = {
        id: `u_${Date.now()}`,
        role: 'user',
        content: trimmed,
      };
      const assistantId = `a_${Date.now()}`;
      const assistantBubble: ChatBubble = {
        id: assistantId,
        role: 'assistant',
        content: '',
        tool_calls: [],
      };

      setMessages((prev) => [...prev, userBubble, assistantBubble]);
      setStreaming(true);
      setStatusText('Connecting to Genie...');

      const controller = new AbortController();
      abortRef.current = controller;

      let accumulated = '';
      const traces: ToolTrace[] = [];

      await chatApi.streamMessage(
        { session_id: sessionId, message: trimmed },
        {
          onStatus: (msg) => setStatusText(msg),
          onToolCall: (trace) => {
            traces.push(trace);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, tool_calls: [...traces] } : m,
              ),
            );
          },
          onDelta: (chunk) => {
            accumulated += chunk;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: accumulated } : m,
              ),
            );
          },
          onDone: (result) => {
            setSessionId(result.session_id);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      content: result.reply,
                      tool_calls: result.tool_calls,
                      suggested_dishes: result.suggested_dishes,
                    }
                  : m,
              ),
            );
            setStatusText('');
            setStreaming(false);
            options.onTurnComplete?.();

            if (options.speakReplies && 'speechSynthesis' in window && result.reply) {
              try {
                window.speechSynthesis.cancel();
                const utter = new SpeechSynthesisUtterance(result.reply.slice(0, 400));
                utter.lang = 'en-IN';
                window.speechSynthesis.speak(utter);
              } catch {
                // ignore speech errors
              }
            }
          },
          onError: (errMsg) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: errMsg, isError: true }
                  : m,
              ),
            );
            setStatusText('');
            setStreaming(false);
          },
        },
        controller.signal,
      );

      setStreaming(false);
      setStatusText('');
    },
    [options, sessionId, streaming],
  );

  const cancelStream = useCallback(() => {
    abortRef.current?.abort();
    setStreaming(false);
    setStatusText('');
  }, []);

  const resetChat = useCallback(() => {
    abortRef.current?.abort();
    setSessionId(undefined);
    setMessages([]);
    setStreaming(false);
    setStatusText('');
  }, []);

  return {
    sessionId,
    messages,
    streaming,
    statusText,
    llmStatus,
    sendMessage,
    cancelStream,
    resetChat,
  };
}
