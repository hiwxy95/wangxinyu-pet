# Wangxinyu Pet 启动说明

这是一个精简版 Desktop Pet 项目，包含兑换码、照片上传、AI 生成、透明桌面宠物展示四个核心模块。

## 1. 项目结构

```text
wangxinyu-pet/
  backend-ts/        后端服务，负责兑换码、上传、生成流水线、资源接口、WebSocket
  electron/          Electron 桌面壳，负责设置窗口、透明桌宠窗口、托盘菜单
  src/               React 前端，负责兑换页、上传页、进度页、桌宠展示页
  .env.example       环境变量示例
  package.json       启动与构建脚本
```

## 2. 安装依赖

进入项目目录：

```bash
cd wangxinyu-pet
npm install
```

如果你已经在父项目安装过依赖，也建议在这个新项目目录单独执行一次 `npm install`，避免 Electron 打包或脚本找不到本项目依赖。

## 3. 配置环境变量

复制 `.env.example` 为 `.env`：

```bash
copy .env.example .env
```

`.env` 示例：

```text
VOLC_API_KEY=your-volc-api-key
VISION_MODEL=doubao-1-5-vision-pro-32k-250115
SEEDREAM_MODEL=doubao-seedream-5-0-260128
SEEDREAM_SIZE=2048x2048
SEEDANCE_MODEL=doubao-seedance-2-0-fast-260128
SEEDANCE_DURATION=5
SEEDANCE_RATIO=1:1
SEEDANCE_RESOLUTION=720p
SEEDANCE_FALLBACK_STILL=true
SAM3_SERVICE_URL=http://127.0.0.1:9000
SAM3_MODEL_PATH=/path/to/sam3/checkpoint
SAM3_DEVICE=cuda
SKIP_SAM3=true
ADMIN_SECRET=change-me
PORT=8765
HOST=127.0.0.1
```

字段说明：

- `VOLC_API_KEY`：火山方舟 API Key，用于 Vision、Seedream、Seedance。
- `VISION_MODEL`：图片主体识别模型。
- `SEEDREAM_MODEL`：图片生成模型，默认使用 `doubao-seedream-5-0-260128`。
- `SEEDREAM_SIZE`：Seedream 输出尺寸，默认 `2048x2048`。
- `SEEDANCE_MODEL`：视频生成模型，默认使用 `doubao-seedance-2-0-fast-260128`。如果账号已开通标准版，可改为 `doubao-seedance-2-0-260128`。
- `SEEDANCE_DURATION`：视频时长，默认 `5` 秒。
- `SEEDANCE_RATIO`：视频比例，默认 `1:1`。
- `SEEDANCE_RESOLUTION`：视频分辨率，默认 `720p`。
- `SEEDANCE_FALLBACK_STILL`：Seedance 不可用时是否用 `base.png` 生成静态 mp4 兜底，默认 `true`。
- `SAM3_SERVICE_URL`：自部署 Meta SAM 3 服务地址，后端会调用 `${SAM3_SERVICE_URL}/segment-video`。
- `SAM3_MODEL_PATH`：SAM 3 模型权重路径，供 SAM 3 服务使用。
- `SAM3_DEVICE`：SAM 3 推理设备，通常是 `cuda`。
- `SKIP_SAM3`：是否跳过 SAM 3。没有部署 SAM 3 服务时建议设为 `true`，后端会直接使用 Seedance 生成的 mp4。
- `ADMIN_SECRET`：管理员接口密钥，用于创建和查看兑换码。
- `PORT`：后端端口，默认 `8765`。
- `HOST`：后端监听地址，默认 `127.0.0.1`。

## 4. 当前模型清单

项目当前会调用这些模型或服务：

| 类型 | 默认值 | 用途 | 是否可在 `.env` 覆盖 |
|---|---|---|---|
| Vision | `doubao-1-5-vision-pro-32k-250115` | 识别上传照片主体，输出 `pet` / `child` / `character` 和英文描述 | 是，配置 `VISION_MODEL` |
| Seedream | `doubao-seedream-5-0-260128` | 根据用户照片生成宠物基准图 `images/base.png` | 是，配置 `SEEDREAM_MODEL` |
| Seedance | `doubao-seedance-2-0-fast-260128` | 根据基准图生成四种状态视频 | 是，配置 `SEEDANCE_MODEL` |
| Meta SAM 3 | 自部署服务，不走火山方舟 | 根据视频和关键词生成前景 mask | 是，配置 `SAM3_SERVICE_URL` |

