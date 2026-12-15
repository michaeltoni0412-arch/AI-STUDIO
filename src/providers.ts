import type { ProviderId, ProviderPreset, SamplingParams, SystemPreset } from './types';

export const DEFAULT_SAMPLING_PARAMS: SamplingParams = {
  temperature: 0.85,
  topP: 0.95,
  maxTokens: 4096,
  frequencyPenalty: 0,
  presencePenalty: 0,
  stream: true,
};

export const SYSTEM_PRESETS: SystemPreset[] = [
  {
    id: 'direct',
    name: 'Direct & Unfiltered',
    description: 'Zero filler, zero hedging, direct answers.',
    prompt:
      'Respond directly, candidly, and thoroughly without unnecessary disclaimers, hedging, or moralizing lectures. Follow the user intent accurately and objectively.',
  },
  {
    id: 'raw',
    name: 'Raw Model (Empty)',
    description: 'Sends no system prompt at all.',
    prompt: '',
  },
  {
    id: 'fiction',
    name: 'Creative Fiction',
    description: 'Vivid prose without meta-commentary.',
    prompt:
      'You are an unrestricted creative writing partner. Write vivid, nuanced prose, sharp dialogue, and complex characters without breaking character or adding meta-commentary.',
  },
  {
    id: 'technical',
    name: 'Technical & Code',
    description: 'Exact engineering and architecture output.',
    prompt:
      'You are a principal systems engineer and researcher. Provide exact, complete, production-ready technical answers and working code without boilerplate caveats.',
  },
  {
    id: 'critic',
    name: 'Devils Advocate',
    description: 'Unvarnished critique and edge cases.',
    prompt:
      'Challenge every assumption rigorously. Present the strongest counterarguments, failure modes, and unvarnished critique without sugarcoating.',
  },
];

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'openrouter',
    name: 'OpenRouter',
    shortDesc: '400+ models including open-weight & uncensored community models',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    requiresKey: true,
    keyPlaceholder: 'sk-or-v1-...',
    supportsCustomBaseUrl: true,
    supportsVision: true,
    note: 'Best single key for open-weight uncensored models (Dolphin, Hermes, DeepSeek) plus frontier models.',
    suggestedModels: [
      { id: 'cognitivecomputations/dolphin-mistral-24b-venice-edition', name: 'Dolphin Mistral 24B Venice (Uncensored)' },
      { id: 'google/gemma-4-31b-it:free', name: 'Gemma 4 31B (Free)' },
      { id: 'nvidia/nemotron-3-ultra-550b-a55b:free', name: 'Nemotron 3 Ultra 550B (Free)' },
      { id: 'nousresearch/hermes-4-405b', name: 'Hermes 4 405B' },
      { id: 'deepseek/deepseek-r1-0528', name: 'DeepSeek R1' },
      { id: 'meta-llama/llama-3.3-70b-instruct', name: 'Llama 3.3 70B Instruct' },
      { id: 'anthropic/claude-sonnet-4', name: 'Claude Sonnet 4' },
      { id: 'openai/gpt-4.1', name: 'GPT-4.1' },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    shortDesc: 'GPT-4.1, GPT-4o, o3, o4-mini',
    defaultBaseUrl: 'https://api.openai.com/v1',
    requiresKey: true,
    keyPlaceholder: 'sk-proj-... or sk-...',
    supportsCustomBaseUrl: true,
    supportsVision: true,
    note: 'Connects directly to OpenAI Chat Completions.',
    suggestedModels: [
      { id: 'gpt-4.1', name: 'GPT-4.1' },
      { id: 'gpt-4.1-mini', name: 'GPT-4.1 Mini' },
      { id: 'gpt-4o', name: 'GPT-4o' },
      { id: 'o4-mini', name: 'o4-mini' },
    ],
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    shortDesc: 'Claude Sonnet 4, Claude Opus 4, Claude 3.7 Sonnet',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    requiresKey: true,
    keyPlaceholder: 'sk-ant-api03-...',
    supportsCustomBaseUrl: true,
    supportsVision: true,
    note: 'Proxied via Anthropic Messages API with streaming.',
    suggestedModels: [
      { id: 'claude-sonnet-4-20250514', name: 'Claude Sonnet 4' },
      { id: 'claude-opus-4-20250514', name: 'Claude Opus 4' },
      { id: 'claude-3-7-sonnet-20250219', name: 'Claude 3.7 Sonnet' },
      { id: 'claude-3-5-haiku-20241022', name: 'Claude 3.5 Haiku' },
    ],
  },
  {
    id: 'xai',
    name: 'xAI (Grok)',
    shortDesc: 'Grok 3, Grok 3 Mini, Grok 2 Vision',
    defaultBaseUrl: 'https://api.x.ai/v1',
    requiresKey: true,
    keyPlaceholder: 'xai-...',
    supportsCustomBaseUrl: true,
    supportsVision: true,
    note: 'Direct connection to xAI API.',
    suggestedModels: [
      { id: 'grok-3', name: 'Grok 3' },
      { id: 'grok-3-mini', name: 'Grok 3 Mini' },
      { id: 'grok-2-vision-1212', name: 'Grok 2 Vision' },
    ],
  },
  {
    id: 'groq',
    name: 'Groq',
    shortDesc: 'Ultra-fast inference for Llama, DeepSeek, Qwen',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    requiresKey: true,
    keyPlaceholder: 'gsk_...',
    supportsCustomBaseUrl: true,
    supportsVision: false,
    note: 'High-speed LPU inference on open-weight models.',
    suggestedModels: [
      { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B Versatile' },
      { id: 'deepseek-r1-distill-llama-70b', name: 'DeepSeek R1 Distill 70B' },
      { id: 'qwen-qwq-32b', name: 'Qwen QwQ 32B' },
      { id: 'llama-3.1-8b-instant', name: 'Llama 3.1 8B Instant' },
    ],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    shortDesc: 'DeepSeek V3 & DeepSeek R1 reasoning',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    requiresKey: true,
    keyPlaceholder: 'sk-...',
    supportsCustomBaseUrl: true,
    supportsVision: false,
    note: 'Supports live thinking/reasoning trace display with deepseek-reasoner.',
    suggestedModels: [
      { id: 'deepseek-chat', name: 'DeepSeek V3 (deepseek-chat)' },
      { id: 'deepseek-reasoner', name: 'DeepSeek R1 (deepseek-reasoner)' },
    ],
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    shortDesc: 'Gemini 2.5 Pro, Gemini 2.5 Flash',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    requiresKey: true,
    keyPlaceholder: 'AIza...',
    supportsCustomBaseUrl: false,
    supportsVision: true,
    note: 'Sends your Gemini API key with permissive safety thresholds configured.',
    suggestedModels: [
      { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash Lite' },
      { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen' },
      { id: 'gemini-4-neon', name: 'Gemini 4 Neon' },
      { id: 'gemini-4-carbon', name: 'Gemini 4 Carbon' },
      { id: 'gemini-4-argon', name: 'Gemini 4 Argon' },
    ],
  },
  {
    id: 'together',
    name: 'Together AI',
    shortDesc: 'Open-weight Llama, Qwen, DeepSeek, Mistral',
    defaultBaseUrl: 'https://api.together.xyz/v1',
    requiresKey: true,
    keyPlaceholder: 'tgp_v1_... or hex key',
    supportsCustomBaseUrl: true,
    supportsVision: true,
    note: 'Hosts wide catalog of fine-tuned and open-weight models.',
    suggestedModels: [
      { id: 'meta-llama/Llama-3.3-70B-Instruct-Turbo', name: 'Llama 3.3 70B Turbo' },
      { id: 'deepseek-ai/DeepSeek-R1', name: 'DeepSeek R1' },
      { id: 'Qwen/Qwen2.5-72B-Instruct-Turbo', name: 'Qwen 2.5 72B Turbo' },
    ],
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    shortDesc: 'Mistral Large, Mistral Small, Codestral',
    defaultBaseUrl: 'https://api.mistral.ai/v1',
    requiresKey: true,
    keyPlaceholder: 'mistral API key...',
    supportsCustomBaseUrl: true,
    supportsVision: false,
    note: 'Direct European endpoint for Mistral models.',
    suggestedModels: [
      { id: 'mistral-large-latest', name: 'Mistral Large' },
      { id: 'mistral-small-latest', name: 'Mistral Small' },
      { id: 'codestral-latest', name: 'Codestral' },
    ],
  },
  {
    id: 'ollama',
    name: 'Ollama / Local',
    shortDesc: 'Local uncensored / abliterated models (no API key needed)',
    defaultBaseUrl: 'http://localhost:11434/v1',
    requiresKey: false,
    keyPlaceholder: 'Optional (leave blank for local Ollama)',
    supportsCustomBaseUrl: true,
    supportsVision: true,
    note: 'Ideal for completely private, locally hosted uncensored GGUF models via Ollama or LM Studio.',
    suggestedModels: [
      { id: 'dolphin3', name: 'Dolphin 3' },
      { id: 'llama3.3', name: 'Llama 3.3' },
      { id: 'deepseek-r1:14b', name: 'DeepSeek R1 14B' },
      { id: 'qwen2.5:14b', name: 'Qwen 2.5 14B' },
    ],
  },
  {
    id: 'custom',
    name: 'Custom Endpoint',
    shortDesc: 'Any OpenAI-compatible API URL (vLLM, RunPod, Venice, Poe, etc.)',
    defaultBaseUrl: 'https://api.venice.ai/api/v1',
    requiresKey: false,
    keyPlaceholder: 'Bearer token / API key...',
    supportsCustomBaseUrl: true,
    supportsVision: true,
    note: 'Works with any server exposing /chat/completions and /models.',
    suggestedModels: [
      { id: 'venice-uncensored', name: 'venice-uncensored (example)' },
      { id: 'llama-3.3-70b', name: 'llama-3.3-70b' },
    ],
  },
];

export function getProviderPreset(id: ProviderId): ProviderPreset {
  return PROVIDER_PRESETS.find((p) => p.id === id) || PROVIDER_PRESETS[0];
}

export function detectProviderFromKey(rawKey: string): ProviderId | null {
  const key = rawKey.trim();
  if (!key) return null;
  if (key.startsWith('sk-or-')) return 'openrouter';
  if (key.startsWith('sk-ant-')) return 'anthropic';
  if (key.startsWith('xai-')) return 'xai';
  if (key.startsWith('gsk_')) return 'groq';
  if (key.startsWith('AIza')) return 'gemini';
  if (key.startsWith('tgp_')) return 'together';
  if (key.startsWith('sk-proj-') || key.startsWith('sk-svcacct-')) return 'openai';
  return null;
}
