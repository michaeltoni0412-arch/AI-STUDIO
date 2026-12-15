import { Capacitor, registerPlugin } from '@capacitor/core';
import JSZip from 'jszip';

export interface InstalledDeviceApp {
  appName: string;
  packageName: string;
  versionName: string;
  sizeBytes: number;
  iconBase64: string;
}

export interface ApkEntryItem {
  path: string;
  size: number;
}

interface DeviceAppsPluginInterface {
  listInstalledApps(): Promise<{ apps: InstalledDeviceApp[] }>;
  listApkEntries(opts: { packageName: string }): Promise<{ entries: ApkEntryItem[] }>;
  readApkEntry(opts: {
    packageName: string;
    entryPath: string;
  }): Promise<{ base64: string; size: number }>;
}

const DeviceApps = registerPlugin<DeviceAppsPluginInterface>('DeviceApps');

export function canListNativePhoneApps(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('DeviceApps');
  } catch {
    return false;
  }
}

export async function listNativePhoneApps(): Promise<InstalledDeviceApp[]> {
  const res = await DeviceApps.listInstalledApps();
  return Array.isArray(res?.apps) ? res.apps : [];
}

export async function listNativeApkFiles(packageName: string): Promise<ApkEntryItem[]> {
  const res = await DeviceApps.listApkEntries({ packageName });
  return Array.isArray(res?.entries) ? res.entries : [];
}

export async function readNativeApkFileBase64(
  packageName: string,
  entryPath: string
): Promise<string> {
  const res = await DeviceApps.readApkEntry({ packageName, entryPath });
  return res.base64;
}

export interface GitHubUser {
  login: string;
  name: string | null;
  avatar_url: string;
  html_url: string;
}

export interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  default_branch: string;
  html_url: string;
  owner: { login: string };
}

export interface GitHubContentEntry {
  name: string;
  path: string;
  sha: string;
  size: number;
  type: 'file' | 'dir' | 'symlink' | 'submodule';
}

function ghHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token.trim()}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

async function ghFetchJson<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let json: unknown = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { message: text };
  }
  if (!res.ok) {
    const msg =
      typeof (json as { message?: string })?.message === 'string'
        ? (json as { message: string }).message
        : `GitHub API returned HTTP ${res.status}`;
    throw new Error(msg);
  }
  return json as T;
}

export async function verifyGitHubToken(token: string): Promise<GitHubUser> {
  return ghFetchJson<GitHubUser>('https://api.github.com/user', {
    headers: ghHeaders(token),
  });
}

export async function listUserRepos(token: string): Promise<GitHubRepo[]> {
  return ghFetchJson<GitHubRepo[]>(
    'https://api.github.com/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator',
    { headers: ghHeaders(token) }
  );
}

export async function createGitHubRepo(
  token: string,
  name: string,
  isPrivate: boolean,
  description = 'Uploaded from OpenKey Studio'
): Promise<GitHubRepo> {
  return ghFetchJson<GitHubRepo>('https://api.github.com/user/repos', {
    method: 'POST',
    headers: {
      ...ghHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: name.trim(),
      private: isPrivate,
      description,
      auto_init: true,
    }),
  });
}

function encodeRepoPath(repoPath: string): string {
  return repoPath
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

export async function listRepoDirectory(
  token: string,
  owner: string,
  repo: string,
  dirPath = '',
  branch = 'main'
): Promise<GitHubContentEntry[]> {
  const encodedPath = encodeRepoPath(dirPath);
  const suffix = encodedPath ? `/${encodedPath}` : '';
  const data = await ghFetchJson<GitHubContentEntry[] | GitHubContentEntry>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents${suffix}?ref=${encodeURIComponent(branch)}`,
    { headers: ghHeaders(token) }
  );
  const list = Array.isArray(data) ? data : [data];
  return list.sort((a, b) => {
    if (a.type === b.type) return a.name.localeCompare(b.name);
    return a.type === 'dir' ? -1 : 1;
  });
}

export function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToUtf8(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export async function readGitHubFileText(
  token: string,
  owner: string,
  repo: string,
  filePath: string,
  branch = 'main'
): Promise<{ content: string; sha: string; path: string }> {
  const encodedPath = encodeRepoPath(filePath);
  const data = await ghFetchJson<{ content?: string; sha: string; path: string; size: number }>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`,
    { headers: ghHeaders(token) }
  );
  const decoded = data.content ? base64ToUtf8(data.content) : '';
  return { content: decoded, sha: data.sha, path: data.path };
}

export async function upsertGitHubFile(
  token: string,
  opts: {
    owner: string;
    repo: string;
    path: string;
    branch: string;
    contentBase64: string;
    message: string;
    sha?: string;
  }
): Promise<{ sha: string }> {
  const encodedPath = encodeRepoPath(opts.path);
  const url = `https://api.github.com/repos/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.repo)}/contents/${encodedPath}`;

  let sha = opts.sha;
  if (!sha) {
    try {
      const existing = await ghFetchJson<{ sha?: string }>(
        `${url}?ref=${encodeURIComponent(opts.branch)}`,
        { headers: ghHeaders(token) }
      );
      if (existing?.sha) sha = existing.sha;
    } catch {
      // File doesn't exist yet — create new
    }
  }

  const body: Record<string, unknown> = {
    message: opts.message,
    content: opts.contentBase64,
    branch: opts.branch,
  };
  if (sha) body.sha = sha;

  const res = await ghFetchJson<{ content?: { sha: string } }>(url, {
    method: 'PUT',
    headers: {
      ...ghHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  return { sha: res?.content?.sha || '' };
}

export interface QueuedUploadFile {
  path: string;
  size: number;
  getBase64: () => Promise<string>;
}

export async function unpackArchiveToUploadQueue(
  file: File,
  prefixDir: string
): Promise<QueuedUploadFile[]> {
  const zip = await JSZip.loadAsync(file);
  const items: QueuedUploadFile[] = [];
  const cleanPrefix = prefixDir.replace(/^\/+|\/+$/g, '');

  zip.forEach((relativePath, entry) => {
    if (entry.dir) return;
    const cleanRel = relativePath.replace(/^\/+/, '');
    if (!cleanRel) return;
    const targetPath = cleanPrefix ? `${cleanPrefix}/${cleanRel}` : cleanRel;
    items.push({
      path: targetPath,
      size: 0,
      getBase64: async () => entry.async('base64'),
    });
  });

  return items.slice(0, 1500);
}
