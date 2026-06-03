import fs from 'fs';
import path from 'path';
import { SubjectType, VISION_MODEL, VOLC_BASE_URL, getVolcHeaders } from '../config';

export interface SubjectInfo {
  description: string;
  subjectType: SubjectType;
}

function imageToDataUri(imagePath: string): string {
  const ext = path.extname(imagePath).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
  const b64 = fs.readFileSync(imagePath).toString('base64');
  return `data:${mime};base64,${b64}`;
}

export async function describeSubject(photoPath: string): Promise<SubjectInfo> {
  if (!process.env.VOLC_API_KEY) {
    return { subjectType: 'pet', description: 'a cute pet' };
  }

  const payload = {
    model: VISION_MODEL,
    messages: [
      {
        role: 'system',
        content:
          'You identify the main subject in an image. Reply in exactly two lines:\n' +
          'TYPE: pet|child|character\n' +
          'DESCRIPTION: a short English description under 20 words.\n' +
          'Use pet for real animals, child for real children, character for anime/cartoon/game/fictional characters.',
      },
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: imageToDataUri(photoPath) } },
          { type: 'text', text: 'Identify this subject.' },
        ],
      },
    ],
    max_tokens: 120,
  };

  try {
    const res = await fetch(`${VOLC_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: getVolcHeaders(),
      body: JSON.stringify(payload),
    });
    if (!res.ok) return { subjectType: 'pet', description: 'a cute pet' };

    const data = await res.json() as any;
    const raw = data?.choices?.[0]?.message?.content?.trim() || '';
    const typeMatch = raw.match(/TYPE:\s*(pet|child|character)/i);
    const descMatch = raw.match(/DESCRIPTION:\s*(.+)/i);

    return {
      subjectType: (typeMatch?.[1]?.toLowerCase() as SubjectType) || 'pet',
      description: descMatch?.[1]?.trim() || 'a cute pet',
    };
  } catch {
    return { subjectType: 'pet', description: 'a cute pet' };
  }
}
