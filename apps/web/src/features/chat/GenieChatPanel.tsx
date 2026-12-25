import {
  CheckCircle2,
  Clock,
  Flame,
  Loader2,
  Mic,
  MicOff,
  Minus,
  Plus,
  RotateCcw,
  Send,
  ShoppingBag,
  Sparkles,
  Volume2,
  VolumeX,
  Wrench,
  XCircle,
} from 'lucide-react';
import { Fragment, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { ChatBubble } from '../../hooks/useChat';
import type { SuggestedDishCard } from '../../services/api';

interface GenieChatPanelProps {
  messages: ChatBubble[];
  streaming: boolean;
  statusText: string;
  llmStatus: { llm_configured: boolean; provider: string; model: string } | null;
  userCity: string;
  userDiet: string;
  speakReplies: boolean;
  onToggleSpeak: () => void;
  onSend: (text: string) => Promise<void>;
  onCancel: () => void;
  onReset: () => void;
  onQuickAddToCart: (dishId: string, quantity: number) => Promise<unknown>;
}

function getContextualPrompts(city: string, diet: string): string[] {
  const hour = new Date().getHours();
  const mealPrompt =
    hour < 11
      ? `Light ${diet} breakfast under ₹250 in ${city}`
      : hour < 15
        ? `Quick ${diet} lunch under ₹300 arriving within 30 mins`
        : hour < 18
          ? `Evening snacks or desserts under ₹200 in ${city}`
          : `Spicy ${diet} dinner under ₹350 in ${city}`;

  return [
    mealPrompt,
    'Kuch teekha aur veg dikhao ₹300 ke andar',
    'Show top rated open restaurants near me',
    'Preview my order',
  ];
}

function renderInlineFormatting(text: string) {
  // Split on **bold** and `code` segments safely without dangerouslySetInnerHTML
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-stone-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-stone-200/70 px-1 py-0.5 text-xs font-medium text-stone-800"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function FormattedAssistantText({ content }: { content: string }) {
  const lines = content.split('\n');
  return (
    <div className="space-y-1.5">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        const isBullet = /^[-*•]\s+/.test(trimmed);
        if (isBullet) {
          return (
            <div key={i} className="flex items-start gap-2 pl-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" aria-hidden="true" />
              <span>{renderInlineFormatting(trimmed.replace(/^[-*•]\s+/, ''))}</span>
            </div>
          );
        }
        return <p key={i}>{renderInlineFormatting(line)}</p>;
      })}
    </div>
  );
}

function QuickDishCard({
  dish,
  onAdd,
}: {
  dish: SuggestedDishCard;
  onAdd: (dishId: string, quantity: number) => Promise<unknown>;
}) {
  const [qty, setQty] = useState(1);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const handleAdd = async () => {
    setAdding(true);
    setErrMsg(null);
    try {
      await onAdd(dish.dish_id, qty);
      setAdded(true);
      setTimeout(() => setAdded(false), 1800);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Could not add');
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="flex flex-col justify-between rounded-xl border border-stone-200 bg-white p-3 shadow-xs transition hover:border-orange-300">
      <div>
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-bold text-stone-900 line-clamp-1">{dish.name}</p>
          <span
            className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
              dish.veg_type === 'veg'
                ? 'bg-emerald-100 text-emerald-800'
                : dish.veg_type === 'egg'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-rose-100 text-rose-800'
            }`}
          >
            {dish.veg_type}
          </span>
        </div>
        <p className="mt-0.5 text-[11px] text-stone-500 line-clamp-1">{dish.restaurant_name}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-stone-600">
          <span className="font-bold text-stone-900">₹{dish.price}</span>
          <span className="inline-flex items-center gap-0.5">
            <Flame className="h-3 w-3 text-orange-500" aria-hidden="true" />
            {dish.spice_level}/5
          </span>
          <span className="inline-flex items-center gap-0.5">
            <Clock className="h-3 w-3 text-stone-400" aria-hidden="true" />
            {dish.eta_minutes}m
          </span>
          {dish.jain_friendly && (
            <span className="rounded bg-lime-100 px-1 text-[10px] font-semibold text-lime-800">
              Jain
            </span>
          )}
        </div>
      </div>

      {errMsg && <p className="mt-1.5 text-[11px] text-red-700">{errMsg}</p>}

      <div className="mt-2.5 flex items-center justify-between gap-2 pt-2 border-t border-stone-100">
        <div className="flex items-center rounded-lg border border-stone-200 bg-stone-50">
          <button
            type="button"
            aria-label={`Decrease quantity for ${dish.name}`}
            onClick={() => setQty((q) => Math.max(1, q - 1))}
            className="p-1 text-stone-600 hover:text-stone-900"
          >
            <Minus className="h-3 w-3" aria-hidden="true" />
          </button>
          <span className="min-w-[1.25rem] text-center text-xs font-semibold text-stone-900">
            {qty}
          </span>
          <button
            type="button"
            aria-label={`Increase quantity for ${dish.name}`}
            onClick={() => setQty((q) => Math.min(20, q + 1))}
            className="p-1 text-stone-600 hover:text-stone-900"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          disabled={adding}
          onClick={() => void handleAdd()}
          className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
            added
              ? 'bg-emerald-600 text-white'
              : 'bg-orange-600 text-white hover:bg-orange-700 disabled:opacity-50'
          }`}
        >
          <ShoppingBag className="h-3 w-3" aria-hidden="true" />
          {adding ? 'Adding...' : added ? 'Added!' : 'Add'}
        </button>
      </div>
    </div>
  );
}