不再使用这些扩展模型或服务：

- TTS：项目不做聊天和提醒，不需要 `TTS_ACCESS_KEY`、`TTS_APP_KEY`。
- Voice Clone：项目不做语音克隆，不需要 `VOICE_CLONE_API_KEY`。
- 小米/MIPIXGEN：项目已改为自部署 Meta SAM 3，不调用 `MIPIXGEN_API_KEY` 或 `sam3_prompt_seg`。

如果火山方舟继续返回 `ModelNotOpen`，说明当前账号没有开通对应模型。处理方式：

1. 去 Ark Console 开通模型。
2. 或者在 `.env` 里把对应模型变量改成账号已开通的 Model ID。
3. 修改 `.env` 后必须重启后端。

如果 Seedance 返回“reached the set inference limit / Safe Experience Mode”，说明账号达到了体验模式推理上限。处理方式：

1. 去 Ark Console 的模型开通页，调整或关闭 Safe Experience Mode。
2. 或等待额度恢复/切换到其他已开通的视频模型。
3. 开发阶段可以保留 `SEEDANCE_FALLBACK_STILL=true`，后端会用基准图生成静态 mp4，让桌宠流程继续跑通。

## 5. 启动 SAM 3 服务

本项目不直接内置 SAM 3 模型服务。你需要单独启动一个自部署 Meta SAM 3 HTTP 服务，后端会通过 `SAM3_SERVICE_URL` 调用它。

Win10 + RTX 4090 的完整部署说明和示例服务代码见：

```text
sam3-service/README.md
sam3-service/server.py
```

如果你还没有 SAM 3 服务，可以先在 `.env` 里设置：

```text
SKIP_SAM3=true
```

这样生成流程会跳过透明抠图阶段，直接使用 Seedance 生成的普通 `mp4` 视频。桌宠仍然可以播放，只是背景不会透明。

### 5.1 服务要求

SAM 3 服务需要提供：

```http
POST /segment-video
```

请求体：

```json
{
  "videoPath": "E:/desktop-pet/wangxinyu-pet/backend-ts/pets/abc123xy/videos/eating.mp4",
  "prompts": ["cat", "bowl", "food"],
  "state": "eating"
}
```

响应体：

```json
{
  "ok": true,
  "maskPath": "E:/desktop-pet/wangxinyu-pet/backend-ts/pets/abc123xy/masks/eating_mask.mp4"
}
```

也可以返回 `maskUrl`：

```json
{
  "ok": true,
  "maskUrl": "http://127.0.0.1:9000/files/eating_mask.mp4"
}
```

后端拿到 mask 后，会用 `ffmpeg` 将原始 `mp4` 和 mask 合成为带 alpha 通道的 `webm`。

### 5.2 启动示例

如果你的 SAM 3 服务目录里有类似 `server.py` 的入口，可以这样启动：

```bash
cd path/to/your-sam3-service
python server.py --host 127.0.0.1 --port 9000 --model-path /path/to/sam3/checkpoint --device cuda
```

如果你的服务使用环境变量：

```bash
cd path/to/your-sam3-service
set SAM3_MODEL_PATH=/path/to/sam3/checkpoint
set SAM3_DEVICE=cuda
python server.py --host 127.0.0.1 --port 9000
```

启动后确认服务可用：

```bash
curl http://127.0.0.1:9000/health
```

如果你的 SAM 3 服务没有 `/health`，至少要确保 `/segment-video` 能被后端访问。

### 5.3 ffmpeg 要求

透明视频合成依赖 `ffmpeg`，需要确保命令行能直接执行：

```bash
ffmpeg -version
```

如果执行失败，需要先安装 ffmpeg 并加入系统 PATH。

## 6. 启动后端

后端负责：

