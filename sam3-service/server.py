import argparse
import os
import subprocess
import tempfile
import uuid
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import torch
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

try:
    from sam3.model_builder import build_sam3_video_predictor
except Exception as exc:  # pragma: no cover
    build_sam3_video_predictor = None
    IMPORT_ERROR = exc
else:
    IMPORT_ERROR = None


class SegmentRequest(BaseModel):
    videoPath: str
    prompts: list[str]
    state: str | None = None


def windows_path_to_wsl(path: str) -> str:
    normalized = path.replace("\\", "/")
    if len(normalized) > 2 and normalized[1] == ":":
        drive = normalized[0].lower()
        rest = normalized[2:].lstrip("/")
        return f"/mnt/{drive}/{rest}"
    return normalized


def video_meta(video_path: str) -> tuple[int, int, float, int]:
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise RuntimeError(f"Cannot open video: {video_path}")
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = cap.get(cv2.CAP_PROP_FPS) or 24
    frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    cap.release()
    return width, height, fps, frames


def tensor_to_mask(mask_like: Any, height: int, width: int) -> np.ndarray:
    if isinstance(mask_like, torch.Tensor):
        arr = mask_like.detach().float().cpu().numpy()
    else:
        arr = np.asarray(mask_like)

    arr = np.squeeze(arr)
    if arr.ndim == 3:
        arr = np.max(arr, axis=0)
    if arr.shape != (height, width):
        arr = cv2.resize(arr.astype(np.float32), (width, height), interpolation=cv2.INTER_LINEAR)
    return (arr > 0).astype(np.uint8) * 255


def extract_merged_mask(outputs: Any, height: int, width: int) -> np.ndarray:
    if isinstance(outputs, dict):
        masks = outputs.get("masks") or outputs.get("pred_masks") or outputs.get("out_mask_logits")
    else:
        masks = outputs

    if masks is None:
        return np.zeros((height, width), dtype=np.uint8)
    return tensor_to_mask(masks, height, width)


def write_mask_video(mask_by_frame: dict[int, np.ndarray], output_path: str, width: int, height: int, fps: float, frames: int):
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(output_path, fourcc, fps, (width, height), True)
    if not writer.isOpened():
        raise RuntimeError(f"Cannot write mask video: {output_path}")

    black = np.zeros((height, width), dtype=np.uint8)
    for index in range(frames):
        mask = mask_by_frame.get(index, black)
        bgr = cv2.cvtColor(mask, cv2.COLOR_GRAY2BGR)
        writer.write(bgr)
    writer.release()


def convert_for_browser(input_path: str, output_path: str):
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            input_path,
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            output_path,
        ],
        check=True,
    )


def build_app(public_base_url: str, output_dir: str):
    app = FastAPI(title="SAM 3 Video Segmentation Service")
    output_root = Path(output_dir)
    output_root.mkdir(parents=True, exist_ok=True)
    app.mount("/files", StaticFiles(directory=str(output_root)), name="files")

    predictor = None
    if build_sam3_video_predictor is not None:
        predictor = build_sam3_video_predictor(gpus_to_use=[0])

    @app.get("/health")
    def health():
        return {
            "ok": predictor is not None,
            "cuda": torch.cuda.is_available(),
            "device": torch.cuda.get_device_name(0) if torch.cuda.is_available() else "cpu",
            "importError": str(IMPORT_ERROR) if IMPORT_ERROR else None,
        }

    @app.post("/segment-video")
    def segment_video(request: SegmentRequest):
        if predictor is None:
            return {"ok": False, "error": f"SAM 3 is not available: {IMPORT_ERROR}"}

        video_path = windows_path_to_wsl(request.videoPath)
        if not os.path.exists(video_path):
            return {"ok": False, "error": f"Video not found from SAM3 service: {video_path}"}

        width, height, fps, frames = video_meta(video_path)
        session_id = str(uuid.uuid4())
        mask_by_frame: dict[int, np.ndarray] = {}

        try:
            predictor.handle_request(
                {
                    "type": "start_session",
                    "session_id": session_id,
                    "resource_path": video_path,
                }
            )

            for prompt in request.prompts:
                predictor.handle_request(
                    {
                        "type": "add_prompt",
                        "session_id": session_id,
                        "frame_index": 0,
                        "text": prompt,
                    }
                )

            for response in predictor.handle_stream_request(
                {
                    "type": "propagate_in_video",
                    "session_id": session_id,
                }
            ):
                frame_index = int(response.get("frame_index", len(mask_by_frame)))
                outputs = response.get("outputs") or response.get("outputs_per_frame") or response
                mask_by_frame[frame_index] = extract_merged_mask(outputs, height, width)

        finally:
            try:
                predictor.handle_request({"type": "close_session", "session_id": session_id})
            except Exception:
                pass

        raw_output = output_root / f"{uuid.uuid4().hex}_mask_raw.mp4"
        final_output = output_root / raw_output.name.replace("_raw", "")
        write_mask_video(mask_by_frame, str(raw_output), width, height, fps, frames)
        convert_for_browser(str(raw_output), str(final_output))
        raw_output.unlink(missing_ok=True)

        return {
            "ok": True,
            "maskUrl": f"{public_base_url.rstrip('/')}/files/{final_output.name}",
            "prompts": request.prompts,
            "state": request.state,
            "frames": frames,
        }

    return app


parser = argparse.ArgumentParser()
parser.add_argument("--host", default="0.0.0.0")
parser.add_argument("--port", type=int, default=9000)
parser.add_argument("--public-base-url", default=os.environ.get("PUBLIC_BASE_URL", "http://127.0.0.1:9000"))
parser.add_argument("--output-dir", default=os.environ.get("SAM3_OUTPUT_DIR", "./outputs"))
args = parser.parse_args()

app = build_app(args.public_base_url, args.output_dir)

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host=args.host, port=args.port)
