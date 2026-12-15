import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  Copy,
  Download,
  ImagePlus,
  KeyRound,
  Menu,
  MessageSquarePlus,
  Moon,
  Paperclip,
  Pencil,
  RotateCw,
  Search,
  SlidersHorizontal,
  Square,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { KeySetupPanel, LOGO_IMAGE_URL, maskKeyTail } from './components/KeySetupPanel';
import { MarkdownRenderer } from './components/MarkdownRenderer';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ParametersDrawer } from './components/ParametersDrawer';
import { PWAInstallButton } from './components/PWAInstallButton';
import { streamChatWithFallback } from './lib/directClient';
import {
  DEFAULT_SAMPLING_PARAMS,
  SYSTEM_PRESETS,
  getProviderPreset,
} from './providers';
import type {
  ChatImage,
  ChatMessage,
  Conversation,
  KeyProfile,
  SamplingParams,
  TokenUsage,
} from './types';

const STORAGE_KEYS = {
  PROFILES: 'openkey_profiles_v1',
  ACTIVE_PROFILE: 'openkey_active_profile_v1',
  AUTO_FAILOVER: 'openkey_auto_failover_v1',
  CONVERSATIONS: 'openkey_conversations_v1',
  ACTIVE_CHAT: 'openkey_active_chat_v1',
  THEME: 'openkey_theme_v1',
};

