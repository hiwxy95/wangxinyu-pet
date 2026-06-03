import fs from 'fs';
import path from 'path';

function loadDotEnv() {
  const candidates = [
    path.join(process.cwd(), '.env'),
    path.join(__dirname, '..', '.env'),
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const lines = fs.readFileSync(file, 'utf-8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const index = trimmed.indexOf('=');
      if (index <= 0) continue;
      const key = trimmed.slice(0, index).trim();
      const value = trimmed.slice(index + 1).trim().replace(/^["']|["']$/g, '');
      if (!process.env[key]) process.env[key] = value;
    }
    break;
  }
}

loadDotEnv();

export const VOLC_API_KEY = process.env.VOLC_API_KEY || '';
export const VOLC_BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3';

export const VISION_MODEL = process.env.VISION_MODEL || 'doubao-1-5-vision-pro-32k-250115';
export const SEEDREAM_MODEL = process.env.SEEDREAM_MODEL || 'doubao-seedream-5-0-260128';
export const SEEDREAM_SIZE = process.env.SEEDREAM_SIZE || '2048x2048';
export const SEEDANCE_MODEL = process.env.SEEDANCE_MODEL || 'doubao-seedance-2-0-fast-260128';
export const SEEDANCE_DURATION = parseInt(process.env.SEEDANCE_DURATION || '5', 10);
export const SEEDANCE_RATIO = process.env.SEEDANCE_RATIO || '1:1';
export const SEEDANCE_RESOLUTION = process.env.SEEDANCE_RESOLUTION || '720p';
export const SEEDANCE_FALLBACK_STILL = !/^(0|false|no)$/i.test(process.env.SEEDANCE_FALLBACK_STILL || 'true');

export const SERVER_HOST = process.env.HOST || '127.0.0.1';
export const SERVER_PORT = parseInt(process.env.PORT || '8765', 10);

export const SAM3_SERVICE_URL = (process.env.SAM3_SERVICE_URL || '').replace(/\/+$/, '');
export const SAM3_MODEL_PATH = process.env.SAM3_MODEL_PATH || '';
export const SAM3_DEVICE = process.env.SAM3_DEVICE || 'cuda';
export const SKIP_SAM3 = /^(1|true|yes)$/i.test(process.env.SKIP_SAM3 || '');

export const PROJECT_ROOT = path.join(__dirname, '..');
export const DATA_DIR = path.join(__dirname, 'data');
export const PETS_BASE_DIR = path.join(__dirname, 'pets');
export const ASSETS_DIR = path.join(__dirname, 'assets');

export const ADMIN_SECRET = process.env.ADMIN_SECRET || '';

export const PET_STATES = ['sitting', 'sleeping', 'eating', 'moving'] as const;
export type PetState = (typeof PET_STATES)[number];

export type SubjectType = 'pet' | 'child' | 'character';

export function getVolcHeaders() {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${VOLC_API_KEY}`,
  };
}
