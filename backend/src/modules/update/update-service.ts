import { APP_VERSION, PROJECT_CONFIG } from '../../config/index.js';

const GITHUB_REPO = PROJECT_CONFIG.repo;
const GITHUB_API_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

const CACHE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10 * 1000;

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseUrl: string;
  releaseNotes: string;
  publishedAt: string;
  checkedAt: string;
  repoUrl: string;
}

let cachedResult: UpdateCheckResult | null = null;
let cachedAt = 0;

let inFlightPromise: Promise<UpdateCheckResult> | null = null;

interface GitHubRelease {
  tag_name?: string;
  html_url?: string;
  body?: string;
  published_at?: string;
}

function isNewerVersion(current: string, latest: string): boolean {
  const parse = (v: string): number[] => {
    const clean = v.replace(/^v/, '').trim();

    const core = clean.split('-')[0].split('+')[0];
    const parts = core.split('.').map((p) => parseInt(p, 10));
    return parts.length === 3 && parts.every((p) => Number.isFinite(p)) ? parts : [0, 0, 0];
  };
  const [cMajor, cMinor, cPatch] = parse(current);
  const [lMajor, lMinor, lPatch] = parse(latest);
  if (lMajor !== cMajor) return lMajor > cMajor;
  if (lMinor !== cMinor) return lMinor > cMinor;
  return lPatch > cPatch;
}

async function fetchGitHubRelease(): Promise<GitHubRelease> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(GITHUB_API_URL, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'FasonRat-Update-Checker',
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`GitHub API returned ${response.status}`);
    }
    return (await response.json()) as GitHubRelease;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('GitHub API request timed out');
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export async function checkForUpdates(force: boolean = false): Promise<UpdateCheckResult> {
  if (!force && cachedResult && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedResult;
  }

  if (!force && inFlightPromise) {
    return inFlightPromise;
  }

  inFlightPromise = (async () => {
    const release = await fetchGitHubRelease();
    const latestVersion = (release.tag_name || '').replace(/^v/, '').trim();
    const currentVersion = APP_VERSION;

    const result: UpdateCheckResult = {
      currentVersion,
      latestVersion,
      updateAvailable: !!latestVersion && isNewerVersion(currentVersion, latestVersion),
      releaseUrl: release.html_url || `https://github.com/${GITHUB_REPO}/releases`,
      releaseNotes: (release.body || '').slice(0, 5000),
      publishedAt: release.published_at || '',
      checkedAt: new Date().toISOString(),
      repoUrl: `https://github.com/${GITHUB_REPO}`,
    };

    cachedResult = result;
    cachedAt = Date.now();
    return result;
  })();

  try {
    return await inFlightPromise;
  } finally {
    inFlightPromise = null;
  }
}
