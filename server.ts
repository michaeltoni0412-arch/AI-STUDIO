import express from 'express';
import { createServer as createHttpServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type ProviderId =
  | 'openrouter'
  | 'openai'
  | 'anthropic'
  | 'xai'
  | 'groq'
  | 'deepseek'
  | 'together'
  | 'mistral'
  | 'gemini'
  | 'ollama'
  | 'custom';

interface ChatImageInput {
  mimeType: string;
  data: string;
}

interface ChatMessageInput {
  role: 'user' | 'assistant' | 'system';
  content: string;
  images?: ChatImageInput[];
}

interface ChatParamsInput {
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  frequencyPenalty?: number;
  presencePenalty?: number;
  stream?: boolean;
}

interface ChatRequestBody {
  provider: ProviderId;
  apiKey?: string;
  baseUrl?: string;
  model: string;
  messages: ChatMessageInput[];
  systemPrompt?: string;
  params?: ChatParamsInput;
}

interface ModelsRequestBody {
  provider: ProviderId;
  apiKey?: string;
  baseUrl?: string;
}

const DEFAULT_BASE_URLS: Record<ProviderId, string> = {
  openrouter: 'https://openrouter.ai/api/v1',
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  xai: 'https://api.x.ai/v1',
  groq: 'https://api.groq.com/openai/v1',
  deepseek: 'https://api.deepseek.com/v1',
  together: 'https://api.together.xyz/v1',
  mistral: 'https://api.mistral.ai/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  ollama: 'http://localhost:11434/v1',
  custom: '',
};

function sanitizeBaseUrl(provider: ProviderId, rawBaseUrl?: string): string {
  const candidate = (rawBaseUrl || DEFAULT_BASE_URLS[provider] || '').trim();
  if (!candidate) {
    throw new Error('A Base URL is required for custom endpoints.');
  }
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Invalid Base URL format. Include http:// or https://.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Base URL must use http:// or https://.');
  }
  return candidate.replace(/\/+$/, '');
}

function writeSseEvent(res: express.Response, payload: Record<string, unknown>) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function extractErrorMessage(rawText: string, status: number): string {
  try {
    const parsed = JSON.parse(rawText);
    if (typeof parsed?.error?.message === 'string') return parsed.error.message;
    if (typeof parsed?.error === 'string') return parsed.error;
    if (typeof parsed?.message === 'string') return parsed.message;
    if (Array.isArray(parsed) && parsed[0]?.error?.message) return parsed[0].error.message;
  } catch {
    // ignore JSON parse failure
  }
  const trimmed = rawText.trim();
  if (trimmed.length > 0 && trimmed.length < 500) {
    return trimmed;
  }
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
    // Drain body before retrying
    await response.arrayBuffer().catch(() => undefined);
    const delayMs = 900 * Math.pow(2, attempt);
    attempt += 1;
    await sleepWithAbort(delayMs, init.signal);
  }
}

async function handleOpenAIModels(baseUrl: string, apiKey: string) {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  const response = await fetch(`${baseUrl}/models`, { headers });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(extractErrorMessage(text, response.status));
  }
  const json = JSON.parse(text);
  const rawList = Array.isArray(json?.data) ? json.data : Array.isArray(json?.models) ? json.models : [];
  return rawList
    .map((item: { id?: string; name?: string; context_length?: number }) => ({
      id: item.id || item.name || '',
      name: item.name || item.id || '',
      contextLength: item.context_length,
    }))
    .filter((m: { id: string }) => Boolean(m.id))
    .sort((a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id));
}

async function handleAnthropicModels(baseUrl: string, apiKey: string) {
  const response = await fetch(`${baseUrl}/models`, {
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      Accept: 'application/json',
    },
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(extractErrorMessage(text, response.status));
  }
  const json = JSON.parse(text);
  const rawList = Array.isArray(json?.data) ? json.data : [];
  return rawList.map((item: { id: string; display_name?: string }) => ({
    id: item.id,
    name: item.display_name || item.id,
  }));
}

