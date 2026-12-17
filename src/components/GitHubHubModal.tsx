import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Code2,
  FileArchive,
  FileCode2,
  FolderOpen,
  FolderUp,
  GitBranch,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Smartphone,
  Sparkles,
  Upload,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  arrayBufferToBase64,
  canListNativePhoneApps,
  createGitHubRepo,
  listNativeApkFiles,
  listNativePhoneApps,
  listRepoDirectory,
  listUserRepos,
  readGitHubFileText,
  readNativeApkFileBase64,
  unpackArchiveToUploadQueue,
  upsertGitHubFile,
  utf8ToBase64,
  verifyGitHubToken,
  type GitHubContentEntry,
  type GitHubRepo,
  type GitHubUser,
  type InstalledDeviceApp,
  type QueuedUploadFile,
} from '../lib/githubClient';

interface GitHubHubModalProps {
  isOpen: boolean;
  initialTab?: 'connect' | 'upload' | 'editor';
  githubToken: string;
  onSaveGitHubToken: (token: string) => void;
  onAskAIRewriteFile: (opts: {
    repoFullName: string;
    branch: string;
    filePath: string;
    currentContent: string;
    instruction: string;
  }) => Promise<string>;
  onClose: () => void;
}

interface TransferItemState {
  path: string;
  status: 'pending' | 'uploading' | 'done' | 'error';
  error?: string;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const GitHubHubModal: React.FC<GitHubHubModalProps> = ({
  isOpen,
  initialTab = 'upload',
  githubToken,
  onSaveGitHubToken,
  onAskAIRewriteFile,
  onClose,
}) => {
  const [tab, setTab] = useState<'connect' | 'upload' | 'editor'>(initialTab);
  const [tokenInput, setTokenInput] = useState(githubToken);
  const [ghUser, setGhUser] = useState<GitHubUser | null>(null);
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [selectedRepoFull, setSelectedRepoFull] = useState<string>('');
  const [branch, setBranch] = useState<string>('main');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // New repo creation
  const [newRepoName, setNewRepoName] = useState('');
  const [newRepoPrivate, setNewRepoPrivate] = useState(true);
  const [creatingRepo, setCreatingRepo] = useState(false);

  // Device apps & upload queue
  const isNativeAndroid = useMemo(() => canListNativePhoneApps(), []);
  const [phoneApps, setPhoneApps] = useState<InstalledDeviceApp[]>([]);
  const [loadingApps, setLoadingApps] = useState(false);
  const [appsError, setAppsError] = useState<string | null>(null);
  const [selectedApp, setSelectedApp] = useState<InstalledDeviceApp | null>(null);
  const [appSearch, setAppSearch] = useState('');

  const [uploadPrefix, setUploadPrefix] = useState('');
  const [uploadQueue, setUploadQueue] = useState<QueuedUploadFile[]>([]);
  const [transferStates, setTransferStates] = useState<TransferItemState[]>([]);
  const [isTransferring, setIsTransferring] = useState(false);
  const cancelTransferRef = useRef(false);

  // File browser & editor
  const [currentDir, setCurrentDir] = useState('');
  const [dirEntries, setDirEntries] = useState<GitHubContentEntry[]>([]);
  const [loadingDir, setLoadingDir] = useState(false);
  const [editingFile, setEditingFile] = useState<{
    path: string;
    sha: string;
    content: string;
  } | null>(null);
  const [commitMsg, setCommitMsg] = useState('Update file via OpenKey Studio');
  const [savingFile, setSavingFile] = useState(false);
  const [aiInstruction, setAiInstruction] = useState('');
  const [aiEditing, setAiEditing] = useState(false);
  const [editorStatus, setEditorStatus] = useState<string | null>(null);

  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const filesInputRef = useRef<HTMLInputElement | null>(null);
  const archiveInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    setTokenInput(githubToken);
  }, [githubToken]);

  const selectedRepo = useMemo(
    () => repos.find((r) => r.full_name === selectedRepoFull) || repos[0] || null,
    [repos, selectedRepoFull]
  );

  useEffect(() => {
    if (selectedRepo) {
      setBranch(selectedRepo.default_branch || 'main');
    }
  }, [selectedRepo]);

  const connectWithToken = async (tok: string) => {
    const clean = tok.trim();
    if (!clean) {
      setAuthError('Paste a GitHub Personal Access Token (with repo scope).');
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      const user = await verifyGitHubToken(clean);
      const repoList = await listUserRepos(clean);
      setGhUser(user);
      setRepos(repoList);
      if (repoList.length > 0 && !selectedRepoFull) {
        setSelectedRepoFull(repoList[0].full_name);
        setBranch(repoList[0].default_branch || 'main');
      }
      onSaveGitHubToken(clean);
    } catch (err) {
      setGhUser(null);
      setAuthError(err instanceof Error ? err.message : 'Could not verify GitHub token.');
    } finally {
      setAuthBusy(false);
    }
  };

  useEffect(() => {
    if (isOpen && githubToken.trim() && !ghUser && !authBusy) {
      void connectWithToken(githubToken);
    }
  }, [isOpen, githubToken]);

  const loadDeviceApps = async () => {
    if (!isNativeAndroid) return;
    setLoadingApps(true);
    setAppsError(null);
    try {
      const apps = await listNativePhoneApps();
      setPhoneApps(apps);
    } catch (err) {
      setAppsError(err instanceof Error ? err.message : 'Could not load installed phone apps.');
    } finally {
      setLoadingApps(false);
    }
  };

  useEffect(() => {
    if (isOpen && tab === 'upload' && isNativeAndroid && phoneApps.length === 0) {
      void loadDeviceApps();
    }
  }, [isOpen, tab, isNativeAndroid]);

  const handleCreateRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!githubToken.trim() || !newRepoName.trim()) return;
    setCreatingRepo(true);
    setAuthError(null);
    try {
      const created = await createGitHubRepo(githubToken, newRepoName, newRepoPrivate);
      setRepos((prev) => [created, ...prev]);
      setSelectedRepoFull(created.full_name);
      setBranch(created.default_branch || 'main');
      setNewRepoName('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to create repository.');
    } finally {
      setCreatingRepo(false);
    }
  };

  const handleSelectNativeApp = async (app: InstalledDeviceApp) => {
    setSelectedApp(app);
    setAppsError(null);
    const safeSlug = app.packageName.replace(/[^a-zA-Z0-9._-]/g, '_');
    setUploadPrefix(`apps/${safeSlug}`);
    setLoadingApps(true);
    try {
      const entries = await listNativeApkFiles(app.packageName);
      const valid = entries.filter((e) => e.size <= 15 * 1024 * 1024);
      const queued: QueuedUploadFile[] = valid.map((e) => ({
        path: `apps/${safeSlug}/${e.path}`,
        size: e.size,
        getBase64: () => readNativeApkFileBase64(app.packageName, e.path),
      }));
      setUploadQueue(queued);
      setTransferStates(queued.map((q) => ({ path: q.path, status: 'pending' })));
    } catch (err) {
      setAppsError(err instanceof Error ? err.message : 'Could not read app package entries.');
    } finally {
      setLoadingApps(false);
    }
  };

  const handlePickedFolderOrFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const prefix = uploadPrefix.replace(/^\/+|\/+$/g, '');
    const queued: QueuedUploadFile[] = Array.from(files).map((file) => {
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const cleanRel = rel.replace(/^\/+/, '');
      const fullPath = prefix ? `${prefix}/${cleanRel}` : cleanRel;
      return {
        path: fullPath,
        size: file.size,
        getBase64: async () => arrayBufferToBase64(await file.arrayBuffer()),
      };
    });
    setSelectedApp(null);
    setUploadQueue(queued);
    setTransferStates(queued.map((q) => ({ path: q.path, status: 'pending' })));
  };

  const handlePickedArchive = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const archive = files[0];
    setLoadingApps(true);
    setAppsError(null);
    try {
      const baseSlug = archive.name.replace(/\.(apk|zip)$/i, '').replace(/[^a-zA-Z0-9._-]/g, '_');
      const prefix = uploadPrefix.trim() || `apps/${baseSlug}`;
      setUploadPrefix(prefix);
      const queued = await unpackArchiveToUploadQueue(archive, prefix);
      setSelectedApp(null);
      setUploadQueue(queued);
      setTransferStates(queued.map((q) => ({ path: q.path, status: 'pending' })));
    } catch (err) {
      setAppsError(err instanceof Error ? err.message : 'Could not unpack archive.');
    } finally {
      setLoadingApps(false);
    }
  };

  const handleStartSequentialUpload = async () => {
    if (!ghUser || !selectedRepo || uploadQueue.length === 0) {
      setTab('connect');
      return;
    }
    cancelTransferRef.current = false;
    setIsTransferring(true);

    const queueItems = uploadQueue.map((item, index) => ({ item, index }));
    const batchSize = 6;

    for (let i = 0; i < queueItems.length; i += batchSize) {
      if (cancelTransferRef.current) break;
      const batch = queueItems.slice(i, i + batchSize);

      await Promise.all(
        batch.map(async ({ item, index }) => {
          if (cancelTransferRef.current) return;
          setTransferStates((prev) =>
            prev.map((s, idx) => (idx === index ? { ...s, status: 'uploading' } : s))
          );

          try {
            const b64 = await item.getBase64();
            await upsertGitHubFile(githubToken, {
              owner: selectedRepo.owner.login,
              repo: selectedRepo.name,
              path: item.path,
              branch,
              contentBase64: b64,
              message: `Upload ${item.path} from OpenKey Studio`,
            });
            setTransferStates((prev) =>
              prev.map((s, idx) => (idx === index ? { ...s, status: 'done' } : s))
            );
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Upload failed';
            setTransferStates((prev) =>
              prev.map((s, idx) => (idx === index ? { ...s, status: 'error', error: msg } : s))
            );
          }
        })
      );
    }

    setIsTransferring(false);
  };

  const loadRepoDir = async (dirPath = currentDir) => {
    if (!githubToken.trim() || !selectedRepo) return;
    setLoadingDir(true);
    setEditorStatus(null);
    try {
      const entries = await listRepoDirectory(
        githubToken,
        selectedRepo.owner.login,
        selectedRepo.name,
        dirPath,
        branch
      );
      setCurrentDir(dirPath);
      setDirEntries(entries);
    } catch (err) {
      setEditorStatus(err instanceof Error ? err.message : 'Could not load repository folder.');
    } finally {
      setLoadingDir(false);
    }
  };

  useEffect(() => {
    if (isOpen && tab === 'editor' && selectedRepo && githubToken.trim()) {
      void loadRepoDir('');
    }
  }, [isOpen, tab, selectedRepo?.full_name]);

  const handleOpenRepoEntry = async (entry: GitHubContentEntry) => {
    if (!selectedRepo) return;
    if (entry.type === 'dir') {
      await loadRepoDir(entry.path);
      return;
    }
    setLoadingDir(true);
    setEditorStatus(null);
    try {
      const file = await readGitHubFileText(
        githubToken,
        selectedRepo.owner.login,
        selectedRepo.name,
        entry.path,
        branch
      );
      setEditingFile(file);
      setCommitMsg(`Update ${entry.path}`);
    } catch (err) {
      setEditorStatus(err instanceof Error ? err.message : 'Could not read file.');
    } finally {
      setLoadingDir(false);
    }
  };

  const handleCommitFileEdit = async () => {
    if (!selectedRepo || !editingFile) return;
    setSavingFile(true);
    setEditorStatus(null);
    try {
      const res = await upsertGitHubFile(githubToken, {
        owner: selectedRepo.owner.login,
        repo: selectedRepo.name,
        path: editingFile.path,
        branch,
        contentBase64: utf8ToBase64(editingFile.content),
        message: commitMsg.trim() || `Update ${editingFile.path}`,
        sha: editingFile.sha,
      });
      setEditingFile((prev) => (prev ? { ...prev, sha: res.sha || prev.sha } : null));
      setEditorStatus(`Committed ${editingFile.path} to ${selectedRepo.full_name} (${branch}).`);
    } catch (err) {
      setEditorStatus(err instanceof Error ? err.message : 'Failed to commit file.');
    } finally {
      setSavingFile(false);
    }
  };

  const handleAskAIRewrite = async () => {
    if (!selectedRepo || !editingFile || !aiInstruction.trim()) return;
    setAiEditing(true);
    setEditorStatus(null);
    try {
      const rewritten = await onAskAIRewriteFile({
        repoFullName: selectedRepo.full_name,
        branch,
        filePath: editingFile.path,
        currentContent: editingFile.content,
        instruction: aiInstruction.trim(),
      });
      setEditingFile((prev) => (prev ? { ...prev, content: rewritten } : null));
      setEditorStatus('AI updated the editor buffer below. Review and click Commit Changes.');
    } catch (err) {
      setEditorStatus(err instanceof Error ? err.message : 'AI edit failed.');
    } finally {
      setAiEditing(false);
    }
  };

  const filteredPhoneApps = useMemo(() => {
    const q = appSearch.trim().toLowerCase();
    if (!q) return phoneApps;
    return phoneApps.filter(
      (a) =>
        a.appName.toLowerCase().includes(q) || a.packageName.toLowerCase().includes(q)
    );
  }, [phoneApps, appSearch]);

  const doneCount = transferStates.filter((s) => s.status === 'done').length;
  const errCount = transferStates.filter((s) => s.status === 'error').length;

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isTransferring) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[90dvh] flex flex-col rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#12151B] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-zinc-900 dark:bg-zinc-800 flex items-center justify-center text-white shrink-0">
              <GitBranch className="w-4 h-4 text-orange-400" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50 truncate">
                GitHub Device Uploader & File Editor
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {ghUser
                  ? `Connected as @${ghUser.login}${selectedRepo ? ` → ${selectedRepo.full_name}` : ''}`
                  : 'Connect your GitHub token to upload apps/files one by one and edit repo files'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isTransferring}
            aria-label="Close GitHub Studio"
            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs + Repo Selector */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0E1116] shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab('upload')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'upload'
                  ? 'bg-orange-600 text-white'
                  : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Device Apps & Upload</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('editor')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'editor'
                  ? 'bg-orange-600 text-white'
                  : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Edit GitHub Files</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('connect')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'connect'
                  ? 'bg-orange-600 text-white'
                  : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{ghUser ? 'Repo & Token' : 'Connect GitHub'}</span>
            </button>
          </div>

          {repos.length > 0 && (
            <select
              aria-label="Target GitHub repository"
              value={selectedRepo?.full_name || ''}
              onChange={(e) => setSelectedRepoFull(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#12151B] text-xs font-mono text-zinc-800 dark:text-zinc-200 max-w-[240px]"
            >
              {repos.map((r) => (
                <option key={r.id} value={r.full_name}>
                  {r.full_name} ({r.default_branch})
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* TAB 1: CONNECT & REPOSITORY */}
          {tab === 'connect' && (
            <div className="space-y-5 max-w-2xl">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                  GitHub Personal Access Token (`repo` scope)
                </label>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="ghp_... or github_pat_..."
                    className="flex-1 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0B0D10] text-xs font-mono text-zinc-900 dark:text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={() => connectWithToken(tokenInput)}
                    disabled={authBusy}
                    className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {authBusy ? 'Connecting...' : 'Connect'}
                  </button>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Create a token at GitHub → Settings → Developer settings → Personal access tokens with <strong>repo</strong> permission. Stored only on your device.
                </p>
                {authError && (
                  <p className="text-xs text-red-600 dark:text-red-400 font-mono">{authError}</p>
                )}
              </div>

              {ghUser && (
                <div className="space-y-4 pt-3 border-t border-zinc-200 dark:border-zinc-800">
                  <div className="flex items-center gap-3">
                    <img
                      src={ghUser.avatar_url}
                      alt={ghUser.login}
                      className="w-9 h-9 rounded-full border border-zinc-700"
                    />
                    <div>
                      <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {ghUser.name || ghUser.login}
                      </div>
                      <div className="text-xs font-mono text-zinc-500">@{ghUser.login}</div>
                    </div>
                  </div>

                  <form onSubmit={handleCreateRepo} className="space-y-2.5 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0E1116]">
                    <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                      Create New Repository
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={newRepoName}
                        onChange={(e) => setNewRepoName(e.target.value)}
                        placeholder="my-uploaded-app"
                        className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#12151B] text-xs font-mono text-zinc-900 dark:text-zinc-100"
                      />
                      <label className="inline-flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newRepoPrivate}
                          onChange={(e) => setNewRepoPrivate(e.target.checked)}
                          className="accent-orange-600"
                        />
                        <span>Private</span>
                      </label>
                      <button
                        type="submit"
                        disabled={creatingRepo || !newRepoName.trim()}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{creatingRepo ? 'Creating...' : 'Create Repo'}</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: DEVICE APPS & SEQUENTIAL UPLOAD */}
          {tab === 'upload' && (
            <div className="space-y-5">
              {!ghUser && (
                <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200">
                  <span>Connect your GitHub token first so files can upload straight to your repo.</span>
                  <button
                    type="button"
                    onClick={() => setTab('connect')}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Connect GitHub
                  </button>
                </div>
              )}

              {/* Native Android Installed Apps Grid (inside APK) */}
              {isNativeAndroid ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        Apps Installed on Your Phone
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Tap any app to unpack its files and transfer them one by one to GitHub.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={loadDeviceApps}
                      disabled={loadingApps}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingApps ? 'animate-spin' : ''}`} />
                      <span>Refresh Apps</span>
                    </button>
                  </div>

                  <input
                    type="text"
                    value={appSearch}
                    onChange={(e) => setAppSearch(e.target.value)}
                    placeholder="Filter phone apps by name or package..."
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D10] text-xs text-zinc-900 dark:text-zinc-100"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-60 overflow-y-auto pr-1">
                    {filteredPhoneApps.map((app) => {
                      const active = selectedApp?.packageName === app.packageName;
                      return (
                        <button
                          key={app.packageName}
                          type="button"
                          onClick={() => handleSelectNativeApp(app)}
                          className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-orange-500 bg-orange-500/10'
                              : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0E1116] hover:border-zinc-400 dark:hover:border-zinc-600'
                          }`}
                        >
                          {app.iconBase64 ? (
                            <img
                              src={app.iconBase64}
                              alt={app.appName}
                              className="w-10 h-10 rounded-lg shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-zinc-800 flex items-center justify-center shrink-0">
                              <Smartphone className="w-5 h-5 text-zinc-400" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              {app.appName}
                            </div>
                            <div className="text-[11px] font-mono text-zinc-500 truncate">
                              {app.packageName}
                            </div>
                            <div className="text-[10px] text-zinc-400 mt-0.5 tabular-nums">
                              v{app.versionName || '1.0'} · {formatBytes(app.sizeBytes)}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0E1116] text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                  <strong>Browser Note:</strong> Web browsers block listing installed phone apps for security. Inside the <strong>OpenKey Studio Android APK</strong>, all installed apps appear here automatically—or right now in your browser, pick any <strong>Project Folder</strong>, <strong>.apk / .zip app package</strong>, or <strong>Files</strong> from your device below.
                </div>
              )}

              {/* Folder / Package / Files Pickers */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  ref={folderInputRef}
                  type="file"
                  className="hidden"
                  webkitdirectory=""
                  multiple
                  onChange={(e) => {
                    handlePickedFolderOrFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={archiveInputRef}
                  type="file"
                  accept=".apk,.zip"
                  className="hidden"
                  onChange={(e) => {
                    void handlePickedArchive(e.target.files);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={filesInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    handlePickedFolderOrFiles(e.target.files);
                    e.target.value = '';
                  }}
                />

                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  disabled={isTransferring}
                  className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#161A22] hover:border-orange-500 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer"
                >
                  <FolderUp className="w-4 h-4 text-orange-500" />
                  <span>Pick App Folder</span>
                </button>

                <button
                  type="button"
                  onClick={() => archiveInputRef.current?.click()}
                  disabled={isTransferring}
                  className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#161A22] hover:border-orange-500 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer"
                >
                  <FileArchive className="w-4 h-4 text-orange-500" />
                  <span>Pick .APK or .ZIP</span>
                </button>

                <button
                  type="button"
                  onClick={() => filesInputRef.current?.click()}
                  disabled={isTransferring}
                  className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#161A22] hover:border-orange-500 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer"
                >
                  <Upload className="w-4 h-4 text-orange-500" />
                  <span>Pick Multiple Files</span>
                </button>
              </div>

              {appsError && (
                <p className="text-xs text-red-600 dark:text-red-400 font-mono">{appsError}</p>
              )}

              {/* Upload Queue & Sequential Progress */}
              {uploadQueue.length > 0 && (
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0E1116] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                      Queue: {doneCount}/{uploadQueue.length} uploaded
                      {errCount > 0 ? ` · ${errCount} failed` : ''}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={uploadPrefix}
                        onChange={(e) => setUploadPrefix(e.target.value)}
                        disabled={isTransferring}
                        placeholder="Optional repo folder (e.g. my-app)"
                        className="px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#12151B] text-xs font-mono text-zinc-800 dark:text-zinc-200 w-44"
                      />
                      {isTransferring ? (
                        <button
                          type="button"
                          onClick={() => {
                            cancelTransferRef.current = true;
                          }}
                          className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          Stop Transfer
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleStartSequentialUpload}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>⚡ Transfer High-Speed to GitHub</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Progress Bar */}
                  <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full bg-orange-500 transition-all duration-200"
                      style={{
                        width: `${Math.round((doneCount / Math.max(1, uploadQueue.length)) * 100)}%`,
                      }}
                    />
                  </div>

                  <div className="max-h-56 overflow-y-auto divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                    {transferStates.map((item) => (
                      <div
                        key={item.path}
                        className="flex items-center justify-between gap-2 py-1.5 text-xs"
                      >
                        <span className="font-mono text-zinc-700 dark:text-zinc-300 truncate">
                          {item.path}
                        </span>
                        <span className="shrink-0">
                          {item.status === 'uploading' && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-500" />
                          )}
                          {item.status === 'done' && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                          )}
                          {item.status === 'error' && (
                            <span
                              title={item.error}
                              className="inline-flex items-center gap-1 text-red-500"
                            >
                              <AlertCircle className="w-3.5 h-3.5" />
                            </span>
                          )}
                          {item.status === 'pending' && (
                            <span className="text-[11px] text-zinc-400">Queued</span>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: BROWSE & EDIT GITHUB FILES */}
          {tab === 'editor' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 min-h-[380px]">
              {/* Directory Tree */}
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0E1116] flex flex-col overflow-hidden">
                <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-zinc-200 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => {
                      if (!currentDir) return;
                      const parts = currentDir.split('/').filter(Boolean);
                      parts.pop();
                      void loadRepoDir(parts.join('/'));
                    }}
                    disabled={!currentDir || loadingDir}
                    className="text-xs font-mono text-zinc-700 dark:text-zinc-300 truncate hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {currentDir ? `← /${currentDir}` : '/ (root)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => loadRepoDir(currentDir)}
                    disabled={loadingDir}
                    className="p-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingDir ? 'animate-spin' : ''}`} />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto divide-y divide-zinc-200/60 dark:divide-zinc-800/60 max-h-[380px]">
                  {dirEntries.map((entry) => (
                    <button
                      key={entry.path}
                      type="button"
                      onClick={() => handleOpenRepoEntry(entry)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-zinc-200/60 dark:hover:bg-zinc-800/60 cursor-pointer ${
                        editingFile?.path === entry.path
                          ? 'bg-orange-500/10 text-orange-500 font-semibold'
                          : 'text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        {entry.type === 'dir' ? (
                          <FolderOpen className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                        ) : (
                          <FileCode2 className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        )}
                        <span className="truncate font-mono">{entry.name}</span>
                      </span>
                      {entry.type === 'dir' && <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  ))}
                  {dirEntries.length === 0 && (
                    <div className="p-4 text-xs text-zinc-500 text-center">
                      {ghUser ? 'Empty folder or load repo.' : 'Connect GitHub first.'}
                    </div>
                  )}
                </div>
              </div>

              {/* Editor + AI Assist */}
              <div className="md:col-span-2 flex flex-col gap-3">
                {editingFile ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-mono font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {editingFile.path}
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={commitMsg}
                          onChange={(e) => setCommitMsg(e.target.value)}
                          placeholder="Commit message"
                          className="px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0B0D10] text-xs text-zinc-900 dark:text-zinc-100 w-44"
                        />
                        <button
                          type="button"
                          onClick={handleCommitFileEdit}
                          disabled={savingFile}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{savingFile ? 'Committing...' : 'Commit Changes'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Ask AI to edit this GitHub file */}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={aiInstruction}
                        onChange={(e) => setAiInstruction(e.target.value)}
                        placeholder="Ask AI to edit this file (e.g., fix bugs or add dark mode)..."
                        className="flex-1 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D10] text-xs text-zinc-900 dark:text-zinc-100"
                      />
                      <button
                        type="button"
                        onClick={handleAskAIRewrite}
                        disabled={aiEditing || !aiInstruction.trim()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-orange-500" />
                        <span>{aiEditing ? 'Editing...' : 'Edit with AI'}</span>
                      </button>
                    </div>

                    <textarea
                      value={editingFile.content}
                      onChange={(e) =>
                        setEditingFile((prev) =>
                          prev ? { ...prev, content: e.target.value } : null
                        )
                      }
                      spellCheck={false}
                      className="flex-1 min-h-[280px] w-full p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0D10] text-xs font-mono text-zinc-900 dark:text-zinc-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                    />
                  </>
                ) : (
                  <div className="flex-1 flex items-center justify-center rounded-xl border border-dashed border-zinc-300 dark:border-zinc-800 p-8 text-xs text-zinc-500 text-center">
                    Select any file from your GitHub repository on the left to view, edit with AI, and commit directly.
                  </div>
                )}

                {editorStatus && (
                  <div className="text-xs font-mono text-orange-600 dark:text-orange-400">
                    {editorStatus}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