export function GenieChatPanel({
  messages,
  streaming,
  statusText,
  llmStatus,
  userCity,
  userDiet,
  speakReplies,
  onToggleSpeak,
  onSend,
  onCancel,
  onReset,
  onQuickAddToCart,
}: GenieChatPanelProps) {
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const inputId = useId();
  const scrollRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const supportsSpeechRecognition =
    typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, statusText]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || streaming) return;
    const text = input;
    setInput('');
    await onSend(text);
  };

  const toggleVoiceInput = () => {
    if (!supportsSpeechRecognition) return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };

    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) return;

    const rec = new Rec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? '';
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const prompts = getContextualPrompts(userCity, userDiet);

  return (
    <section
      aria-label="Genie AI Ordering Chat"
      className="flex h-[calc(100vh-7.5rem)] min-h-[520px] flex-col rounded-2xl border border-stone-200 bg-white shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold text-stone-900">Twiggy Genie</h2>
            <p className="text-xs text-stone-500">
              MCP-powered assistant · {userCity} · Diet: {userDiet}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleSpeak}
            aria-pressed={speakReplies}
            title="Toggle voice replies"
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              speakReplies
                ? 'border-orange-300 bg-orange-50 text-orange-800'
                : 'border-stone-200 text-stone-600 hover:bg-stone-50'
            }`}
          >
            {speakReplies ? (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">Voice Out</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            New Chat
          </button>
        </div>
      </div>

      {llmStatus && !llmStatus.llm_configured && (
        <div
          role="alert"
          className="border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs text-amber-900"
        >
          Server LLM API key for <strong>{llmStatus.provider}</strong> is not configured in{' '}
          <code>.env</code> yet. Restaurant discovery, menus, cart, orders, and <code>/mcp</code>{' '}
          are active; add your API key to enable live Genie AI chat.
        </div>
      )}

      <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-5">
        {messages.length === 0 ? (
          <div className="mx-auto max-w-lg space-y-4 py-8 text-center">
            <p className="text-base font-semibold text-stone-800">
              What are you craving today?
            </p>
            <p className="text-xs text-stone-500">
              Try English or Hinglish. Genie checks menus via MCP, blocks allergens and incompatible
              diets in backend code, and always previews before placing an order.
            </p>
            <div className="grid gap-2 pt-2 sm:grid-cols-2">
              {prompts.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => void onSend(p)}
                  className="rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-left text-xs font-medium text-stone-700 transition hover:border-orange-300 hover:bg-orange-50/50"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              {msg.role === 'assistant' && msg.tool_calls && msg.tool_calls.length > 0 && (
                <div className="mb-1.5 flex max-w-[90%] flex-wrap gap-1.5">
                  {msg.tool_calls.map((tc, i) => (
                    <span
                      key={i}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                        tc.status === 'ok'
                          ? 'border-stone-200 bg-stone-50 text-stone-700'
                          : 'border-red-200 bg-red-50 text-red-700'
                      }`}
                    >
                      <Wrench className="h-3 w-3 text-orange-600" aria-hidden="true" />
                      <code>{tc.name}</code>
                      <span className="text-stone-400">·</span>
                      <span>{tc.summary}</span>
                      {tc.status === 'ok' ? (
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                      ) : (
                        <XCircle className="h-3 w-3 text-red-600" aria-hidden="true" />
                      )}
                    </span>
                  ))}
                </div>
              )}

              <div
                className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-orange-600 text-white'
                    : msg.isError
                      ? 'border border-red-200 bg-red-50 text-red-800'
                      : 'border border-stone-200 bg-stone-50 text-stone-800'
                }`}
              >
                {msg.role === 'assistant' && !msg.isError ? (
                  msg.content ? (
                    <FormattedAssistantText content={msg.content} />
                  ) : streaming ? (
                    '...'
                  ) : (
                    ''
                  )
                ) : (
                  msg.content
                )}
              </div>

              {msg.role === 'assistant' &&
                msg.suggested_dishes &&
                msg.suggested_dishes.length > 0 && (
                  <div className="mt-2.5 grid w-full max-w-[95%] gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {msg.suggested_dishes.map((dish) => (
                      <QuickDishCard
                        key={dish.dish_id}
                        dish={dish}
                        onAdd={onQuickAddToCart}
                      />
                    ))}
                  </div>
                )}
            </div>
          ))
        )}

        {streaming && statusText && (
          <div aria-live="polite" className="flex items-center gap-2 text-xs text-stone-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-orange-600" aria-hidden="true" />
            <span>{statusText}</span>
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-stone-200 p-3.5"
      >
        <label htmlFor={inputId} className="visually-hidden">
          Message Twiggy Genie
        </label>
        <input
          id={inputId}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask Genie: 'add 2 Mysore Masala Dosa' or click + Add on any dish above..."
          className="flex-1 rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-stone-900"
        />

        {supportsSpeechRecognition && (
          <button
            type="button"
            onClick={toggleVoiceInput}
            aria-label={listening ? 'Stop voice input' : 'Start voice input'}
            className={`rounded-xl border p-2.5 transition ${
              listening
                ? 'border-red-400 bg-red-50 text-red-700'
                : 'border-stone-300 text-stone-600 hover:bg-stone-50'
            }`}
          >
            {listening ? (
              <MicOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Mic className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        )}

        {streaming ? (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl bg-stone-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-stone-900"
          >
            Stop
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="Send message"
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Send</span>
          </button>
        )}
      </form>
    </section>
  );
}
