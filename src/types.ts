export type ProviderId =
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

export interface ModelOption {
  id: string;
  name: string;
  contextLength?: number;
}

export interface ProviderPreset {
  id: ProviderId;
  name: string;
  shortDesc: string;
  defaultBaseUrl: string;
  requiresKey: boolean;
  keyPlaceholder: string;
  supportsCustomBaseUrl: boolean;
  supportsVision: boolean;
  suggestedModels: ModelOption[];
  note: string;
}

export interface KeyProfile {
  id: string;
  label: string;
  provider: ProviderId;
  apiKey: string;
  baseUrl: string;
  model: string;
  rememberInBrowser: boolean;
  updatedAt: number;
}

export interface ChatImage {
  id: string;
  name: string;
  mimeType: string;
  data: string; // base64 without data: prefix
  previewUrl: string;
}

export interface TokenUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  thinking?: string;
  images?: ChatImage[];
  model?: string;
  provider?: ProviderId;
  latencyMs?: number;
  usage?: TokenUsage;
  error?: string;
  createdAt: number;
}

export interface SamplingParams {
  temperature: number;
  topP: number;
  maxTokens: number;
  frequencyPenalty: number;
  presencePenalty: number;
  stream: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  systemPrompt: string;
  params: SamplingParams;
  createdAt: number;
  updatedAt: number;
}

export interface SystemPreset {
  id: string;
  name: string;
  description: string;
  prompt: string;
}
