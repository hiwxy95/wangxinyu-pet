import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { DATA_DIR, PETS_BASE_DIR } from '../config';

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ID_CHARS = 'abcdefghijkmnpqrstuvwxyz23456789';

function ensureDir(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
}

function readJSON<T>(filename: string): T {
  ensureDir(DATA_DIR);
  const filepath = path.join(DATA_DIR, filename);
  if (!fs.existsSync(filepath)) return {} as T;
  return JSON.parse(fs.readFileSync(filepath, 'utf-8')) as T;
}

function writeJSON(filename: string, data: unknown) {
  ensureDir(DATA_DIR);
  fs.writeFileSync(path.join(DATA_DIR, filename), JSON.stringify(data, null, 2));
}

function randomString(length: number, chars: string): string {
  const bytes = crypto.randomBytes(length);
  return Array.from(bytes).map((b) => chars[b % chars.length]).join('');
}

export interface CodeRecord {
  createdAt: string;
  usedBy: string | null;
  usedAt: string | null;
}

export interface PetRecord {
  id: string;
  name: string;
  code: string;
  status: 'pending' | 'generating' | 'ready' | 'error';
  createdAt: string;
}

export function generateCode(): string {
  return randomString(8, CODE_CHARS);
}

export function generatePetId(): string {
  return randomString(8, ID_CHARS);
}

export function getCodes(): Record<string, CodeRecord> {
  return readJSON<Record<string, CodeRecord>>('codes.json');
}

export function saveCodes(codes: Record<string, CodeRecord>) {
  writeJSON('codes.json', codes);
}

export function getPets(): Record<string, PetRecord> {
  return readJSON<Record<string, PetRecord>>('pets.json');
}

export function savePets(pets: Record<string, PetRecord>) {
  writeJSON('pets.json', pets);
}

export function getPetDir(petId: string): string {
  return path.join(PETS_BASE_DIR, petId);
}

export function ensurePetDir(petId: string): string {
  const petDir = getPetDir(petId);
  ensureDir(petDir);
  ensureDir(path.join(petDir, 'uploads'));
  return petDir;
}

export function getLastPetId(): string | null {
  const data = readJSON<{ petId?: string }>('last-pet.json');
  return data.petId || null;
}

export function saveLastPetId(petId: string) {
  writeJSON('last-pet.json', { petId });
}
