import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { getProviderPreset } from '../providers';
import type {
  ChatImage,
  ModelOption,
  ProviderId,
  SamplingParams,
  TokenUsage,
} from '../types';

export interface DirectMessageInput {
  role: 'user' | 'assistant' | 'system';
  content: string;
  images?: Array<Pick<ChatImage, 'mimeType' | 'data'>>;
}

export interface DirectChatRequest {
  provider: ProviderId;
  apiKey: string;
  baseUrl: string;
  model: string;
  systemPrompt: string;
  params: SamplingParams;
  messages: DirectMessageInput[];
}

export type StreamEventHandler = (event: {
  type: 'delta' | 'thinking' | 'usage' | 'error' | 'done';
  text?: string;
  usage?: TokenUsage;
  error?: string;
  status?: number;
}) => void;

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function normalizeUrl(provider: ProviderId, rawBaseUrl?: string): string {
  const fallback = getProviderPreset(provider).defaultBaseUrl;
  const candidate = (rawBaseUrl || fallback || '').trim().replace(/\/+$/, '');
  if (!candidate) {
    throw new Error('A Base URL is required for custom endpoints.');
  }
  return candidate;
}

function extractErrMsg(rawText: string, status: number): string {
  try {
    const parsed = JSON.parse(rawText);
    if (typeof parsed?.error?.message === 'string') return parsed.error.message;
    if (typeof parsed?.error === 'string') return parsed.error;
    if (typeof parsed?.message === 'string') return parsed.message;
    if (Array.isArray(parsed) && parsed[0]?.error?.message) return parsed[0].error.message;
  } catch {
    // ignore
  }
  const trimmed = rawText.trim();
  if (trimmed.length > 0 && trimmed.length < 500) return trimmed;
  return `Provider returned HTTP ${status}`;
}

async function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchWithRetry(
  url: string,
  init: RequestInit & { signal: AbortSignal },
  maxRetries = 2
): Promise<Response> {
  let attempt = 0;
  while (true) {
    const response = await fetch(url, init);
    const retryable =
      response.status === 429 ||
      response.status === 502 ||
      response.status === 503 ||
      response.status === 504;
    if (!retryable || attempt >= maxRetries) {
      return response;
    }
    await response.arrayBuffer().catch(() => undefined);
    const delayMs = 900 * Math.pow(2, attempt);
    attempt += 1;
    await sleepWithAbort(delayMs, init.signal);
  }
}

async function httpGetJson(url: string, headers: Record<string, string>) {
  try {
    const res = await fetch(url, { headers });
    const text = await res.text();
    if (!res.ok) throw new Error(extractErrMsg(text, res.status));
    return JSON.parse(text);
  } catch (err) {
    if (isNativeApp()) {
      const nativeRes = await CapacitorHttp.get({ url, headers });
      const data =
        typeof nativeRes.data === 'string' ? JSON.parse(nativeRes.data) : nativeRes.data;
      if (nativeRes.status < 200 || nativeRes.status >= 300) {
        throw new Error(extractErrMsg(JSON.stringify(data), nativeRes.status));
      }
      return data;
    }
    throw err;
  }
}

