import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import { DEFAULT_SAMPLING_PARAMS, SYSTEM_PRESETS } from '../providers';
import type { SamplingParams } from '../types';

interface ParametersDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  systemPrompt: string;
  onSystemPromptChange: (val: string) => void;
  params: SamplingParams;
  onParamsChange: (next: SamplingParams) => void;
}

export const ParametersDrawer: React.FC<ParametersDrawerProps> = ({
  isOpen,
  onClose,
  systemPrompt,
  onSystemPromptChange,
  params,
  onParamsChange,
}) => {
  if (!isOpen) return null;

  const updateParam = <K extends keyof SamplingParams>(key: K, value: SamplingParams[K]) => {
    onParamsChange({ ...params, [key]: value });
  };

  return (
    <aside className="w-full sm:w-80 shrink-0 border-l border-zinc-200 dark:border-zinc-800/80 bg-zinc-50 dark:bg-[#101318] flex flex-col h-full overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-800/80">
        <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Prompt & Parameters
        </h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onParamsChange({ ...DEFAULT_SAMPLING_PARAMS })}
            title="Reset parameters"
            className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close parameters drawer"
            className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {/* System Prompt */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="system-prompt-textarea"
              className="text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              System Prompt
            </label>
            <span className="text-[11px] font-mono tabular-nums text-zinc-500">
              {systemPrompt.length} chars
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SYSTEM_PRESETS.map((preset) => {
              const active = systemPrompt === preset.prompt;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSystemPromptChange(preset.prompt)}
                  title={preset.description}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-orange-600 text-white border-orange-600'
                      : 'bg-white dark:bg-[#171B22] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-600'
                  }`}
                >
                  {preset.name}
                </button>
              );
            })}
          </div>

          <textarea
            id="system-prompt-textarea"
            rows={5}
            value={systemPrompt}
            onChange={(e) => onSystemPromptChange(e.target.value)}
            placeholder="Leave empty for zero system steering, or enter custom instructions..."
            className="w-full px-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0B0D10] text-xs leading-relaxed text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 resize-y"
          />
        </div>

        {/* Sampling Parameters */}
        <div className="space-y-4 pt-4 border-t border-zinc-200 dark:border-zinc-800/80">
          <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Sampling Controls
          </div>

          {/* Temperature */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="param-temp" className="text-zinc-600 dark:text-zinc-400">
                Temperature
              </label>
              <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {params.temperature.toFixed(2)}
              </span>
            </div>
            <input
              id="param-temp"
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={params.temperature}
              onChange={(e) => updateParam('temperature', parseFloat(e.target.value))}
              className="w-full accent-orange-600 cursor-pointer"
            />
          </div>

          {/* Top P */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="param-top-p" className="text-zinc-600 dark:text-zinc-400">
                Top P
              </label>
              <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {params.topP.toFixed(2)}
              </span>
            </div>
            <input
              id="param-top-p"
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={params.topP}
              onChange={(e) => updateParam('topP', parseFloat(e.target.value))}
              className="w-full accent-orange-600 cursor-pointer"
            />
          </div>

          {/* Max Tokens */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="param-max-tokens" className="text-zinc-600 dark:text-zinc-400">
                Max Output Tokens
              </label>
              <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {params.maxTokens}
              </span>
            </div>
            <input
              id="param-max-tokens"
              type="number"
              min={64}
              max={131072}
              step={128}
              value={params.maxTokens}
              onChange={(e) =>
                updateParam('maxTokens', Math.max(64, parseInt(e.target.value || '4096', 10)))
              }
              className="w-full px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0B0D10] text-xs font-mono tabular-nums text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
            />
          </div>

          {/* Frequency Penalty */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="param-freq" className="text-zinc-600 dark:text-zinc-400">
                Frequency Penalty
              </label>
              <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {params.frequencyPenalty.toFixed(2)}
              </span>
            </div>
            <input
              id="param-freq"
              type="range"
              min={-2}
              max={2}
              step={0.1}
              value={params.frequencyPenalty}
              onChange={(e) => updateParam('frequencyPenalty', parseFloat(e.target.value))}
              className="w-full accent-orange-600 cursor-pointer"
            />
          </div>

          {/* Presence Penalty */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="param-pres" className="text-zinc-600 dark:text-zinc-400">
                Presence Penalty
              </label>
              <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {params.presencePenalty.toFixed(2)}
              </span>
            </div>
            <input
              id="param-pres"
              type="range"
              min={-2}
              max={2}
              step={0.1}
              value={params.presencePenalty}
              onChange={(e) => updateParam('presencePenalty', parseFloat(e.target.value))}
              className="w-full accent-orange-600 cursor-pointer"
            />
          </div>

          {/* Stream toggle */}
          <label className="flex items-center justify-between pt-2 cursor-pointer">
            <span className="text-xs text-zinc-700 dark:text-zinc-300">
              Stream responses (SSE)
            </span>
            <input
              type="checkbox"
              checked={params.stream}
              onChange={(e) => updateParam('stream', e.target.checked)}
              className="h-4 w-4 accent-orange-600 rounded"
            />
          </label>
        </div>

        {/* Unfiltered / Provider Behavior Note */}
        <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800/80 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed space-y-1.5">
          <p className="font-medium text-zinc-700 dark:text-zinc-300">Direct Passthrough</p>
          <p>
            This workbench applies zero client-side filtering or prompt rewriting. Upstream behavior depends on the model you choose: OpenRouter open-weight models (such as Dolphin or Hermes) and local Ollama models enforce minimal or no model-level refusals, whereas commercial APIs still apply their own model policies.
          </p>
        </div>

        {/* Local Execution & Cloud Sync Info */}
        <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800/80 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed space-y-1.5">
          <p className="font-medium text-zinc-700 dark:text-zinc-300">Fast Local Storage & Cloud Sync</p>
          <p>
            The Android APK runs directly from bundled high-speed assets so it opens instantly without network delay or 404 errors. Use Google Sign-In to seamlessly sync your API keys and conversations to the cloud across phone and web.
          </p>
        </div>
      </div>
    </aside>
  );
};