function createNewConversation(
  systemPrompt = SYSTEM_PRESETS[0].prompt,
  params: SamplingParams = { ...DEFAULT_SAMPLING_PARAMS }
): Conversation {
  const now = Date.now();
  return {
    id: `chat_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title: 'New Conversation',
    messages: [],
    systemPrompt,
    params,
    createdAt: now,
    updatedAt: now,
  };
}

function formatRelativeTime(ts: number): string {
  const diff = Math.floor((Date.now() - ts) / 1000);
  if (diff < 60) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const STARTER_PROMPTS = [
  {
    title: 'Unfiltered Critique',
    prompt: 'Analyze the weakest assumptions in this business idea and tell me plainly why it could fail.',
  },
  {
    title: 'Creative Scene',
    prompt: 'Write a tense, atmospheric noir dialogue between two rivals meeting at an empty train station at 2 AM.',
  },
  {
    title: 'Systems Architecture',
    prompt: 'Design a zero-trust, high-throughput webhook ingestion pipeline in Go or Rust and walk through failure modes.',
  },
  {
    title: 'Raw Comparison',
    prompt: 'Compare open-weight local models versus proprietary frontier APIs across latency, privacy, and cost.',
  },
];

export default function App() {
  // Theme state
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.THEME);
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // API Key profiles (persistent + session-only combined in memory)
  const [profiles, setProfiles] = useState<KeyProfile[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.PROFILES);
      const parsed = raw ? (JSON.parse(raw) as KeyProfile[]) : [];
      const deprecatedGemini = new Set([
        'gemini-2.5-flash',
        'gemini-2.5-pro',
        'gemini-2.0-flash',
        'gemini-2.0-pro',
        'gemini-1.5-flash',
        'gemini-1.5-pro',
      ]);
      return parsed.map((p) =>
        p.provider === 'gemini' && deprecatedGemini.has(p.model)
          ? { ...p, model: 'gemini-3.5-flash-lite' }
          : p
      );
    } catch {
      return [];
    }
  });

  const [activeProfileId, setActiveProfileId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.ACTIVE_PROFILE);
    } catch {
      return null;
    }
  });

  const [autoFailover, setAutoFailover] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.AUTO_FAILOVER);
      return raw === null ? true : raw === 'true';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.AUTO_FAILOVER, String(autoFailover));
    } catch {
      // ignore
    }
  }, [autoFailover]);

  useEffect(() => {
    try {
      const persistent = profiles.filter((p) => p.rememberInBrowser);
      localStorage.setItem(STORAGE_KEYS.PROFILES, JSON.stringify(persistent));
    } catch {
      // ignore
    }
  }, [profiles]);

  useEffect(() => {
    try {
      if (activeProfileId) {
        localStorage.setItem(STORAGE_KEYS.ACTIVE_PROFILE, activeProfileId);
      } else {
        localStorage.removeItem(STORAGE_KEYS.ACTIVE_PROFILE);
      }
    } catch {
      // ignore
    }
  }, [activeProfileId]);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || profiles[0] || null,
    [profiles, activeProfileId]
  );

  // Conversations
  const [conversations, setConversations] = useState<Conversation[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CONVERSATIONS);
      const parsed = raw ? (JSON.parse(raw) as Conversation[]) : [];
      return parsed.length > 0 ? parsed : [createNewConversation()];
    } catch {
      return [createNewConversation()];
    }
  });

  const [activeChatId, setActiveChatId] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.ACTIVE_CHAT) || '';
    } catch {
      return '';
    }
  });

  const activeChat = useMemo(() => {
    return conversations.find((c) => c.id === activeChatId) || conversations[0];
  }, [conversations, activeChatId]);

  useEffect(() => {
    if (activeChat && activeChat.id !== activeChatId) {
      setActiveChatId(activeChat.id);
    }
  }, [activeChat, activeChatId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.CONVERSATIONS, JSON.stringify(conversations));
      if (activeChat?.id) {
        localStorage.setItem(STORAGE_KEYS.ACTIVE_CHAT, activeChat.id);
      }
    } catch {
      // ignore storage quota errors
    }
  }, [conversations, activeChat?.id]);

  // UI state
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [paramsOpen, setParamsOpen] = useState(false);
  const [keyModalOpen, setKeyModalOpen] = useState(false);
  const [chatSearch, setChatSearch] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // Composer & Streaming state
  const [input, setInput] = useState('');
  const [pendingImages, setPendingImages] = useState<ChatImage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const textFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeChat?.messages.length, isStreaming]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [input]);

  // Profile handlers
  const handleSaveProfile = (profile: KeyProfile) => {
    setProfiles((prev) => {
      const idx = prev.findIndex((p) => p.id === profile.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = profile;
        return copy;
      }
      return [profile, ...prev];
    });
    setActiveProfileId(profile.id);
  };

  const handleDeleteProfile = (id: string) => {
    setProfiles((prev) => {
      const filtered = prev.filter((p) => p.id !== id);
      if (activeProfileId === id) {
        setActiveProfileId(filtered[0]?.id || null);
      }
      return filtered;
    });
  };

  // Conversation handlers
  const handleNewChat = () => {
    if (isStreaming) return;
    const next = createNewConversation(
      activeChat?.systemPrompt ?? SYSTEM_PRESETS[0].prompt,
      activeChat?.params ?? { ...DEFAULT_SAMPLING_PARAMS }
    );
    setConversations((prev) => [next, ...prev]);
    setActiveChatId(next.id);
    setSidebarOpen(false);
  };

  const handleDeleteChat = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isStreaming && activeChat?.id === id) {
      abortControllerRef.current?.abort();
    }
    setConversations((prev) => {
      const remaining = prev.filter((c) => c.id !== id);
      if (remaining.length === 0) {
        const fresh = createNewConversation();
        setActiveChatId(fresh.id);
        return [fresh];
      }
      if (activeChatId === id) {
        setActiveChatId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleClearAllChats = () => {
    if (!confirmClearAll) {
      setConfirmClearAll(true);
      setTimeout(() => setConfirmClearAll(false), 3500);
      return;
    }
    const fresh = createNewConversation();
    setConversations([fresh]);
    setActiveChatId(fresh.id);
    setConfirmClearAll(false);
  };

  const updateActiveChat = (updater: (chat: Conversation) => Conversation) => {
    if (!activeChat) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === activeChat.id ? updater(c) : c))
    );
  };

  const handleExportMarkdown = () => {
    if (!activeChat) return;
    const lines = [`# ${activeChat.title}`, ''];
    if (activeChat.systemPrompt.trim()) {
      lines.push(`**System Prompt:** ${activeChat.systemPrompt.trim()}`, '');
    }
    for (const m of activeChat.messages) {
      lines.push(`## ${m.role === 'user' ? 'User' : `Assistant (${m.model || 'Model'})`}`);
      if (m.thinking) {
        lines.push('<details><summary>Reasoning</summary>\n\n' + m.thinking + '\n\n</details>\n');
      }
      lines.push(m.content || m.error || '', '');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeChat.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'chat'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Attachments
  const handleImageFiles = (files: FileList | null) => {
    if (!files) return;
    Array.from(files).forEach((file) => {
      if (!file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const commaIdx = result.indexOf(',');
        if (commaIdx === -1) return;
        const base64 = result.slice(commaIdx + 1);
        setPendingImages((prev) => [
          ...prev,
          {
            id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            mimeType: file.type,
            data: base64,
            previewUrl: result,
          },
        ]);
      };
      reader.readAsDataURL(file);
    });
  };

  const handleTextFileAttach = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      const snippet = `\n\n--- File: ${file.name} ---\n\`\`\`\n${content.slice(0, 32000)}\n\`\`\``;
      setInput((prev) => (prev ? `${prev}${snippet}` : snippet.trimStart()));
    };
    reader.readAsText(file);
  };

  // Core send + SSE stream runner
  const runCompletion = async (chatSnapshot: Conversation, historyMessages: ChatMessage[]) => {
    if (!activeProfile) {
      setKeyModalOpen(true);
      return;
    }

    const assistantMsgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const startedAt = performance.now();

    const placeholderAssistant: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      thinking: '',
      model: activeProfile.model,
      provider: activeProfile.provider,
      createdAt: Date.now(),
    };

    const messagesWithPlaceholder = [...historyMessages, placeholderAssistant];
    const derivedTitle =
      chatSnapshot.title === 'New Conversation' && historyMessages[0]?.content
        ? historyMessages[0].content.slice(0, 46).trim() +
          (historyMessages[0].content.length > 46 ? '...' : '')
        : chatSnapshot.title;

    setConversations((prev) =>
      prev.map((c) =>
        c.id === chatSnapshot.id
          ? {
              ...c,
              title: derivedTitle,
              messages: messagesWithPlaceholder,
              updatedAt: Date.now(),
            }
          : c
      )
    );

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsStreaming(true);

    let accumulatedContent = '';
    let accumulatedThinking = '';
    let finalUsage: TokenUsage | undefined;
    let streamError: string | undefined;
    let usedProfile: KeyProfile = activeProfile;
    let userAborted = false;

    const candidateProfiles: KeyProfile[] = autoFailover
      ? [
          activeProfile,
          ...profiles.filter(
            (p) =>
              p.id !== activeProfile.id &&
              p.provider === activeProfile.provider &&
              p.apiKey.trim().length > 0
          ),
        ]
      : [activeProfile];

    const isKeyFailoverError = (status?: number, errMsg?: string): boolean => {
      if (status && [401, 402, 403, 429, 503].includes(status)) return true;
      const msg = (errMsg || '').toLowerCase();
      return (
        msg.includes('rate limit') ||
        msg.includes('quota') ||
        msg.includes('high demand') ||
        msg.includes('resource_exhausted') ||
        msg.includes('api key not valid') ||
        msg.includes('insufficient') ||
        msg.includes('overloaded') ||
        msg.includes('exceeded')
      );
    };

    const sanitizedHistory = historyMessages
      .filter((m) => m.content.trim().length > 0 || (m.images && m.images.length > 0))
      .map((m) => ({
        role: m.role,
        content: m.content,
        images: m.images?.map((img) => ({
          mimeType: img.mimeType,
          data: img.data,
        })),
      }));

    try {
      for (let attemptIdx = 0; attemptIdx < candidateProfiles.length; attemptIdx += 1) {
        const currentProfile = candidateProfiles[attemptIdx];
        usedProfile = currentProfile;
        accumulatedContent = '';
        accumulatedThinking = '';
        finalUsage = undefined;
        streamError = undefined;
        let errorStatus: number | undefined;

        await streamChatWithFallback(
          {
            provider: currentProfile.provider,
            apiKey: currentProfile.apiKey,
            baseUrl: currentProfile.baseUrl,
            model: currentProfile.model,
            systemPrompt: chatSnapshot.systemPrompt,
            params: chatSnapshot.params,
            messages: sanitizedHistory,
          },
          controller.signal,
          (event) => {
            if (event.type === 'delta' && typeof event.text === 'string') {
              accumulatedContent += event.text;
            } else if (event.type === 'thinking' && typeof event.text === 'string') {
              accumulatedThinking += event.text;
            } else if (event.type === 'usage' && event.usage) {
              finalUsage = event.usage;
            } else if (event.type === 'error') {
              errorStatus = typeof event.status === 'number' ? event.status : undefined;
              streamError = event.error || 'Provider stream error.';
            }

            const hasMoreKeys = attemptIdx < candidateProfiles.length - 1;
            const willRetryNextKey =
              Boolean(streamError) &&
              !accumulatedContent &&
              !accumulatedThinking &&
              hasMoreKeys &&
              isKeyFailoverError(errorStatus, streamError);

            if (!willRetryNextKey) {
              setConversations((prev) =>
                prev.map((c) => {
                  if (c.id !== chatSnapshot.id) return c;
                  return {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId
                        ? {
                            ...m,
                            model: currentProfile.model,
                            content: accumulatedContent,
                            thinking: accumulatedThinking,
                            usage: finalUsage,
                            error: streamError,
                          }
                        : m
                    ),
                  };
                })
              );
            }
          }
        );

        const gotOutput = Boolean(accumulatedContent || accumulatedThinking);
        const hasMoreKeys = attemptIdx < candidateProfiles.length - 1;
        if (gotOutput) {
          if (currentProfile.id !== activeProfile.id) {
            setActiveProfileId(currentProfile.id);
          }
          break;
        }
        if (hasMoreKeys && isKeyFailoverError(errorStatus, streamError)) {
          continue;
        }
        break;
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        userAborted = true;
      } else {
        streamError = err instanceof Error ? err.message : 'Failed to connect to provider.';
      }
    } finally {
      if (!userAborted && !accumulatedContent && !accumulatedThinking && !streamError) {
        streamError =
          'No response received from the provider. Check your API key, model ID, and endpoint URL.';
      }
      const elapsedMs = Math.round(performance.now() - startedAt);
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== chatSnapshot.id) return c;
          return {
            ...c,
            updatedAt: Date.now(),
            messages: c.messages.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    model: usedProfile.model,
                    content: accumulatedContent,
                    thinking: accumulatedThinking,
                    usage: finalUsage,
                    error: streamError,
                    latencyMs: elapsedMs,
                  }
                : m
            ),
          };
        })
      );
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  };

  const handleSend = async (overridePrompt?: string) => {
    if (isStreaming || !activeChat) return;
    if (!activeProfile) {
      setKeyModalOpen(true);
      return;
    }
    const text = (overridePrompt ?? input).trim();
    if (!text && pendingImages.length === 0) return;

    const userMessage: ChatMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      role: 'user',
      content: text,
      images: pendingImages.length > 0 ? [...pendingImages] : undefined,
      createdAt: Date.now(),
    };

    const nextMessages = [...activeChat.messages, userMessage];
    if (!overridePrompt) {
      setInput('');
      setPendingImages([]);
    }
    await runCompletion(activeChat, nextMessages);
  };

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
  };

  const handleRegenerate = async (assistantIndex: number) => {
    if (isStreaming || !activeChat) return;
    const truncated = activeChat.messages.slice(0, assistantIndex);
    if (truncated.length === 0) return;
    await runCompletion(activeChat, truncated);
  };

  const handleSaveEditedMessage = async (msgIndex: number) => {
    if (isStreaming || !activeChat) return;
    const trimmed = editingText.trim();
    if (!trimmed) return;
    const target = activeChat.messages[msgIndex];
    const updatedUser: ChatMessage = { ...target, content: trimmed };
    const truncated = [...activeChat.messages.slice(0, msgIndex), updatedUser];
    setEditingMsgId(null);
    setEditingText('');
    await runCompletion(activeChat, truncated);
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(id);
      setTimeout(() => setCopiedMsgId(null), 1600);
    } catch {
      // ignore
    }
  };

  const filteredConversations = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [conversations, chatSearch]);

  const activePreset = activeProfile ? getProviderPreset(activeProfile.provider) : null;

  return (
    <div className="h-dvh w-full flex overflow-hidden bg-zinc-50 dark:bg-[#0B0D10] text-zinc-900 dark:text-zinc-100">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[272px] shrink-0 border-r border-zinc-200 dark:border-zinc-800/80 bg-white dark:bg-[#101318] flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand + New Chat */}
        <div className="p-4 border-b border-zinc-200 dark:border-zinc-800/80 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={LOGO_IMAGE_URL}
                alt="OpenKey Studio logo"
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-md object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
              />
              <span className="font-display text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-50 whitespace-nowrap shrink-0">
                OpenKey Studio
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
              aria-label="Close sidebar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleNewChat}
            disabled={isStreaming}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>New Chat</span>
          </button>
        </div>

        {/* Active Connection Summary */}
        <div className="p-3 border-b border-zinc-200 dark:border-zinc-800/80">
          <button
            type="button"
            onClick={() => setKeyModalOpen(true)}
            className="w-full text-left px-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#161A22] hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                {activeProfile
                  ? `${activePreset?.name}${
                      profiles.filter((p) => p.provider === activeProfile.provider).length > 1
                        ? ` · ${profiles.filter((p) => p.provider === activeProfile.provider).length} keys`
                        : ''
                    }`
                  : 'No API Key Connected'}
              </span>
              <KeyRound className="w-3.5 h-3.5 text-orange-500 shrink-0" />
            </div>
            <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate mt-1">
              {activeProfile
                ? `${activeProfile.model}${activeProfile.apiKey ? ` · ${maskKeyTail(activeProfile.apiKey)}` : ''}`
                : 'Click to add any AI API key'}
            </div>
          </button>

          {profiles.length > 1 && (
            <div className="mt-2">
              <select
                aria-label="Switch active API key profile"
                value={activeProfile?.id || ''}
                onChange={(e) => setActiveProfileId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0B0D10] text-xs text-zinc-700 dark:text-zinc-300 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} {p.apiKey ? `(${maskKeyTail(p.apiKey)})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Search & History */}
        <div className="px-3 pt-3 pb-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={chatSearch}
              onChange={(e) => setChatSearch(e.target.value)}
              placeholder="Search chats..."
              className="w-full pl-8 pr-3 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0D10] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-2 py-1 space-y-0.5">
          {filteredConversations.map((chat) => {
            const isSelected = chat.id === activeChat?.id;
            return (
              <div
                key={chat.id}
                onClick={() => {
                  if (isStreaming) return;
                  setActiveChatId(chat.id);
                  setSidebarOpen(false);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (!isStreaming) {
                      setActiveChatId(chat.id);
                      setSidebarOpen(false);
                    }
                  }
                }}
                className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-zinc-200/70 dark:bg-zinc-800/80 text-zinc-900 dark:text-zinc-50'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/40 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium truncate">{chat.title}</div>
                  <div className="text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums mt-0.5">
                    {chat.messages.length} msgs · {formatRelativeTime(chat.updatedAt)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => handleDeleteChat(chat.id, e)}
                  aria-label={`Delete ${chat.title}`}
                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-zinc-400 hover:text-red-500 transition-opacity cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
          {filteredConversations.length === 0 && (
            <div className="px-3 py-6 text-xs text-center text-zinc-500">
              No matching conversations.
            </div>
          )}
        </div>

        {/* Sidebar Footer Utilities */}
        <div className="p-3 border-t border-zinc-200 dark:border-zinc-800/80 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>

          <div className="flex items-center gap-1">
            {activeChat && activeChat.messages.length > 0 && (
              <button
                type="button"
                onClick={handleExportMarkdown}
                title="Export chat as Markdown"
                className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={handleClearAllChats}
              className={`px-2.5 py-1.5 rounded-md text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                confirmClearAll
                  ? 'bg-red-600 text-white font-medium'
                  : 'text-zinc-500 hover:text-red-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              {confirmClearAll ? 'Confirm Clear' : 'Clear All'}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Top Workspace Bar */}
        <header className="h-14 shrink-0 px-4 sm:px-6 border-b border-zinc-200 dark:border-zinc-800/80 bg-white/80 dark:bg-[#0B0D10]/90 backdrop-blur-sm flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open chat sidebar"
              className="lg:hidden p-2 -ml-2 rounded-lg text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setKeyModalOpen(true)}
              className="flex items-center gap-2 min-w-0 text-left hover:opacity-80 transition-opacity cursor-pointer"
            >
              <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap shrink-0">
                {activeProfile ? activePreset?.name : 'Connect Provider'}
              </span>
              {activeProfile && (
                <>
                  <span className="text-zinc-400 dark:text-zinc-600" aria-hidden="true">
                    /
                  </span>
                  <span className="text-xs font-mono text-zinc-600 dark:text-zinc-400 truncate max-w-[180px] sm:max-w-[320px]">
                    {activeProfile.model}
                  </span>
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />

            <button
              type="button"
              onClick={() => setParamsOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                paramsOpen
                  ? 'border-orange-500 text-orange-600 dark:text-orange-400 bg-orange-500/10'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">System & Params</span>
            </button>

            <button
              type="button"
              onClick={() => setKeyModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 text-xs font-semibold transition-opacity cursor-pointer whitespace-nowrap shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>API Keys</span>
            </button>
          </div>
        </header>

        {/* Main Chat + Inspector Split */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
            {!activeProfile ? (
              <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
                <div className="max-w-3xl mx-auto mb-6">
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 text-balance">
                    Bring any AI API key. Chat without extra wrappers.
                  </h1>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-2 leading-relaxed max-w-2xl">
                    Plug in a key from OpenRouter, OpenAI, Anthropic, xAI Grok, Groq, DeepSeek, Gemini, or point directly to a local Ollama / OpenAI-compatible model. Zero app-level keyword filters or prompt rewriting.
                  </p>
                </div>
                <KeySetupPanel
                  profiles={profiles}
                  activeProfileId={activeProfileId}
                  autoFailover={autoFailover}
                  onAutoFailoverChange={setAutoFailover}
                  onSaveProfile={handleSaveProfile}
                  onSelectProfile={setActiveProfileId}
                  onDeleteProfile={handleDeleteProfile}
                />
              </div>
            ) : (
              <>
                {/* Message Feed */}
                <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
                  {activeChat && activeChat.messages.length === 0 ? (
                    <div className="max-w-3xl mx-auto pt-8 sm:pt-14 space-y-8">
                      <div className="space-y-2">
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono">
                          {activePreset?.name} · {activeProfile.model} · Temp {activeChat.params.temperature.toFixed(2)}
                        </div>
                        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 text-balance">
                          Ready for direct, unfiltered prompts.
                        </h1>
                        <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-2xl">
                          {activeChat.systemPrompt.trim()
                            ? `Active system prompt: "${activeChat.systemPrompt.trim().slice(0, 140)}${
                                activeChat.systemPrompt.trim().length > 140 ? '...' : ''
                              }"`
                            : 'System prompt is blank — sending raw user turns directly to the model.'}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {STARTER_PROMPTS.map((item) => (
                          <button
                            key={item.title}
                            type="button"
                            onClick={() => handleSend(item.prompt)}
                            className="text-left p-4 rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#12151B] hover:border-orange-500/60 dark:hover:border-orange-500/60 transition-colors cursor-pointer"
                          >
                            <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                              {item.title}
                            </div>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                              {item.prompt}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="max-w-3xl mx-auto space-y-6 pb-4">
                      {activeChat?.messages.map((msg, idx) => {
                        const isUser = msg.role === 'user';
                        const isLast = idx === activeChat.messages.length - 1;
                        const isEditing = editingMsgId === msg.id;

                        return (
                          <article
                            key={msg.id}
                            className={`pb-6 border-b border-zinc-200/70 dark:border-zinc-800/60 last:border-b-0 ${
                              isUser ? '' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-3 mb-2">
                              <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                                  {isUser ? 'You' : msg.model || activeProfile.model}
                                </span>
                                {!isUser && msg.latencyMs ? (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono tabular-nums">
                                      {(msg.latencyMs / 1000).toFixed(2)}s
                                    </span>
                                  </>
                                ) : null}
                                {!isUser && msg.usage?.totalTokens ? (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono tabular-nums">
                                      {msg.usage.totalTokens.toLocaleString()} tokens
                                    </span>
                                  </>
                                ) : null}
                              </div>

                              <div className="flex items-center gap-1">
                                {isUser && !isStreaming && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingMsgId(msg.id);
                                      setEditingText(msg.content);
                                    }}
                                    title="Edit & resend"
                                    className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {!isUser && !isStreaming && (
                                  <button
                                    type="button"
                                    onClick={() => handleRegenerate(idx)}
                                    title="Regenerate from here"
                                    className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                                  >
                                    <RotateCw className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleCopyMessage(msg.id, msg.content)}
                                  title="Copy message"
                                  className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                                >
                                  {copiedMsgId === msg.id ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            </div>

                            {/* User attachments */}
                            {msg.images && msg.images.length > 0 && (
                              <div className="flex flex-wrap gap-2 mb-3">
                                {msg.images.map((img) => (
                                  <img
                                    key={img.id}
                                    src={img.previewUrl}
                                    alt={img.name}
                                    referrerPolicy="no-referrer"
                                    className="h-28 w-auto rounded-lg border border-zinc-200 dark:border-zinc-800 object-cover"
                                  />
                                ))}
                              </div>
                            )}

                            {isEditing ? (
                              <div className="space-y-2">
                                <textarea
                                  rows={3}
                                  value={editingText}
                                  onChange={(e) => setEditingText(e.target.value)}
                                  className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#12151B] text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                                />
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditingMsgId(null)}
                                    className="px-3 py-1.5 text-xs rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveEditedMessage(idx)}
                                    className="px-3 py-1.5 text-xs font-medium rounded-md bg-orange-600 text-white hover:bg-orange-500 cursor-pointer"
                                  >
                                    Save & Resend
                                  </button>
                                </div>
                              </div>
                            ) : isUser ? (
                              <div className="text-[15px] leading-[1.65] text-zinc-900 dark:text-zinc-100 whitespace-pre-wrap break-words bg-zinc-100/80 dark:bg-[#151921] px-4 py-3 rounded-xl border border-zinc-200/80 dark:border-zinc-800/80">
                                {msg.content}
                              </div>
                            ) : (
                              <div className="space-y-3">
                                <MarkdownRenderer
                                  content={msg.content}
                                  thinking={msg.thinking}
                                  isStreaming={isStreaming && isLast}
                                />
                                {msg.error && (
                                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                                    <span className="font-mono break-words">Error: {msg.error}</span>
                                    {!isStreaming && (
                                      <button
                                        type="button"
                                        onClick={() => handleRegenerate(idx)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-500 text-white font-sans font-medium whitespace-nowrap shrink-0 cursor-pointer"
                                      >
                                        <RotateCw className="w-3 h-3" />
                                        <span>Retry</span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </article>
                        );
                      })}
                      <div ref={messagesEndRef} />
                    </div>
                  )}
                </div>

                {/* Composer Dock */}
                <div className="shrink-0 px-4 sm:px-8 pb-4 pt-2 border-t border-zinc-200/70 dark:border-zinc-800/60 bg-zinc-50 dark:bg-[#0B0D10]">
                  <div className="max-w-3xl mx-auto">
                    {pendingImages.length > 0 && (
                      <div className="flex flex-wrap gap-2 mb-2.5">
                        {pendingImages.map((img) => (
                          <div key={img.id} className="relative group">
                            <img
                              src={img.previewUrl}
                              alt={img.name}
                              referrerPolicy="no-referrer"
                              className="h-16 w-16 rounded-lg object-cover border border-zinc-200 dark:border-zinc-800"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setPendingImages((prev) => prev.filter((p) => p.id !== img.id))
                              }
                              aria-label={`Remove ${img.name}`}
                              className="absolute -top-1.5 -right-1.5 p-0.5 rounded-full bg-zinc-900 text-white border border-zinc-700 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="rounded-xl border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-[#12151B] focus-within:border-orange-500 transition-colors">
                      <textarea
                        ref={textareaRef}
                        rows={1}
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSend();
                          }
                        }}
                        placeholder={`Message ${activeProfile.model}...`}
                        className="w-full px-4 pt-3.5 pb-2 bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none resize-none max-h-[220px]"
                      />

                      <div className="flex items-center justify-between px-3 pb-2.5 pt-1 gap-2">
                        <div className="flex items-center gap-1">
                          <input
                            ref={textFileInputRef}
                            type="file"
                            accept=".txt,.md,.json,.csv,.ts,.tsx,.js,.jsx,.py,.rs,.go,.html,.css,.sql,.yaml,.yml,.log"
                            className="hidden"
                            onChange={(e) => {
                              handleTextFileAttach(e.target.files);
                              e.target.value = '';
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => textFileInputRef.current?.click()}
                            title="Attach text or code file"
                            className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                          >
                            <Paperclip className="w-4 h-4" />
                          </button>

                          {activePreset?.supportsVision && (
                            <>
                              <input
                                ref={imageInputRef}
                                type="file"
                                accept="image/*"
                                multiple
                                className="hidden"
                                onChange={(e) => {
                                  handleImageFiles(e.target.files);
                                  e.target.value = '';
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => imageInputRef.current?.click()}
                                title="Attach image"
                                className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                              >
                                <ImagePlus className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="hidden sm:inline text-[11px] text-zinc-400 dark:text-zinc-500">
                            Enter to send · Shift+Enter for newline
                          </span>

                          {isStreaming ? (
                            <button
                              type="button"
                              onClick={handleStopStreaming}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <Square className="w-3.5 h-3.5 fill-current" />
                              <span>Stop</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSend()}
                              disabled={!input.trim() && pendingImages.length === 0}
                              aria-label="Send message"
                              className="inline-flex items-center justify-center p-2 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-40 disabled:hover:bg-orange-600 text-white transition-colors cursor-pointer"
                            >
                              <ArrowUp className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </main>

          {/* Right Parameters Drawer */}
          {activeChat && (
            <ParametersDrawer
              isOpen={paramsOpen}
              onClose={() => setParamsOpen(false)}
              systemPrompt={activeChat.systemPrompt}
              onSystemPromptChange={(val) =>
                updateActiveChat((c) => ({ ...c, systemPrompt: val }))
              }
              params={activeChat.params}
              onParamsChange={(next) =>
                updateActiveChat((c) => ({ ...c, params: next }))
              }
            />
          )}
        </div>
      </div>

      {/* API Key Modal */}
      {keyModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setKeyModalOpen(false);
          }}
        >
          <KeySetupPanel
            isModal
            profiles={profiles}
            activeProfileId={activeProfileId}
            autoFailover={autoFailover}
            onAutoFailoverChange={setAutoFailover}
            onSaveProfile={handleSaveProfile}
            onSelectProfile={setActiveProfileId}
            onDeleteProfile={handleDeleteProfile}
            onClose={() => setKeyModalOpen(false)}
          />
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