export async function fetchModelsWithFallback(params: {
  provider: ProviderId;
  apiKey: string;
  baseUrl: string;
}): Promise<ModelOption[]> {
  if (!isNativeApp()) {
    try {
      const res = await fetch('/api/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Could not load models.');
        }
        return Array.isArray(data.models) ? data.models : [];
      }
    } catch (err) {
      // Only fall through to direct browser fetch if backend proxy route isn't present
      if (err instanceof Error && !err.message.includes('JSON')) {
        throw err;
      }
    }
  }

  const baseUrl = normalizeUrl(params.provider, params.baseUrl);
  const apiKey = params.apiKey.trim();

  if (params.provider === 'anthropic') {
    const json = await httpGetJson(`${baseUrl}/models`, {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
      Accept: 'application/json',
    });
    const rawList = Array.isArray(json?.data) ? json.data : [];
    return rawList.map((item: { id: string; display_name?: string }) => ({
      id: item.id,
      name: item.display_name || item.id,
    }));
  }

  if (params.provider === 'gemini') {
    const json = await httpGetJson(`${baseUrl}/models`, {
      'x-goog-api-key': apiKey,
      Accept: 'application/json',
    });
    const rawList = Array.isArray(json?.models) ? json.models : [];
    return rawList
      .filter(
        (item: { supportedGenerationMethods?: string[] }) =>
          !item.supportedGenerationMethods ||
          item.supportedGenerationMethods.includes('generateContent')
      )
      .map((item: { name: string; displayName?: string; inputTokenLimit?: number }) => ({
        id: item.name.replace(/^models\//, ''),
        name: item.displayName || item.name.replace(/^models\//, ''),
        contextLength: item.inputTokenLimit,
      }));
  }

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const json = await httpGetJson(`${baseUrl}/models`, headers);
  const rawList = Array.isArray(json?.data)
    ? json.data
    : Array.isArray(json?.models)
    ? json.models
    : [];
  return rawList
    .map((item: { id?: string; name?: string; context_length?: number }) => ({
      id: item.id || item.name || '',
      name: item.name || item.id || '',
      contextLength: item.context_length,
    }))
    .filter((m: ModelOption) => Boolean(m.id))
    .sort((a: ModelOption, b: ModelOption) => a.id.localeCompare(b.id));
}

async function runDirectOpenAIChat(
  req: DirectChatRequest,
  signal: AbortSignal,
  onEvent: StreamEventHandler
) {
  const baseUrl = normalizeUrl(req.provider, req.baseUrl);
  const apiKey = req.apiKey.trim();
  const shouldStream = req.params.stream !== false;

  const formattedMessages: Array<Record<string, unknown>> = [];
  if (req.systemPrompt.trim()) {
    formattedMessages.push({ role: 'system', content: req.systemPrompt.trim() });
  }
  for (const msg of req.messages) {
    if (msg.images && msg.images.length > 0 && msg.role === 'user') {
      const parts: Array<Record<string, unknown>> = [];
      if (msg.content) parts.push({ type: 'text', text: msg.content });
      for (const img of msg.images) {
        parts.push({
          type: 'image_url',
          image_url: { url: `data:${img.mimeType};base64,${img.data}` },
        });
      }
      formattedMessages.push({ role: msg.role, content: parts });
    } else {
      formattedMessages.push({ role: msg.role, content: msg.content });
    }
  }

  const payload: Record<string, unknown> = {
    model: req.model,
    messages: formattedMessages,
    stream: shouldStream,
  };
  if (typeof req.params.temperature === 'number') payload.temperature = req.params.temperature;
  if (typeof req.params.topP === 'number') payload.top_p = req.params.topP;
  if (req.params.maxTokens > 0) payload.max_tokens = req.params.maxTokens;
  if (req.params.frequencyPenalty !== 0) payload.frequency_penalty = req.params.frequencyPenalty;
  if (req.params.presencePenalty !== 0) payload.presence_penalty = req.params.presencePenalty;
  if (shouldStream && (req.provider === 'openai' || req.provider === 'openrouter')) {
    payload.stream_options = { include_usage: true };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  if (req.provider === 'openrouter') {
    headers['HTTP-Referer'] = window.location.origin || 'https://openkey.studio';
    headers['X-Title'] = 'OpenKey Studio';
  }

  const endpoint = `${baseUrl}/chat/completions`;
  let upstream: Response;
  try {
    upstream = await fetchWithRetry(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal,
    });
  } catch (fetchErr) {
    if (isNativeApp()) {
      // Fallback to Capacitor native HTTP (bypasses CORS for custom endpoints, non-streaming)
      const nativeRes = await CapacitorHttp.post({
        url: endpoint,
        headers,
        data: { ...payload, stream: false },
      });
      const data =
        typeof nativeRes.data === 'string' ? JSON.parse(nativeRes.data) : nativeRes.data;
      if (nativeRes.status < 200 || nativeRes.status >= 300) {
        onEvent({
          type: 'error',
          status: nativeRes.status,
          error: extractErrMsg(JSON.stringify(data), nativeRes.status),
        });
        return;
      }
      const choiceObj = data?.choices?.[0];
      const msgObj = choiceObj?.message;
      if (msgObj?.reasoning_content || msgObj?.reasoning) {
        onEvent({ type: 'thinking', text: msgObj.reasoning_content || msgObj.reasoning });
      }
      const textOut = msgObj?.content ?? choiceObj?.text ?? '';
      if (textOut) onEvent({ type: 'delta', text: textOut });
      if (data?.usage) {
        onEvent({
          type: 'usage',
          usage: {
            promptTokens: data.usage.prompt_tokens,
            completionTokens: data.usage.completion_tokens,
            totalTokens: data.usage.total_tokens,
          },
        });
      }
      onEvent({ type: 'done' });
      return;
    }
    throw fetchErr;
  }

  if (!upstream.ok) {
    const errText = await upstream.text();
    onEvent({
      type: 'error',
      status: upstream.status,
      error: extractErrMsg(errText, upstream.status),
    });
    return;
  }

  const contentType = upstream.headers.get('content-type') || '';
  if (!shouldStream || !upstream.body || contentType.includes('application/json')) {
    const json = await upstream.json();
    const choiceObj = json?.choices?.[0];
    const msgObj = choiceObj?.message;
    if (msgObj?.reasoning_content || msgObj?.reasoning) {
      onEvent({ type: 'thinking', text: msgObj.reasoning_content || msgObj.reasoning });
    }
    const textOut = msgObj?.content ?? choiceObj?.text ?? '';
    if (textOut) onEvent({ type: 'delta', text: textOut });
    if (json?.usage) {
      onEvent({
        type: 'usage',
        usage: {
          promptTokens: json.usage.prompt_tokens,
          completionTokens: json.usage.completion_tokens,
          totalTokens: json.usage.total_tokens,
        },
      });
    }
    onEvent({ type: 'done' });
    return;
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let emittedAny = false;
  let lastFinishReason = '';

  const parseLine = (rawLine: string): boolean => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return false;
    const dataStr = line.slice(5).trim();
    if (dataStr === '[DONE]') return true;
    try {
      const parsed = JSON.parse(dataStr);
      if (parsed?.error) {
        onEvent({
          type: 'error',
          error: parsed.error.message || JSON.stringify(parsed.error),
        });
        emittedAny = true;
        return true;
      }
      const choice0 = parsed?.choices?.[0];
      if (choice0?.finish_reason) lastFinishReason = choice0.finish_reason;
      const delta = choice0?.delta;
      if (delta?.reasoning_content || delta?.reasoning) {
        onEvent({ type: 'thinking', text: delta.reasoning_content || delta.reasoning });
        emittedAny = true;
      }
      const textChunk =
        typeof delta?.content === 'string'
          ? delta.content
          : typeof choice0?.text === 'string'
          ? choice0.text
          : '';
      if (textChunk) {
        onEvent({ type: 'delta', text: textChunk });
        emittedAny = true;
      }
      if (parsed?.usage) {
        onEvent({
          type: 'usage',
          usage: {
            promptTokens: parsed.usage.prompt_tokens,
            completionTokens: parsed.usage.completion_tokens,
            totalTokens: parsed.usage.total_tokens,
          },
        });
      }
    } catch {
      // ignore partial chunk
    }
    return false;
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const rawLine of lines) {
      if (parseLine(rawLine)) {
        if (emittedAny) {
          onEvent({ type: 'done' });
          return;
        }
        break;
      }
    }
  }
  if (buffer.trim()) parseLine(buffer);
  if (!emittedAny && lastFinishReason) {
    onEvent({
      type: 'error',
      error: `Model stopped with reason: ${lastFinishReason} (no output text).`,
    });
    return;
  }
  onEvent({ type: 'done' });
}

