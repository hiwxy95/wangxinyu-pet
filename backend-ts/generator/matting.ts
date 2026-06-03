import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { PET_STATES, SAM3_SERVICE_URL, PetState } from '../config';

function promptKeywords(description: string, state: string): string[] {
  const text = description.toLowerCase();
  const keywords: string[] = [];

  const subjectRules: Array<[RegExp, string]> = [
    [/hello kitty|doraemon|pikachu|anime|cartoon|manga|character|game/i, 'character'],
    [/child|toddler|baby|boy|girl/i, 'child'],
    [/tabby/i, 'tabby cat'],
    [/kitten|cat/i, 'cat'],
    [/puppy|dog|corgi|husky|labrador|poodle|pug|beagle|bulldog|terrier|retriever|shepherd|chihuahua|pomeranian/i, 'dog'],
    [/bird|parrot|canary|finch/i, 'bird'],
    [/rabbit/i, 'rabbit'],
    [/hamster/i, 'hamster'],
    [/fish|whale/i, 'fish'],
    [/turtle|tortoise/i, 'turtle'],
    [/gecko|lizard/i, 'lizard'],
  ];

  for (const [pattern, keyword] of subjectRules) {
    if (pattern.test(text)) {
      keywords.push(keyword);
      break;
    }
  }
  if (keywords.length === 0) keywords.push('animal');

  const accessoryRules: Array<[RegExp, string]> = [
    [/hat/i, 'hat'],
    [/scarf/i, 'scarf'],
    [/bow/i, 'bow'],
    [/glasses/i, 'glasses'],
    [/star/i, 'star'],
  ];
  for (const [pattern, keyword] of accessoryRules) {
    if (pattern.test(text)) keywords.push(keyword);
  }

  if (state === 'eating') keywords.push('bowl', 'food', 'plate');
  return Array.from(new Set(keywords));
}

async function downloadToFile(url: string, outputPath: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to download mask: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(outputPath, buf);
}

async function callSam3Service(inputMp4: string, description: string, state: PetState, masksDir: string): Promise<string> {
  if (!SAM3_SERVICE_URL) throw new Error('SAM3_SERVICE_URL is not configured');
  fs.mkdirSync(masksDir, { recursive: true });
  const fallbackMaskPath = path.join(masksDir, `${state}_mask.mp4`);

  const res = await fetch(`${SAM3_SERVICE_URL}/segment-video`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      videoPath: inputMp4,
      prompts: promptKeywords(description, state),
      state,
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`SAM 3 service error: ${res.status} - ${text.slice(0, 240)}`);
  }

  const data = await res.json() as { ok?: boolean; maskPath?: string; maskUrl?: string; error?: string };
  if (!data.ok) throw new Error(data.error || 'SAM 3 service returned ok=false');

  if (data.maskUrl) {
    await downloadToFile(data.maskUrl, fallbackMaskPath);
    return fallbackMaskPath;
  }
  if (data.maskPath) {
    const maskPath = path.isAbsolute(data.maskPath) ? data.maskPath : path.resolve(data.maskPath);
    if (!fs.existsSync(maskPath)) throw new Error(`SAM 3 mask does not exist: ${maskPath}`);
    return maskPath;
  }
  throw new Error('SAM 3 service returned no maskPath or maskUrl');
}

function applyMaskToVideo(inputMp4: string, maskVideo: string, outputWebm: string) {
  fs.mkdirSync(path.dirname(outputWebm), { recursive: true });
  execFileSync('ffmpeg', [
    '-y',
    '-i', inputMp4,
    '-i', maskVideo,
    '-filter_complex',
    '[1:v]format=gray,setpts=PTS-STARTPTS[mask];[0:v]format=rgba,setpts=PTS-STARTPTS[rgb];[rgb][mask]alphamerge[out]',
    '-map', '[out]',
    '-c:v', 'libvpx-vp9',
    '-pix_fmt', 'yuva420p',
    '-b:v', '2M',
    '-auto-alt-ref', '0',
    '-shortest',
    '-an',
    outputWebm,
  ], { stdio: 'inherit' });
}

export async function matteStateVideo(
  inputMp4: string,
  outputWebm: string,
  description: string,
  state: PetState,
  masksDir: string,
): Promise<string> {
  const maskPath = await callSam3Service(inputMp4, description, state, masksDir);
  applyMaskToVideo(inputMp4, maskPath, outputWebm);
  return outputWebm;
}

export function isPetState(state: string): state is PetState {
  return (PET_STATES as readonly string[]).includes(state);
}
