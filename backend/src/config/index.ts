import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const configPath = join(__dirname, '..', '..', '..', 'project.config.json');
const raw = JSON.parse(readFileSync(configPath, 'utf-8'));

export const PROJECT_CONFIG = {
  version: raw.version as string,
  name: raw.name as string,
  tagline: raw.tagline as string,
  repo: raw.repo as string,
  repoUrl: raw.repoUrl as string,
  license: raw.license as string,
  developer: {
    name: raw.developer.name as string,
    role: raw.developer.role as string,
    bio: raw.developer.bio as string,
    socials: (raw.developer.socials || []) as Array<{ label: string; url: string }>,
  },
};

export const APP_VERSION = PROJECT_CONFIG.version;

export { parseEnv, env, type EnvSchema } from './env.js';
export { envSchema } from './schema.js';
export { defaultConfig, getConfig, parseConfigValue, updateConfig, loadPersistedSettings } from './runtime.js';
export { paths, ensureDataDir, createBuildDir } from './paths.js';