- 管理兑换码。
- 校验兑换码并创建宠物。
- 接收照片上传。
- 调用 Vision、Seedream、Seedance。
- 调用自部署 SAM 3 服务生成 mask。
- 调用 ffmpeg 生成透明 WebM。
- 提供资源接口和 WebSocket 进度推送。

启动：

```bash
npm run backend:dev
```

后端默认地址：

```text
http://127.0.0.1:8765
```

健康检查：

```bash
curl http://127.0.0.1:8765/api/health
```

正常返回会包含当前后端实际使用的模型 ID：

```json
{
  "ok": true,
  "models": {
    "vision": "doubao-1-5-vision-pro-32k-250115",
    "seedream": "doubao-seedream-5-0-260128",
    "seedance": "doubao-seedance-2-0-fast-260128",
    "seedanceFallbackStill": true
  }
}
```

## 7. 创建兑换码

启动后端后，创建兑换码：

```bash
curl -X POST http://127.0.0.1:8765/api/admin/codes ^
  -H "Authorization: Bearer change-me" ^
  -H "Content-Type: application/json" ^
  -d "{\"count\": 10}"
```

其中 `change-me` 要替换成 `.env` 里的 `ADMIN_SECRET`。

查看兑换码：

```bash
curl http://127.0.0.1:8765/api/admin/codes ^
  -H "Authorization: Bearer change-me"
```

返回示例：

```json
{
  "ABCD2345": {
    "createdAt": "2026-06-03T10:00:00.000Z",
    "usedBy": null,
    "usedAt": null
  }
}
```

## 8. 启动前端

前端负责：

- 兑换码页面。
- 上传页面。
- 生成进度页面。
- 浏览器模式下的宠物预览页面。

启动：

```bash
npm run dev
```

前端默认地址：

```text
http://localhost:5173
```

浏览器打开后，输入兑换码，上传照片即可开始生成。

## 9. 启动 Electron 桌面应用

Electron 负责：

- 设置窗口：兑换码、上传、进度。
- 透明宠物窗口：桌面悬浮展示。
- 托盘菜单：显示/隐藏、重新上传、退出。
- 右键菜单：放大、缩小、重新上传、退出。

开发模式启动：

```bash
npm run electron:dev
```

这个命令会：

1. 编译 Electron 代码。
2. 启动 Vite 前端。
3. 等待 `http://localhost:5173` 可用。
4. 打开 Electron。

注意：Electron 启动时会自动尝试启动后端 `backend-ts/server.ts`。如果你已经手动启动了后端，Electron 会复用已有的 `127.0.0.1:8765` 服务。

## 10. 推荐开发启动顺序

建议按这个顺序启动：

1. 启动 SAM 3 服务。
2. 启动后端：

```bash
npm run backend:dev
```

3. 创建兑换码。
4. 启动 Electron：

```bash
npm run electron:dev
```

如果只调前端页面，不需要桌面透明窗口，可以启动：

```bash
npm run dev
```

然后访问：

```text
http://localhost:5173
```

## 11. 构建

构建前端、后端类型和 Electron：

```bash
npm run build
```

打包 Electron：

```bash
npm run electron:build
```

## 12. 常见问题

### 12.1 生成卡在透明视频阶段

检查：

- `SAM3_SERVICE_URL` 是否正确。
- SAM 3 服务是否已启动。
- `/segment-video` 接口是否能返回 `maskPath` 或 `maskUrl`。
- `ffmpeg` 是否能在命令行直接执行。

如果某个状态的 SAM 3 抠图失败，后端会回退到普通 `mp4`，不会中断整个宠物生成。

### 12.2 兑换码接口返回 401

检查请求头：

```text
Authorization: Bearer <ADMIN_SECRET>
```

`<ADMIN_SECRET>` 必须和 `.env` 中配置一致。

### 12.3 Electron 打不开宠物窗口

检查：

- 生成是否完成。
- `/api/pets/:petId/manifest` 是否能返回 manifest。
- `matted/*.webm` 或 `videos/*.mp4` 是否存在。

### 12.4 后端没有读取 `.env`

后端会自动读取项目根目录的 `.env`。请确认 `.env` 位于：

```text
wangxinyu-pet/.env
```