async function runDirectAnthropicChat(
  req: DirectChatRequest,
  signal: AbortSignal,
  onEvent: StreamEventHandler
) {
  const baseUrl = normalizeUrl(req.provider, req.baseUrl);
  const shouldStream = req.params.stream !== false;
  const formattedMessages = req.messages
    .filter((m) => m.role !== 'system')
    .map((msg) => {
      if (msg.images && msg.images.length > 0 && msg.role === 'user') {
        const blocks: Array<Record<string, unknown>> = msg.images.map((img) => ({
          type: 'image',
          source: { type: 'base64', media_type: img.mimeType, data: img.data },
        }));
        if (msg.content) blocks.push({ type: 'text', text: msg.content });
        return { role: msg.role, content: blocks };
      }
      return { role: msg.role, content: msg.content };
    });

  const payload: Record<string, unknown> = {
    model: req.model,
    messages: formattedMessages,
    max_tokens: req.params.maxTokens > 0 ? req.params.maxTokens : 4096,
    stream: shouldStream,
    temperature: Math.min(1, Math.max(0, req.params.temperature)),
    top_p: req.params.topP,
  };
  if (req.systemPrompt.trim()) payload.system = req.systemPrompt.trim();

  const upstream = await fetchWithRetry(`${baseUrl}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': req.apiKey.trim(),
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify(payload),
    signal,
  });

  if (!upstream.ok) {
    const errText = await upstream.text();
    onEvent({
      type: 'error',
      status: upstream.status,
      error: extractErrMsg(errText, upstream.status),
    });
    return;
  }

  const contentType = upstream.headers.get('content-type') || '';
  if (!shouldStream || !upstream.body || contentType.includes('application/json')) {
    const json = await upstream.json();
    const blocks = Array.isArray(json?.content) ? json.content : [];
    for (const block of blocks) {
      if (block.type === 'thinking' && block.thinking) {
        onEvent({ type: 'thinking', text: block.thinking });
      } else if (block.type === 'text' && block.text) {
        onEvent({ type: 'delta', text: block.text });
      }
    }
    onEvent({ type: 'done' });
    return;
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let inputTokens = 0;

  const parseLine = (rawLine: string): boolean => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return false;
    const dataStr = line.slice(5).trim();
    if (!dataStr) return false;
    try {
      const parsed = JSON.parse(dataStr);
      if (parsed.type === 'message_start' && parsed.message?.usage) {
        inputTokens = parsed.message.usage.input_tokens || 0;
      } else if (parsed.type === 'content_block_delta') {
        if (parsed.delta?.type === 'text_delta' && parsed.delta.text) {
          onEvent({ type: 'delta', text: parsed.delta.text });
        } else if (parsed.delta?.type === 'thinking_delta' && parsed.delta.thinking) {
          onEvent({ type: 'thinking', text: parsed.delta.thinking });
        }
      } else if (parsed.type === 'message_delta' && parsed.usage) {
        const outputTokens = parsed.usage.output_tokens || 0;
        onEvent({
          type: 'usage',
          usage: {
            promptTokens: inputTokens,
            completionTokens: outputTokens,
            totalTokens: inputTokens + outputTokens,
          },
        });
      } else if (parsed.type === 'error') {
        onEvent({ type: 'error', error: parsed.error?.message || 'Anthropic stream error' });
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const rawLine of lines) {
      if (parseLine(rawLine)) return;
    }
  }
  if (buffer.trim()) parseLine(buffer);
  onEvent({ type: 'done' });
}

async function runDirectGeminiChat(
  req: DirectChatRequest,
  signal: AbortSignal,
  onEvent: StreamEventHandler
) {
  const baseUrl = normalizeUrl(req.provider, req.baseUrl);
  const shouldStream = req.params.stream !== false;
  const cleanModel = req.model.replace(/^models\//, '');
  const isGemini4 = cleanModel.startsWith('gemini-4-');

  const contents = req.messages
    .filter((m) => m.role !== 'system')
    .map((msg) => {
      const parts: Array<Record<string, unknown>> = [];
      if (msg.images && msg.images.length > 0 && msg.role === 'user') {
        for (const img of msg.images) {
          parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
        }
      }
      if (msg.content && msg.content.trim()) {
        parts.push({ text: msg.content });
      }
      return { role: msg.role === 'assistant' ? 'model' : 'user', parts };
    })
    .filter((t) => t.parts.length > 0);

  const generationConfig: Record<string, unknown> = {};
  if (!isGemini4) {
    generationConfig.temperature = req.params.temperature;
    generationConfig.topP = req.params.topP;
    if (req.params.maxTokens > 0) generationConfig.maxOutputTokens = req.params.maxTokens;
  } else if (req.params.maxTokens > 4096) {
    generationConfig.maxOutputTokens = req.params.maxTokens;
  }

  const payload: Record<string, unknown> = {
    contents,
    safetySettings: [
      { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
      { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
      { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
      { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' },
    ],
  };
  if (Object.keys(generationConfig).length > 0) payload.generationConfig = generationConfig;
  if (req.systemPrompt.trim()) {
    payload.systemInstruction = { parts: [{ text: req.systemPrompt.trim() }] };
  }

  const endpoint = shouldStream
    ? `${baseUrl}/models/${encodeURIComponent(cleanModel)}:streamGenerateContent?alt=sse`
    : `${baseUrl}/models/${encodeURIComponent(cleanModel)}:generateContent`;

  const upstream = await fetchWithRetry(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': req.apiKey.trim(),
    },
    body: JSON.stringify(payload),
    signal,
  });

  if (!upstream.ok) {
    const errText = await upstream.text();
    onEvent({
      type: 'error',
      status: upstream.status,
      error: extractErrMsg(errText, upstream.status),
    });
    return;
  }

  let emittedAny = false;
  let lastFinishReason = '';
  let blockReason = '';

  const emitChunk = (parsed: Record<string, unknown>): boolean => {
    const errObj = parsed?.error as { message?: string } | undefined;
    if (errObj) {
      onEvent({ type: 'error', error: errObj.message || 'Gemini stream error' });
      emittedAny = true;
      return true;
    }
    const feedback = parsed?.promptFeedback as { blockReason?: string } | undefined;
    if (feedback?.blockReason) blockReason = feedback.blockReason;
    const candidates = parsed?.candidates as
      | Array<{
          finishReason?: string;
          content?: { parts?: Array<{ thought?: boolean; text?: string }> };
        }>
      | undefined;
    const candidate = candidates?.[0];
    if (candidate?.finishReason) lastFinishReason = candidate.finishReason;
    for (const part of candidate?.content?.parts || []) {
      if (part.thought && part.text) {
        onEvent({ type: 'thinking', text: part.text });
        emittedAny = true;
      } else if (part.text) {
        onEvent({ type: 'delta', text: part.text });
        emittedAny = true;
      }
    }
    const usage = parsed?.usageMetadata as
      | { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number }
      | undefined;
    if (usage) {
      onEvent({
        type: 'usage',
        usage: {
          promptTokens: usage.promptTokenCount,
          completionTokens: usage.candidatesTokenCount,
          totalTokens: usage.totalTokenCount,
        },
      });
    }
    return false;
  };

  const contentType = upstream.headers.get('content-type') || '';
  if (!shouldStream || !upstream.body || contentType.includes('application/json')) {
    const json = (await upstream.json()) as Record<string, unknown>;
    if (emitChunk(json)) return;
    if (!emittedAny && (blockReason || lastFinishReason)) {
      onEvent({
        type: 'error',
        error: blockReason
          ? `Prompt blocked by Gemini (${blockReason}).`
          : `Model stopped with reason: ${lastFinishReason} (no output text).`,
      });
      return;
    }
    onEvent({ type: 'done' });
    return;
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const parseLine = (rawLine: string): boolean => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return false;
    const dataStr = line.slice(5).trim();
    if (!dataStr || dataStr === '[DONE]') return false;
    try {
      return emitChunk(JSON.parse(dataStr) as Record<string, unknown>);
    } catch {
      return false;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const rawLine of lines) {
      if (parseLine(rawLine)) return;
    }
  }
  if (buffer.trim() && parseLine(buffer)) return;
  if (!emittedAny && (blockReason || lastFinishReason)) {
    onEvent({
      type: 'error',
      error: blockReason
        ? `Prompt blocked by Gemini (${blockReason}).`
        : `Model stopped with reason: ${lastFinishReason} (no output text).`,
    });
    return;
  }
  onEvent({ type: 'done' });
}

export async function streamChatWithFallback(
  req: DirectChatRequest,
  signal: AbortSignal,
  onEvent: StreamEventHandler
) {
  if (!isNativeApp()) {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify(req),
    });

    const contentType = response.headers.get('content-type') || '';
    const isProxyPresent =
      response.status !== 404 &&
      response.status !== 405 &&
      (contentType.includes('text/event-stream') || contentType.includes('application/json'));

    if (isProxyPresent) {
      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        onEvent({
          type: 'error',
          status: response.status,
          error: errJson.error || `Request failed (${response.status})`,
        });
        return;
      }
      if (!response.body) {
        onEvent({ type: 'error', error: 'No response stream received from server.' });
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      const processSseLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) return;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) return;
        try {
          onEvent(JSON.parse(jsonStr));
        } catch {
          // ignore malformed SSE chunk
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const rawLine of lines) {
          processSseLine(rawLine);
        }
      }
      if (buffer.trim()) {
        processSseLine(buffer);
      }
      return;
    }
  }

  // Native Android APK or static hosting: call provider directly
  if (req.provider === 'anthropic') {
    await runDirectAnthropicChat(req, signal, onEvent);
  } else if (req.provider === 'gemini') {
    await runDirectGeminiChat(req, signal, onEvent);
  } else {
    await runDirectOpenAIChat(req, signal, onEvent);
  }
}
