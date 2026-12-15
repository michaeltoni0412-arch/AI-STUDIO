import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CopyPlus,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  PROVIDER_PRESETS,
  detectProviderFromKey,
  getProviderPreset,
} from '../providers';
import { fetchModelsWithFallback } from '../lib/directClient';
import type { KeyProfile, ModelOption, ProviderId } from '../types';

export const LOGO_IMAGE_URL = '/src/assets/images/openkey_studio_logo_1797001246293.jpg';

export function maskKeyTail(rawKey: string): string {
  const k = rawKey.trim();
  if (!k) return 'no key';
  if (k.length <= 8) return '••••';
  return `••••${k.slice(-4)}`;
}

interface KeySetupPanelProps {
  profiles: KeyProfile[];
  activeProfileId: string | null;
  autoFailover: boolean;
  onAutoFailoverChange: (enabled: boolean) => void;
  onSaveProfile: (profile: KeyProfile) => void;
  onSelectProfile: (id: string) => void;
  onDeleteProfile: (id: string) => void;
  onClose?: () => void;
  isModal?: boolean;
}

export const KeySetupPanel: React.FC<KeySetupPanelProps> = ({
  profiles,
  activeProfileId,
  autoFailover,
  onAutoFailoverChange,
  onSaveProfile,
  onSelectProfile,
  onDeleteProfile,
  onClose,
  isModal = false,
}) => {
  const existingActive = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || null,
    [profiles, activeProfileId]
  );

  const [editingId, setEditingId] = useState<string | null>(existingActive?.id || null);
  const [provider, setProvider] = useState<ProviderId>(
    existingActive?.provider || 'openrouter'
  );
  const [label, setLabel] = useState<string>(existingActive?.label || '');
  const [apiKey, setApiKey] = useState<string>(existingActive?.apiKey || '');
  const [baseUrl, setBaseUrl] = useState<string>(
    existingActive?.baseUrl ||
      getProviderPreset(existingActive?.provider || 'openrouter').defaultBaseUrl
  );
  const [model, setModel] = useState<string>(
    existingActive?.model ||
      getProviderPreset(existingActive?.provider || 'openrouter').suggestedModels[0]?.id ||
      ''
  );
  const [rememberInBrowser, setRememberInBrowser] = useState<boolean>(
    existingActive?.rememberInBrowser ?? true
  );
  const [showKey, setShowKey] = useState(false);
  const [detectedHint, setDetectedHint] = useState<string | null>(null);

  const [fetchedModels, setFetchedModels] = useState<ModelOption[]>([]);
  const [modelSearch, setModelSearch] = useState('');
  const [isFetchingModels, setIsFetchingModels] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const preset = useMemo(() => getProviderPreset(provider), [provider]);

  const sameProviderCount = useMemo(
    () => profiles.filter((p) => p.provider === provider).length,
    [profiles, provider]
  );

  useEffect(() => {
    if (existingActive && editingId === existingActive.id) {
      setProvider(existingActive.provider);
      setLabel(existingActive.label);
      setApiKey(existingActive.apiKey);
      setBaseUrl(existingActive.baseUrl);
      setModel(existingActive.model);
      setRememberInBrowser(existingActive.rememberInBrowser);
    }
  }, [existingActive, editingId]);

  const handleProviderChange = (nextProvider: ProviderId) => {
    const nextPreset = getProviderPreset(nextProvider);
    setProvider(nextProvider);
    setBaseUrl(nextPreset.defaultBaseUrl);
    setModel(nextPreset.suggestedModels[0]?.id || '');
    setFetchedModels([]);
    setFetchError(null);
    setDetectedHint(null);
  };

  const handleApiKeyChange = (val: string) => {
    setApiKey(val);
    setFormError(null);
    const detected = detectProviderFromKey(val);
    if (detected && detected !== provider && !editingId) {
      const detectedPreset = getProviderPreset(detected);
      setProvider(detected);
      setBaseUrl(detectedPreset.defaultBaseUrl);
      setModel(detectedPreset.suggestedModels[0]?.id || '');
      setFetchedModels([]);
      setDetectedHint(`Detected ${detectedPreset.name} key format`);
    } else if (!val.trim()) {
      setDetectedHint(null);
    }
  };

  const startNewProfile = (keepCurrentProvider = false) => {
    setEditingId(null);
    const targetProvider = keepCurrentProvider ? provider : 'openrouter';
    const targetPreset = getProviderPreset(targetProvider);
    setProvider(targetProvider);
    setLabel('');
    setApiKey('');
    setBaseUrl(keepCurrentProvider ? baseUrl : targetPreset.defaultBaseUrl);
    setModel(keepCurrentProvider ? model : targetPreset.suggestedModels[0]?.id || '');
    setRememberInBrowser(true);
    setFetchedModels([]);
    setFetchError(null);
    setFormError(null);
    setDetectedHint(null);
  };

  const loadProfileIntoEditor = (p: KeyProfile) => {
    setEditingId(p.id);
    setProvider(p.provider);
    setLabel(p.label);
    setApiKey(p.apiKey);
    setBaseUrl(p.baseUrl);
    setModel(p.model);
    setRememberInBrowser(p.rememberInBrowser);
    setFetchedModels([]);
    setFetchError(null);
    setFormError(null);
    setDetectedHint(null);
    onSelectProfile(p.id);
  };

  const handleFetchModels = async () => {
    setFetchError(null);
    if (preset.requiresKey && !apiKey.trim()) {
      setFetchError(`Enter your ${preset.name} API key first to load live models.`);
      return;
    }
    setIsFetchingModels(true);
    try {
      const list = await fetchModelsWithFallback({
        provider,
        apiKey: apiKey.trim(),
        baseUrl: baseUrl.trim(),
      });
      if (list.length === 0) {
        setFetchError('Provider returned an empty model list. You can still type any model ID.');
      } else {
        setFetchedModels(list);
        if (!model.trim()) {
          setModel(list[0].id);
        }
      }
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Failed to fetch models.');
    } finally {
      setIsFetchingModels(false);
    }
  };

  const saveProfile = (asNew: boolean) => {
    setFormError(null);

    if (preset.requiresKey && !apiKey.trim()) {
      setFormError(`An API key is required for ${preset.name}.`);
      return;
    }
    if (!baseUrl.trim()) {
      setFormError('A Base URL is required.');
      return;
    }
    if (!model.trim()) {
      setFormError('Enter or select a model ID.');
      return;
    }

    const keyIndex =
      asNew || !editingId
        ? profiles.filter((p) => p.provider === provider).length + 1
        : null;
    const defaultAutoLabel = keyIndex && keyIndex > 1
      ? `${preset.name} #${keyIndex} · ${model.trim().split('/').pop()}`
      : `${preset.name} · ${model.trim().split('/').pop()}`;

    const nextProfile: KeyProfile = {
      id:
        !asNew && editingId
          ? editingId
          : `key_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      label: label.trim() || defaultAutoLabel,
      provider,
      apiKey: apiKey.trim(),
      baseUrl: baseUrl.trim().replace(/\/+$/, ''),
      model: model.trim(),
      rememberInBrowser,
      updatedAt: Date.now(),
    };

    onSaveProfile(nextProfile);
    if (onClose) onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveProfile(false);
  };

  const displayModels = useMemo(() => {
    const baseList = fetchedModels.length > 0 ? fetchedModels : preset.suggestedModels;
    const q = modelSearch.trim().toLowerCase();
    if (!q) return baseList.slice(0, 80);
    return baseList
      .filter(
        (m) =>
          m.id.toLowerCase().includes(q) ||
          m.name.toLowerCase().includes(q)
      )
      .slice(0, 80);
  }, [fetchedModels, preset.suggestedModels, modelSearch]);

  return (
    <div
      className={
        isModal
          ? 'w-full max-w-3xl mx-auto rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#12151B] shadow-2xl overflow-hidden'
          : 'w-full max-w-3xl mx-auto my-6 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#12151B] overflow-hidden'
      }
    >
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={LOGO_IMAGE_URL}
            alt="OpenKey Studio logo"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-lg object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
          />
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-50 truncate">
              {editingId ? 'Manage & Add API Keys' : 'Connect Any AI API Key'}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
              Add multiple keys for the same AI or connect different providers.
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close API Key settings"
            className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Saved Profiles Strip */}
      {profiles.length > 0 && (
        <div className="px-6 py-3.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0E1116] space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300 tabular-nums">
              Saved keys ({profiles.length})
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => startNewProfile(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-orange-500/40 bg-orange-500/10 text-orange-600 dark:text-orange-400 hover:bg-orange-500/20 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <CopyPlus className="w-3.5 h-3.5" />
                <span>Add Another {preset.name} Key</span>
              </button>
              <button
                type="button"
                onClick={() => startNewProfile(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Provider Key</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {profiles.map((p) => {
              const isSelected = editingId === p.id;
              return (
                <div key={p.id} className="inline-flex items-center">
                  <button
                    type="button"
                    onClick={() => loadProfileIntoEditor(p)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-orange-600 text-white border-orange-600'
                        : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                    }`}
                  >
                    <span>{p.label}</span>
                    {p.apiKey ? (
                      <span
                        className={`ml-1.5 font-mono text-[11px] ${
                          isSelected ? 'text-orange-100' : 'text-zinc-400 dark:text-zinc-500'
                        }`}
                      >
                        {maskKeyTail(p.apiKey)}
                      </span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteProfile(p.id);
                      if (editingId === p.id) startNewProfile(false);
                    }}
                    aria-label={`Delete ${p.label}`}
                    className="ml-1 p-1 text-zinc-400 hover:text-red-500 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
        {/* Provider Grid */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              1. Select Provider
            </label>
            {sameProviderCount > 0 && (
              <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                {sameProviderCount} {preset.name} {sameProviderCount === 1 ? 'key' : 'keys'} saved
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {PROVIDER_PRESETS.map((item) => {
              const active = provider === item.id;
              const countForProvider = profiles.filter((p) => p.provider === item.id).length;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleProviderChange(item.id)}
                  className={`text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'border-orange-500 bg-orange-500/10 text-zinc-900 dark:text-zinc-50'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#171B22] text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-700'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">{item.name}</div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5 tabular-nums">
                    {countForProvider > 0
                      ? `${countForProvider} saved`
                      : item.requiresKey
                      ? 'API Key'
                      : 'Key Optional'}
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-2">{preset.note}</p>
        </div>

        {/* API Key Input */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="api-key-input"
                className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                2. API Key {preset.requiresKey ? '' : '(Optional for local endpoints)'}
              </label>
              {detectedHint && (
                <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  {detectedHint}
                </span>
              )}
            </div>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="api-key-input"
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => handleApiKeyChange(e.target.value)}
                placeholder={preset.keyPlaceholder}
                autoComplete="off"
                spellCheck={false}
                className="w-full pl-9 pr-10 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0B0D10] text-sm font-mono text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Base URL */}
          <div>
            <label
              htmlFor="base-url-input"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
            >
              Endpoint Base URL
            </label>
            <input
              id="base-url-input"
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              disabled={!preset.supportsCustomBaseUrl}
              placeholder="https://api.example.com/v1"
              className="w-full px-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0B0D10] text-xs font-mono text-zinc-900 dark:text-zinc-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500"
            />
          </div>

          {/* Profile Nickname */}
          <div>
            <label
              htmlFor="profile-label-input"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
            >
              Key Label (Optional)
            </label>
            <input
              id="profile-label-input"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={`e.g. ${preset.name} Backup Key`}
              className="w-full px-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0B0D10] text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500"
            />
          </div>
        </div>

        {/* Model ID & Live Model Discovery */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="model-id-input"
              className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              3. Model ID (Type any model slug or pick below)
            </label>
            <button
              type="button"
              onClick={handleFetchModels}
              disabled={isFetchingModels}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetchingModels ? 'animate-spin' : ''}`} />
              <span>{isFetchingModels ? 'Loading...' : 'Fetch Live Models'}</span>
            </button>
          </div>

          <input
            id="model-id-input"
            type="text"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="e.g. cognitivecomputations/dolphin-mistral-24b-venice-edition"
            className="w-full px-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0B0D10] text-sm font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500"
          />

          {fetchError && (
            <p className="text-xs text-red-600 dark:text-red-400">{fetchError}</p>
          )}

          {/* Model Picker List */}
          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0E1116] overflow-hidden">
            <div className="flex items-center gap-2 px-3 py-2 border-b border-zinc-200 dark:border-zinc-800">
              <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <input
                type="text"
                value={modelSearch}
                onChange={(e) => setModelSearch(e.target.value)}
                placeholder={
                  fetchedModels.length > 0
                    ? `Filter ${fetchedModels.length} fetched models...`
                    : `Filter ${preset.name} models...`
                }
                className="w-full bg-transparent text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
              />
            </div>
            <div className="max-h-40 overflow-y-auto divide-y divide-zinc-200/60 dark:divide-zinc-800/60">
              {displayModels.map((opt) => {
                const selected = model === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setModel(opt.id)}
                    className={`w-full flex items-center justify-between px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                      selected
                        ? 'bg-orange-500/10 text-orange-600 dark:text-orange-400 font-medium'
                        : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/60'
                    }`}
                  >
                    <span className="truncate font-mono">{opt.id}</span>
                    <span className="inline-flex items-center gap-2 shrink-0 ml-2 text-zinc-400">
                      {opt.contextLength ? (
                        <span className="tabular-nums text-[11px]">
                          {Math.round(opt.contextLength / 1000)}k ctx
                        </span>
                      ) : null}
                      {selected && <Check className="w-3.5 h-3.5 text-orange-500" />}
                    </span>
                  </button>
                );
              })}
              {displayModels.length === 0 && (
                <div className="px-3 py-3 text-xs text-zinc-500 text-center">
                  No matching models. You can type any custom model ID above.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Storage & Multi-Key Auto-Failover */}
        <div className="space-y-2.5 pt-1">
          <label className="inline-flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoFailover}
              onChange={(e) => onAutoFailoverChange(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-zinc-300 dark:border-zinc-700 accent-orange-600"
            />
            <span className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Auto-rotate to another saved key of the same AI provider if the active key hits a rate limit, quota, or high-demand error.
            </span>
          </label>

          <label className="inline-flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberInBrowser}
              onChange={(e) => setRememberInBrowser(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-zinc-300 dark:border-zinc-700 accent-orange-600"
            />
            <span className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Remember this API key in browser storage (uncheck to keep in memory for this tab only). Keys are forwarded directly to your chosen provider and never stored on the server.
            </span>
          </label>
        </div>

        {formError && (
          <div className="px-3.5 py-2.5 rounded-lg border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
            {formError}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 flex-wrap pt-2 border-t border-zinc-200 dark:border-zinc-800">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
          )}
          {editingId && (
            <button
              type="button"
              onClick={() => saveProfile(true)}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-orange-500/50 text-orange-600 dark:text-orange-400 hover:bg-orange-500/10 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Save as New Key
            </button>
          )}
          <button
            type="submit"
            className="px-5 py-2.5 text-xs font-semibold rounded-lg bg-orange-600 hover:bg-orange-500 text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {editingId ? 'Save & Use Key' : 'Connect & Start Chatting'}
          </button>
        </div>
      </form>
    </div>
  );
};
