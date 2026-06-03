import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { WebSocket, WebSocketServer } from 'ws';
import {
  ADMIN_SECRET,
  PETS_BASE_DIR,
  PROJECT_ROOT,
  SEEDANCE_MODEL,
  SEEDANCE_FALLBACK_STILL,
  SEEDANCE_RATIO,
  SEEDANCE_RESOLUTION,
  SEEDREAM_MODEL,
  SEEDREAM_SIZE,
  SERVER_HOST,
  SERVER_PORT,
  SKIP_SAM3,
  VISION_MODEL,
} from './config';
import { generatePetAssets } from './generator/pipeline';
import {
  ensurePetDir,
  generateCode,
  generatePetId,
  getCodes,
  getLastPetId,
  getPetDir,
  getPets,
  saveCodes,
  saveLastPetId,
  savePets,
} from './data/store';

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

app.use((_req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', '*');
  res.header('Access-Control-Allow-Headers', '*');
  next();
});
app.use(express.json());

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const petId = paramValue(req.params.petId);
    const uploadDir = path.join(PETS_BASE_DIR, petId, 'uploads');
    fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (_req, file, cb) => cb(null, file.originalname),
});
const upload = multer({ storage });

interface GenerationState {
  status: 'idle' | 'generating' | 'ready' | 'error';
  stage: string;
  progress: number;
  message: string;
  manifest: Record<string, unknown> | null;
}

interface PetInstance {
  id: string;
  generationState: GenerationState;
  wsConnections: Set<WebSocket>;
}

const petInstances = new Map<string, PetInstance>();
const wsSubscriptions = new Map<WebSocket, string>();

function paramValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] || '';
  return value || '';
}

function getPetInstance(petId: string): PetInstance | null {
  if (petInstances.has(petId)) return petInstances.get(petId)!;
  const pets = getPets();
  if (!pets[petId]) return null;

  const manifestPath = path.join(PETS_BASE_DIR, petId, 'manifest.json');
  const hasManifest = fs.existsSync(manifestPath);
  const instance: PetInstance = {
    id: petId,
    generationState: {
      status: hasManifest ? 'ready' : 'idle',
      stage: hasManifest ? 'complete' : '',
      progress: hasManifest ? 1 : 0,
      message: hasManifest ? 'Complete!' : '',
      manifest: hasManifest ? JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) : null,
    },
    wsConnections: new Set(),
  };
  petInstances.set(petId, instance);
  return instance;
}

function broadcastToPet(petId: string, message: Record<string, unknown>) {
  const instance = petInstances.get(petId);
  if (!instance) return;
  const raw = JSON.stringify(message);
  for (const ws of instance.wsConnections) {
    if (ws.readyState === WebSocket.OPEN) ws.send(raw);
  }
}

function requireAdmin(req: express.Request, res: express.Response): boolean {
  if (!ADMIN_SECRET || req.headers.authorization !== `Bearer ${ADMIN_SECRET}`) {
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }
  return true;
}

function petMiddleware(req: express.Request, res: express.Response, next: express.NextFunction) {
  const pets = getPets();
  const petId = paramValue(req.params.petId);
  if (!pets[petId]) {
    res.status(404).json({ error: 'Pet not found' });
    return;
  }
  next();
}

wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'subscribe' && msg.petId) {
        const petId = String(msg.petId);
        const prevPetId = wsSubscriptions.get(ws);
        if (prevPetId) petInstances.get(prevPetId)?.wsConnections.delete(ws);
        const instance = getPetInstance(petId);
        if (!instance) return;
        instance.wsConnections.add(ws);
        wsSubscriptions.set(ws, petId);
        ws.send(JSON.stringify({ type: 'status', ...instance.generationState }));
      } else if (msg.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong' }));
      }
    } catch {
      // Ignore malformed client messages.
    }
  });
  ws.on('close', () => {
    const petId = wsSubscriptions.get(ws);
    if (petId) petInstances.get(petId)?.wsConnections.delete(ws);
    wsSubscriptions.delete(ws);
  });
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    models: {
      vision: VISION_MODEL,
      seedream: SEEDREAM_MODEL,
      seedreamSize: SEEDREAM_SIZE,
      seedance: SEEDANCE_MODEL,
      seedanceFallbackStill: SEEDANCE_FALLBACK_STILL,
      seedanceRatio: SEEDANCE_RATIO,
      seedanceResolution: SEEDANCE_RESOLUTION,
      skipSam3: SKIP_SAM3,
    },
  });
});

app.post('/api/admin/codes', (req, res) => {
  if (!requireAdmin(req, res)) return;
  const count = Math.min(Math.max(Number(req.body?.count) || 1, 1), 100);
  const codes = getCodes();
  const newCodes: string[] = [];

  for (let i = 0; i < count; i++) {
    let code = generateCode();
    while (codes[code]) code = generateCode();
    codes[code] = { createdAt: new Date().toISOString(), usedBy: null, usedAt: null };
    newCodes.push(code);
  }
  saveCodes(codes);
  res.json({ codes: newCodes });
});

app.get('/api/admin/codes', (req, res) => {
  if (!requireAdmin(req, res)) return;
  res.json(getCodes());
});