async function handleGeminiModels(baseUrl: string, apiKey: string) {
  const response = await fetch(`${baseUrl}/models`, {
    headers: {
      'x-goog-api-key': apiKey,
      Accept: 'application/json',
    },
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(extractErrorMessage(text, response.status));
  }
  const json = JSON.parse(text);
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

async function streamOpenAIChat(
  res: express.Response,
  body: ChatRequestBody,
  baseUrl: string,
  signal: AbortSignal
) {
  const apiKey = (body.apiKey || '').trim();
  const shouldStream = body.params?.stream !== false;

  const formattedMessages: Array<Record<string, unknown>> = [];
  if (body.systemPrompt && body.systemPrompt.trim()) {
    formattedMessages.push({
      role: 'system',
      content: body.systemPrompt.trim(),
    });
  }

  for (const msg of body.messages) {
    if (msg.images && msg.images.length > 0 && msg.role === 'user') {
      const parts: Array<Record<string, unknown>> = [];
      if (msg.content) {
        parts.push({ type: 'text', text: msg.content });
      }
      for (const img of msg.images) {
        parts.push({
          type: 'image_url',
          image_url: {
            url: `data:${img.mimeType};base64,${img.data}`,
          },
        });
      }
      formattedMessages.push({ role: msg.role, content: parts });
    } else {
      formattedMessages.push({ role: msg.role, content: msg.content });
    }
  }

  const payload: Record<string, unknown> = {
    model: body.model,
    messages: formattedMessages,
    stream: shouldStream,
  };

  if (typeof body.params?.temperature === 'number') {
    payload.temperature = body.params.temperature;
  }
  if (typeof body.params?.topP === 'number') {
    payload.top_p = body.params.topP;
  }
  if (typeof body.params?.maxTokens === 'number' && body.params.maxTokens > 0) {
    payload.max_tokens = body.params.maxTokens;
  }
  if (
    typeof body.params?.frequencyPenalty === 'number' &&
    body.params.frequencyPenalty !== 0
  ) {
    payload.frequency_penalty = body.params.frequencyPenalty;
  }
  if (
    typeof body.params?.presencePenalty === 'number' &&
    body.params.presencePenalty !== 0
  ) {
    payload.presence_penalty = body.params.presencePenalty;
  }
  if (shouldStream && (body.provider === 'openai' || body.provider === 'openrouter')) {
    payload.stream_options = { include_usage: true };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  if (body.provider === 'openrouter') {
    headers['HTTP-Referer'] = process.env.APP_URL || 'http://localhost:3000';
    headers['X-Title'] = 'OpenKey Studio';
  }

  const upstream = await fetchWithRetry(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal,
  });

  if (!upstream.ok) {
    const errText = await upstream.text();
    writeSseEvent(res, {
      type: 'error',
      status: upstream.status,
      error: extractErrorMessage(errText, upstream.status),
    });
    return;
  }

  const contentType = upstream.headers.get('content-type') || '';
  if (!shouldStream || !upstream.body || contentType.includes('application/json')) {
    const json = await upstream.json();
    const choiceObj = json?.choices?.[0];
    const choice = choiceObj?.message;
    let emitted = false;
    if (choice?.reasoning_content || choice?.reasoning) {
      writeSseEvent(res, {
        type: 'thinking',
        text: choice.reasoning_content || choice.reasoning,
      });
      emitted = true;
    }
    const textOut = choice?.content ?? choiceObj?.text ?? '';
    if (textOut) {
      writeSseEvent(res, { type: 'delta', text: textOut });
      emitted = true;
    }
    if (json?.usage) {
      writeSseEvent(res, {
        type: 'usage',
        usage: {
          promptTokens: json.usage.prompt_tokens,
          completionTokens: json.usage.completion_tokens,
          totalTokens: json.usage.total_tokens,
        },
      });
    }
    if (!emitted && choiceObj?.finish_reason) {
      writeSseEvent(res, {
        type: 'error',
        error: `Model stopped with reason: ${choiceObj.finish_reason} (no output text).`,
      });
      return;
    }
    writeSseEvent(res, { type: 'done' });
    return;
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let rawSample = '';
  let bytesRead = 0;
  let emittedAny = false;
  let lastFinishReason = '';

  const processOpenAILine = (rawLine: string): boolean => {
    const line = rawLine.trim();
    if (!line || !line.startsWith('data:')) return false;
    const dataStr = line.slice(5).trim();
    if (dataStr === '[DONE]') {
      return true;
    }
    try {
      const parsed = JSON.parse(dataStr);
      if (parsed?.error) {
        writeSseEvent(res, {
          type: 'error',
          error: parsed.error.message || JSON.stringify(parsed.error),
        });
        emittedAny = true;
        return true;
      }
      const choice0 = parsed?.choices?.[0];
      if (choice0?.finish_reason) {
        lastFinishReason = choice0.finish_reason;
      }
      const delta = choice0?.delta;
      if (delta?.reasoning_content || delta?.reasoning) {
        writeSseEvent(res, {
          type: 'thinking',
          text: delta.reasoning_content || delta.reasoning,
        });
        emittedAny = true;
      }
      const textChunk =
        typeof delta?.content === 'string'
          ? delta.content
          : typeof choice0?.text === 'string'
          ? choice0.text
          : '';
      if (textChunk.length > 0) {
        writeSseEvent(res, { type: 'delta', text: textChunk });
        emittedAny = true;
      }
      if (parsed?.usage) {
        writeSseEvent(res, {
          type: 'usage',
          usage: {
            promptTokens: parsed.usage.prompt_tokens,
            completionTokens: parsed.usage.completion_tokens,
            totalTokens: parsed.usage.total_tokens,
          },
        });
      }
    } catch {
      // Ignore partial JSON lines
    }
    return false;
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunkText = decoder.decode(value, { stream: true });
    bytesRead += chunkText.length;
    if (rawSample.length < 400) {
      rawSample += chunkText.slice(0, 400 - rawSample.length);
    }
    buffer += chunkText;

    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      if (processOpenAILine(rawLine)) {
        if (!emittedAny) break;
        writeSseEvent(res, { type: 'done' });
        return;
      }
    }
  }
  if (buffer.trim()) {
    processOpenAILine(buffer);
  }
  if (!emittedAny) {
    const detail = lastFinishReason
      ? `Model stopped with reason: ${lastFinishReason} (no output text).`
      : `Provider returned HTTP ${upstream.status} (${contentType || 'unknown type'}, ${bytesRead} bytes) with no text chunks.${rawSample.trim() ? ` Sample: ${rawSample.trim().slice(0, 180)}` : ''}`;
    console.warn('[openkey] Empty OpenAI-compatible stream:', body.provider, body.model, detail);
    writeSseEvent(res, { type: 'error', error: detail });
    return;
  }
  writeSseEvent(res, { type: 'done' });
}

async function streamAnthropicChat(
  res: express.Response,
  body: ChatRequestBody,
  baseUrl: string,
  signal: AbortSignal
) {
  const apiKey = (body.apiKey || '').trim();
  const shouldStream = body.params?.stream !== false;

  const formattedMessages = body.messages
    .filter((m) => m.role !== 'system')
    .map((msg) => {
      if (msg.images && msg.images.length > 0 && msg.role === 'user') {
        const blocks: Array<Record<string, unknown>> = msg.images.map((img) => ({
          type: 'image',
          source: {
            type: 'base64',
            media_type: img.mimeType,
            data: img.data,
          },
        }));
        if (msg.content) {
          blocks.push({ type: 'text', text: msg.content });
        }
        return { role: msg.role, content: blocks };
      }
      return { role: msg.role, content: msg.content };
    });

  const payload: Record<string, unknown> = {
    model: body.model,
    messages: formattedMessages,
    max_tokens: body.params?.maxTokens && body.params.maxTokens > 0 ? body.params.maxTokens : 4096,
    stream: shouldStream,
  };

  if (body.systemPrompt && body.systemPrompt.trim()) {
    payload.system = body.systemPrompt.trim();
  }
  if (typeof body.params?.temperature === 'number') {
    payload.temperature = Math.min(1, Math.max(0, body.params.temperature));
  }
  if (typeof body.params?.topP === 'number') {
    payload.top_p = body.params.topP;
  }

  const upstream = await fetchWithRetry(`${baseUrl}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify(payload),
    signal,
  });

  if (!upstream.ok) {
    const errText = await upstream.text();
    writeSseEvent(res, {
      type: 'error',
      status: upstream.status,
      error: extractErrorMessage(errText, upstream.status),
    });
    return;
  }

  const contentType = upstream.headers.get('content-type') || '';
  if (!shouldStream || !upstream.body || contentType.includes('application/json')) {
    const json = await upstream.json();
    const contentBlocks = Array.isArray(json?.content) ? json.content : [];
    for (const block of contentBlocks) {
      if (block.type === 'thinking' && block.thinking) {
        writeSseEvent(res, { type: 'thinking', text: block.thinking });
      } else if (block.type === 'text' && block.text) {
        writeSseEvent(res, { type: 'delta', text: block.text });
      }
    }
    if (json?.usage) {
      writeSseEvent(res, {
        type: 'usage',
        usage: {
          promptTokens: json.usage.input_tokens,
          completionTokens: json.usage.output_tokens,
          totalTokens: (json.usage.input_tokens || 0) + (json.usage.output_tokens || 0),
        },
      });
    }
    writeSseEvent(res, { type: 'done' });
    return;
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let inputTokens = 0;

  const processAnthropicLine = (rawLine: string): boolean => {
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
          writeSseEvent(res, { type: 'delta', text: parsed.delta.text });
        } else if (parsed.delta?.type === 'thinking_delta' && parsed.delta.thinking) {
          writeSseEvent(res, { type: 'thinking', text: parsed.delta.thinking });
        }
      } else if (parsed.type === 'message_delta' && parsed.usage) {
        const outputTokens = parsed.usage.output_tokens || 0;
        writeSseEvent(res, {
          type: 'usage',
          usage: {
            promptTokens: inputTokens,
            completionTokens: outputTokens,
            totalTokens: inputTokens + outputTokens,
          },
        });
      } else if (parsed.type === 'error') {
        writeSseEvent(res, {
          type: 'error',
          error: parsed.error?.message || 'Anthropic stream error',
        });
        return true;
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
      if (processAnthropicLine(rawLine)) return;
    }
  }
  if (buffer.trim()) {
    processAnthropicLine(buffer);
  }
  writeSseEvent(res, { type: 'done' });
}

async function streamGeminiChat(
  res: express.Response,
  body: ChatRequestBody,
  baseUrl: string,
  signal: AbortSignal
) {
  const apiKey = (body.apiKey || '').trim();
  const shouldStream = body.params?.stream !== false;
  const cleanModel = body.model.replace(/^models\//, '');

  const contents = body.messages
    .filter((m) => m.role !== 'system')
    .map((msg) => {
      const parts: Array<Record<string, unknown>> = [];
      if (msg.images && msg.images.length > 0 && msg.role === 'user') {
        for (const img of msg.images) {
          parts.push({
            inlineData: {
              mimeType: img.mimeType,
              data: img.data,
            },
          });
        }
      }
      if (msg.content && msg.content.trim()) {
        parts.push({ text: msg.content });
      }
      return {
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    })
    .filter((turn) => turn.parts.length > 0);

  const isGemini4 = cleanModel.startsWith('gemini-4-');
  const generationConfig: Record<string, unknown> = {};
  if (!isGemini4) {
    if (typeof body.params?.temperature === 'number') {
      generationConfig.temperature = body.params.temperature;
    }
    if (typeof body.params?.topP === 'number') {
      generationConfig.topP = body.params.topP;
    }
    if (typeof body.params?.maxTokens === 'number' && body.params.maxTokens > 0) {
      generationConfig.maxOutputTokens = body.params.maxTokens;
    }
  } else if (typeof body.params?.maxTokens === 'number' && body.params.maxTokens > 4096) {
    generationConfig.maxOutputTokens = body.params.maxTokens;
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

  if (Object.keys(generationConfig).length > 0) {
    payload.generationConfig = generationConfig;
  }

  if (body.systemPrompt && body.systemPrompt.trim()) {
    payload.systemInstruction = {
      parts: [{ text: body.systemPrompt.trim() }],
    };
  }

  const endpoint = shouldStream
    ? `${baseUrl}/models/${encodeURIComponent(cleanModel)}:streamGenerateContent?alt=sse`
    : `${baseUrl}/models/${encodeURIComponent(cleanModel)}:generateContent`;

  const upstream = await fetchWithRetry(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(payload),
    signal,
  });

  if (!upstream.ok) {
    const errText = await upstream.text();
    writeSseEvent(res, {
      type: 'error',
      status: upstream.status,
      error: extractErrorMessage(errText, upstream.status),
    });
    return;
  }

  let emittedAny = false;
  let lastFinishReason = '';
  let blockReason = '';

  const emitGeminiChunk = (parsed: Record<string, unknown>): boolean => {
    const errObj = parsed?.error as { message?: string } | undefined;
    if (errObj) {
      writeSseEvent(res, {
        type: 'error',
        error: errObj.message || 'Gemini stream error',
      });
      emittedAny = true;
      return true;
    }
    const feedback = parsed?.promptFeedback as { blockReason?: string } | undefined;
    if (feedback?.blockReason) {
      blockReason = feedback.blockReason;
    }
    const candidates = parsed?.candidates as
      | Array<{
          finishReason?: string;
          content?: { parts?: Array<{ thought?: boolean; text?: string }> };
        }>
      | undefined;
    const candidate = candidates?.[0];
    if (candidate?.finishReason) {
      lastFinishReason = candidate.finishReason;
    }
    const parts = candidate?.content?.parts || [];
    for (const part of parts) {
      if (part.thought && part.text) {
        writeSseEvent(res, { type: 'thinking', text: part.text });
        emittedAny = true;
      } else if (part.text) {
        writeSseEvent(res, { type: 'delta', text: part.text });
        emittedAny = true;
      }
    }
    const usage = parsed?.usageMetadata as
      | {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
          totalTokenCount?: number;
        }
      | undefined;
    if (usage) {
      writeSseEvent(res, {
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
    if (emitGeminiChunk(json)) return;
    if (!emittedAny && (blockReason || lastFinishReason)) {
      writeSseEvent(res, {
        type: 'error',
        error: blockReason
          ? `Prompt blocked by Gemini (${blockReason}).`
          : `Model stopped with reason: ${lastFinishReason} (no output text).`,
      });
      return;
    }
    writeSseEvent(res, { type: 'done' });
    return;
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let rawFull = '';
  let bytesRead = 0;

  const processGeminiLine = (rawLine: string): boolean => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return false;
    const dataStr = line.slice(5).trim();
    if (!dataStr || dataStr === '[DONE]') return false;
    try {
      const parsed = JSON.parse(dataStr) as Record<string, unknown>;
      return emitGeminiChunk(parsed);
    } catch {
      // ignore partial chunk
    }
    return false;
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunkText = decoder.decode(value, { stream: true });
    bytesRead += chunkText.length;
    if (rawFull.length < 32000) {
      rawFull += chunkText;
    }
    buffer += chunkText;

    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      if (processGeminiLine(rawLine)) return;
    }
  }
  if (buffer.trim()) {
    if (processGeminiLine(buffer)) return;
  }
  // Fallback if upstream sent a JSON object/array instead of SSE lines
  if (!emittedAny && rawFull.trim()) {
    const trimmedRaw = rawFull.trim();
    if (trimmedRaw.startsWith('{') || trimmedRaw.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmedRaw);
        const items = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of items) {
          if (item && typeof item === 'object') {
            if (emitGeminiChunk(item as Record<string, unknown>)) return;
          }
        }
      } catch {
        // ignore
      }
    }
  }
  if (!emittedAny) {
    const detail = blockReason
      ? `Prompt blocked by Gemini (${blockReason}).`
      : lastFinishReason
      ? `Model stopped with reason: ${lastFinishReason} (no output text).`
      : `Gemini returned HTTP ${upstream.status} (${contentType || 'unknown type'}, ${bytesRead} bytes) with no text chunks.${rawFull.trim() ? ` Sample: ${rawFull.trim().slice(0, 180)}` : ''}`;
    console.warn('[openkey] Empty Gemini stream:', cleanModel, detail);
    writeSseEvent(res, {
      type: 'error',
      error: detail,
    });
    return;
  }
  writeSseEvent(res, { type: 'done' });
}

async function startServer() {
  const app = express();
  const httpServer = createHttpServer(app);
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/models', async (req, res) => {
    try {
      const { provider, apiKey = '', baseUrl } = req.body as ModelsRequestBody;
      if (!provider) {
        res.status(400).json({ error: 'Provider is required.' });
        return;
      }
      const normalizedUrl = sanitizeBaseUrl(provider, baseUrl);
      if (provider !== 'ollama' && provider !== 'custom' && !apiKey.trim()) {
        res.status(400).json({ error: 'API key is required to load models for this provider.' });
        return;
      }

      let models;
      if (provider === 'anthropic') {
        models = await handleAnthropicModels(normalizedUrl, apiKey.trim());
      } else if (provider === 'gemini') {
        models = await handleGeminiModels(normalizedUrl, apiKey.trim());
      } else {
        models = await handleOpenAIModels(normalizedUrl, apiKey.trim());
      }
      res.json({ models });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch models.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/chat', async (req, res) => {
    const body = req.body as ChatRequestBody;
    if (!body || !body.provider || !body.model || !Array.isArray(body.messages)) {
      res.status(400).json({ error: 'Missing required fields: provider, model, messages.' });
      return;
    }

    let normalizedUrl: string;
    try {
      normalizedUrl = sanitizeBaseUrl(body.provider, body.baseUrl);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid Base URL' });
      return;
    }

    if (
      body.provider !== 'ollama' &&
      body.provider !== 'custom' &&
      !(body.apiKey || '').trim()
    ) {
      res.status(400).json({ error: 'An API key is required for this provider.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const abortController = new AbortController();
    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
        abortController.abort();
      }
    });

    try {
      if (body.provider === 'anthropic') {
        await streamAnthropicChat(res, body, normalizedUrl, abortController.signal);
      } else if (body.provider === 'gemini') {
        await streamGeminiChat(res, body, normalizedUrl, abortController.signal);
      } else {
        await streamOpenAIChat(res, body, normalizedUrl, abortController.signal);
      }
    } catch (err) {
      if (!clientDisconnected) {
        const errObj = err as Error & { cause?: { message?: string; code?: string } };
        const causeDetail = errObj?.cause?.message || errObj?.cause?.code;
        const message = causeDetail
          ? `${errObj.message} (${causeDetail})`
          : errObj?.message || 'Upstream connection error.';
        console.warn('[openkey] Chat proxy error:', body.provider, body.model, message);
        writeSseEvent(res, { type: 'error', error: message });
      } else {
        console.warn('[openkey] Client disconnected before stream finished:', body.provider, body.model);
      }
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !hmrDisabled,
        ws: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript; charset=utf-8');
        res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`OpenKey Studio listening on http://localhost:${port}`);
  });
}

startServer();
