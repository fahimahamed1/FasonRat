import projectConfig from '../../../project.config.json';

export const PROJECT_CONFIG = projectConfig as {
  version: string;
  name: string;
  tagline: string;
  repo: string;
  repoUrl: string;
  license: string;
  developer: {
    name: string;
    role: string;
    bio: string;
    socials: Array<{ label: string; url: string }>;
  };
};

export const APP_VERSION = `v${PROJECT_CONFIG.version}`;
