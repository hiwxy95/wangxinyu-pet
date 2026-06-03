import fs from 'fs';
import path from 'path';
import { PET_STATES, PetState, SKIP_SAM3 } from '../config';
import { describeSubject } from './describe';
import { generateBaseImage } from './seedream';
import { generateAllVideos } from './seedance';
import { matteStateVideo } from './matting';

export type ProgressCallback = (stage: string, progress: number, message: string) => void;

export async function generatePetAssets(
  photoPath: string,
  outputDir: string,
  progress?: ProgressCallback,
): Promise<Record<string, unknown>> {
  const imagesDir = path.join(outputDir, 'images');
  const videosDir = path.join(outputDir, 'videos');
  const mattedDir = path.join(outputDir, 'matted');
  const masksDir = path.join(outputDir, 'masks');
  const manifestPath = path.join(outputDir, 'manifest.json');

  fs.rmSync(imagesDir, { recursive: true, force: true });
  fs.rmSync(videosDir, { recursive: true, force: true });
  fs.rmSync(mattedDir, { recursive: true, force: true });
  fs.rmSync(masksDir, { recursive: true, force: true });
  if (fs.existsSync(manifestPath)) fs.unlinkSync(manifestPath);

  progress?.('vision', 0, 'Identifying subject...');
  const { description, subjectType } = await describeSubject(photoPath);
  progress?.('vision', 1, `Identified ${subjectType}: ${description}`);

  progress?.('seedream', 0, 'Generating base image...');
  const baseImage = await generateBaseImage(photoPath, imagesDir, description, subjectType);
  progress?.('seedream', 1, 'Base image complete');

  progress?.('seedance', 0, 'Generating animations...');
  const videos = await generateAllVideos(baseImage, videosDir, (done, total, message) => {
    progress?.('seedance', done / total, message);
  }, subjectType);
  progress?.('seedance', 1, 'Animations complete');

  progress?.('matting', 0, 'Generating transparent videos...');
  fs.mkdirSync(mattedDir, { recursive: true });
  const matted: Record<string, string> = {};
  let done = 0;
  const states = PET_STATES.filter((state) => videos.idle[state]);

  if (SKIP_SAM3) {
    for (const state of states) {
      matted[state] = videos.idle[state]!;
    }
    progress?.('matting', 1, 'SAM 3 skipped; using original mp4 videos');
  } else {
    for (const state of states) {
      const inputMp4 = videos.idle[state]!;
      const outputWebm = path.join(mattedDir, `${state}.webm`);
      progress?.('matting', done / Math.max(states.length, 1), `Matting ${state}...`);
      try {
        matted[state] = await matteStateVideo(inputMp4, outputWebm, description, state as PetState, masksDir);
      } catch (err: any) {
        console.warn(`[Matting] ${state} failed, falling back to mp4: ${err.message}`);
        matted[state] = inputMp4;
      }
      done++;
    }
    progress?.('matting', 1, 'Matting complete');
  }

  const manifest = {
    subject_type: subjectType,
    subject_description: description,
    pet_photo: photoPath,
    base_image: baseImage,
    videos: {
      idle: videos.idle,
      matted,
    },
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  return manifest;
}