app.post('/api/redeem', (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase();
  const name = String(req.body?.name || '').trim() || '我的桌宠';
  if (!code) return res.status(400).json({ error: '请输入兑换码' });

  const codes = getCodes();
  const codeRecord = codes[code];
  if (!codeRecord) return res.status(400).json({ error: '兑换码无效' });
  if (codeRecord.usedBy) return res.status(400).json({ error: '兑换码已被使用' });

  const petId = generatePetId();
  const pets = getPets();
  pets[petId] = { id: petId, name, code, status: 'pending', createdAt: new Date().toISOString() };
  savePets(pets);
  ensurePetDir(petId);

  codeRecord.usedBy = petId;
  codeRecord.usedAt = new Date().toISOString();
  saveCodes(codes);
  saveLastPetId(petId);

  res.json({ petId, name });
});

app.get('/api/pets/last', (_req, res) => {
  const petId = getLastPetId();
  if (!petId) return res.json({ petId: null });
  const pets = getPets();
  if (!pets[petId]) return res.json({ petId: null });
  res.json({ petId, status: pets[petId].status, name: pets[petId].name });
});

app.post('/api/pets/:petId/generate', petMiddleware, upload.single('photo'), (req, res) => {
  const petId = paramValue(req.params.petId);
  const instance = getPetInstance(petId)!;
  if (instance.generationState.status === 'generating') {
    return res.status(409).json({ error: 'Generation already in progress' });
  }
  if (!req.file) return res.status(400).json({ error: 'No photo uploaded' });

  const petDir = ensurePetDir(petId);
  const photoPath = path.join(petDir, 'pet_photo.jpg');
  fs.renameSync(req.file.path, photoPath);

  const pets = getPets();
  pets[petId].status = 'generating';
  savePets(pets);
  saveLastPetId(petId);

  instance.generationState = {
    status: 'generating',
    stage: 'vision',
    progress: 0,
    message: 'Starting...',
    manifest: null,
  };

  runGeneration(petId, photoPath, petDir);
  res.json({ status: 'started', petId });
});

async function runGeneration(petId: string, photoPath: string, petDir: string) {
  const instance = getPetInstance(petId);
  if (!instance) return;

  const update = (stage: string, progress: number, message: string) => {
    instance.generationState.stage = stage;
    instance.generationState.progress = progress;
    instance.generationState.message = message;
    broadcastToPet(petId, { type: 'progress', stage, progress, message });
  };

  try {
    const manifest = await generatePetAssets(photoPath, petDir, update);
    instance.generationState = {
      status: 'ready',
      stage: 'complete',
      progress: 1,
      message: 'Complete!',
      manifest,
    };
    const pets = getPets();
    pets[petId].status = 'ready';
    savePets(pets);
    saveLastPetId(petId);
    broadcastToPet(petId, { type: 'ready', manifest });
  } catch (err: any) {
    instance.generationState.status = 'error';
    instance.generationState.message = err.message || String(err);
    const pets = getPets();
    pets[petId].status = 'error';
    savePets(pets);
    broadcastToPet(petId, { type: 'error', message: instance.generationState.message });
  }
}

app.get('/api/pets/:petId/status', petMiddleware, (req, res) => {
  const petId = paramValue(req.params.petId);
  const instance = getPetInstance(petId);
  if (!instance) return res.status(404).json({ error: 'Pet not found' });
  res.json(instance.generationState);
});

app.get('/api/pets/:petId/manifest', petMiddleware, (req, res) => {
  const petId = paramValue(req.params.petId);
  const manifestPath = path.join(PETS_BASE_DIR, petId, 'manifest.json');
  if (!fs.existsSync(manifestPath)) return res.status(404).json({ error: 'No manifest found' });
  res.json(JSON.parse(fs.readFileSync(manifestPath, 'utf-8')));
});

app.get('/api/pets/:petId/assets/*', petMiddleware, (req, res) => {
  const petId = paramValue(req.params.petId);
  const filepath = paramValue(req.params[0]);
  const fullPath = path.join(getPetDir(petId), filepath);
  if (!fs.existsSync(fullPath)) return res.status(404).json({ error: 'File not found' });
  const ext = path.extname(fullPath).toLowerCase();
  if (['.mp4', '.webm', '.jpg', '.jpeg', '.png'].includes(ext)) {
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
  }
  res.sendFile(fullPath);
});

const distDir = path.join(PROJECT_ROOT, 'dist-react');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
}

fs.mkdirSync(PETS_BASE_DIR, { recursive: true });
server.listen(SERVER_PORT, SERVER_HOST, () => {
  console.log(`Desktop Pet backend listening on http://${SERVER_HOST}:${SERVER_PORT}`);
  console.log(`[Models] vision=${VISION_MODEL}`);
  console.log(`[Models] seedream=${SEEDREAM_MODEL} size=${SEEDREAM_SIZE}`);
  console.log(`[Models] seedance=${SEEDANCE_MODEL} ratio=${SEEDANCE_RATIO} resolution=${SEEDANCE_RESOLUTION} fallbackStill=${SEEDANCE_FALLBACK_STILL}`);
  console.log(`[Models] skipSam3=${SKIP_SAM3}`);
});
