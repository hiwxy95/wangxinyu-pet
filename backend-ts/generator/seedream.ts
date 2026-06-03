import fs from 'fs';
import path from 'path';
import { SEEDREAM_MODEL, SEEDREAM_SIZE, SubjectType, VOLC_BASE_URL, getVolcHeaders } from '../config';

function imageToDataUri(imagePath: string): string {
  const ext = path.extname(imagePath).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
  const b64 = fs.readFileSync(imagePath).toString('base64');
  return `data:${mime};base64,${b64}`;
}

function buildPrompt(description: string, subjectType: SubjectType): string {
  const text = description.toLowerCase();
  if (subjectType === 'child') {
    return 'Same child as reference image, sitting on the floor, looking at camera, happy expression, solid light background, full body, centered';
  }
  if (subjectType === 'character') {
    return 'Same character as reference image, standing perfectly still, looking at camera, solid plain background, full body, centered, anime style';
  }
  if (/fish|whale|piranha/.test(text)) {
    return 'Same animal as reference image, swimming perfectly still, solid white background, full body, centered';
  }
  if (/bird|parrot|canary|finch|cockatiel/.test(text)) {
    return 'Same animal as reference image, standing on a perch, looking at camera, solid light background, full body, centered';
  }
  if (/cat|kitten|tabby/.test(text)) {
    return 'Same animal as reference image, sitting perfectly still, looking at camera, solid yellow background, full body, centered';
  }
  return 'Same animal as reference image, sitting perfectly still, happy expression, solid gray background, full body, centered';
}

export async function generateBaseImage(
  photoPath: string,
  outputDir: string,
  description: string,
  subjectType: SubjectType,
): Promise<string> {
  fs.mkdirSync(outputDir, { recursive: true });
  const outputPath = path.join(outputDir, 'base.png');
  const payload = {
    model: SEEDREAM_MODEL,
    prompt: buildPrompt(description, subjectType),
    image: [imageToDataUri(photoPath)],
    reference_strength: 0.9,
    size: SEEDREAM_SIZE,
    n: 1,
    output_format: 'png',
    response_format: 'url',
    watermark: false,
  };

  const res = await fetch(`${VOLC_BASE_URL}/images/generations`, {
    method: 'POST',
    headers: getVolcHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Seedream API error: ${res.status} - ${text.slice(0, 240)}`);
  }

  const result = await res.json() as any;
  const imageUrl = result?.data?.[0]?.url;
  if (!imageUrl) throw new Error(`Seedream returned no image URL`);

  const imageRes = await fetch(imageUrl);
  const imageBuffer = Buffer.from(await imageRes.arrayBuffer());
  fs.writeFileSync(outputPath, imageBuffer);
  return outputPath;
}
