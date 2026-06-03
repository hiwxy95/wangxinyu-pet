import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import {
  PET_STATES,
  SEEDANCE_DURATION,
  SEEDANCE_FALLBACK_STILL,
  SEEDANCE_MODEL,
  SEEDANCE_RATIO,
  SEEDANCE_RESOLUTION,
  SubjectType,
  VOLC_API_KEY,
  VOLC_BASE_URL,
  getVolcHeaders,
} from '../config';

const PET_PROMPTS: Record<string, string> = {
  sitting: 'occasional slow blink, very subtle ear twitch, body stays completely still',
  sleeping: 'slowly closes eyes, head gently droops down, dozing off peacefully, then opens eyes again',
  eating: 'a food bowl appears on the ground, the animal lowers head down to the bowl and eats from it, chewing gently, then raises head back to original position, the bowl must be clearly visible throughout',
  moving: 'takes a few playful steps, gentle tail wag, then returns to original position',
};

const CHILD_PROMPTS: Record<string, string> = {
  sitting: 'occasional slow blink, subtle head tilt, body stays still, looking around curiously',
  sleeping: 'slowly closes eyes, head gently nods down, dozing off peacefully, gentle breathing, then opens eyes again',
  eating: 'a small plate of snacks appears, the child picks up food and eats it, chewing happily, then puts hands down',
  moving: 'takes a few wobbly steps forward, arms out for balance, then sits back down',
};

const CHARACTER_PROMPTS: Record<string, string> = {
  sitting: 'occasional slow blink, subtle body sway, stays mostly still, looking forward',
  sleeping: 'slowly closes eyes, head gently droops down, dozing off peacefully, then opens eyes again',
  eating: 'a plate of food appears on the ground, the character bends down to eat from it, then stands back up',
  moving: 'takes a few steps forward with a confident pose, then returns to original position',
};

function promptsFor(subjectType: SubjectType): Record<string, string> {
  if (subjectType === 'child') return CHILD_PROMPTS;
  if (subjectType === 'character') return CHARACTER_PROMPTS;
  return PET_PROMPTS;
}

function imageToDataUri(imagePath: string): string {
  const ext = path.extname(imagePath).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
  const b64 = fs.readFileSync(imagePath).toString('base64');
  return `data:${mime};base64,${b64}`;
}

async function submitVideoTask(imagePath: string, prompt: string): Promise<string> {
  const imageUri = imageToDataUri(imagePath);
  const promptText = `${prompt}, fixed camera, static shot, no camera movement`;
  const content = [
    { type: 'text', text: promptText },
    { type: 'image_url', image_url: { url: imageUri }, role: 'first_frame' },
    { type: 'image_url', image_url: { url: imageUri }, role: 'last_frame' },
  ];

  const res = await fetch(`${VOLC_BASE_URL}/contents/generations/tasks`, {
    method: 'POST',
    headers: getVolcHeaders(),
    body: JSON.stringify({
      model: SEEDANCE_MODEL,
      content,
      duration: SEEDANCE_DURATION,
      ratio: SEEDANCE_RATIO,
      resolution: SEEDANCE_RESOLUTION,
      watermark: false,
      generate_audio: false,
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Seedance submit error (${SEEDANCE_MODEL}): ${res.status} - ${text.slice(0, 240)}`);
  }
  const data = await res.json() as any;
  if (!data?.id) throw new Error('Seedance returned no task ID');
  return data.id;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function downloadVideo(videoUrl: string, outputPath: string) {
  const res = await fetch(videoUrl);
  if (!res.ok) throw new Error(`Video download failed: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(outputPath, buf);
}

interface TaskEntry {
  state: string;
  taskId: string;
  outputPath: string;
}

function createStillVideo(imagePath: string, outputPath: string, duration: number) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  execFileSync('ffmpeg', [
    '-y',
    '-loop', '1',
    '-i', imagePath,
    '-t', String(duration),
    '-vf', 'scale=960:960:force_original_aspect_ratio=decrease,pad=960:960:(ow-iw)/2:(oh-ih)/2:color=white',
    '-r', '24',
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    outputPath,
  ], { stdio: 'inherit' });
}

export async function generateAllVideos(
  baseImagePath: string,
  outputDir: string,
  progress?: (done: number, total: number, message: string) => void,
  subjectType: SubjectType = 'pet',
): Promise<{ idle: Record<string, string> }> {
  fs.mkdirSync(outputDir, { recursive: true });
  const statePrompts = promptsFor(subjectType);
  const tasks: TaskEntry[] = [];

  for (const state of PET_STATES) {
    const outputPath = path.join(outputDir, `${state}.mp4`);
    const taskId = await submitVideoTask(baseImagePath, statePrompts[state]);
    tasks.push({ state, taskId, outputPath });
  }

  const pollHeaders = { Authorization: `Bearer ${VOLC_API_KEY}` };
  let pending = tasks;
  let completed = 0;
  const failures: string[] = [];

  while (pending.length > 0) {
    await sleep(5000);
    const next: TaskEntry[] = [];

    for (const task of pending) {
      try {
        const res = await fetch(`${VOLC_BASE_URL}/contents/generations/tasks/${task.taskId}`, {
          headers: pollHeaders,
        });
        const data = await res.json() as any;
        if (data?.status === 'succeeded' && data?.content?.video_url) {
          await downloadVideo(data.content.video_url, task.outputPath);
          completed++;
          progress?.(completed, tasks.length, `${task.state} done`);
          continue;
        }
        if (data?.status === 'failed') {
          completed++;
          failures.push(`${task.state}: ${data?.error?.message || 'remote task failed'}`);
          progress?.(completed, tasks.length, `${task.state} failed`);
          continue;
        }
      } catch {
        // Retry until the remote task reaches a terminal state.
      }
      next.push(task);
    }

    pending = next;
  }

  const idle: Record<string, string> = {};
  for (const task of tasks) {
    if (fs.existsSync(task.outputPath)) idle[task.state] = task.outputPath;
  }
  if (Object.keys(idle).length === 0) {
    if (SEEDANCE_FALLBACK_STILL) {
      progress?.(0, PET_STATES.length, 'Seedance unavailable, creating still fallback videos...');
      for (const state of PET_STATES) {
        const outputPath = path.join(outputDir, `${state}.mp4`);
        createStillVideo(baseImagePath, outputPath, SEEDANCE_DURATION);
        idle[state] = outputPath;
      }
      progress?.(PET_STATES.length, PET_STATES.length, 'Still fallback videos created');
      return { idle };
    }
    throw new Error(`Seedance generated no videos. ${failures.join('; ') || 'No successful video task.'}`);
  }
  return { idle };
}
