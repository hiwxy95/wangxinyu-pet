# Win10 + RTX 4090 局域网部署 SAM 3 服务

下面这份说明可以直接发给 4090 那台电脑的操作者。

## 0. 推荐方案

推荐用 **WSL2 Ubuntu** 部署，不建议直接在 Windows 原生 Python 里部署。

原因：

- SAM 3 官方依赖 Python 3.12+、PyTorch 2.7+、CUDA 12.6+。
- 深度学习依赖在 Linux/WSL2 下更稳定。
- Win10 + WSL2 可以正常调用 4090，只要 NVIDIA 驱动支持 WSL CUDA。

官方仓库：<https://github.com/facebookresearch/sam3>

## 1. Windows 侧准备

在 Windows PowerShell 里检查显卡：

```powershell
nvidia-smi
```

确认能看到 RTX 4090。

安装 WSL2 Ubuntu：

```powershell
wsl --install -d Ubuntu-22.04
```

如果已经装过 WSL，确认版本：

```powershell
wsl -l -v
```

Ubuntu 应该是 `VERSION 2`。

## 2. Ubuntu/WSL 里安装基础依赖

打开 Ubuntu 终端：

```bash
sudo apt update
sudo apt install -y git wget curl build-essential ffmpeg
```

确认 WSL 能看到显卡：

```bash
nvidia-smi
```

如果这里看不到 4090，需要更新 Windows NVIDIA 驱动。

## 3. 安装 Miniconda

```bash
cd ~
wget https://repo.anaconda.com/miniconda/Miniconda3-latest-Linux-x86_64.sh
bash Miniconda3-latest-Linux-x86_64.sh
source ~/.bashrc
```

创建环境：

```bash
conda create -n sam3 python=3.12 -y
conda activate sam3
```

## 4. 安装 PyTorch CUDA 版

按 SAM 3 官方说明安装 CUDA wheel：

```bash
pip install torch==2.10.0 torchvision --index-url https://download.pytorch.org/whl/cu128
```

验证：

```bash
python - <<'PY'
import torch
print(torch.__version__)
print(torch.cuda.is_available())
print(torch.cuda.get_device_name(0))
PY
```

应该看到 `True` 和 RTX 4090。

如果 `torch==2.10.0` 安装失败，说明当时 pip 源还没有这个 wheel，可先试：

```bash
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu128
```

## 5. 安装 SAM 3

```bash
cd ~
git clone https://github.com/facebookresearch/sam3.git
cd sam3
pip install -e .
```

安装 Hugging Face 工具并登录：

```bash
pip install huggingface_hub
hf auth login
```

注意：需要在 Hugging Face 申请 SAM 3 模型访问权限，否则 checkpoint 无法下载。

## 6. 部署本项目的 SAM 3 HTTP 服务

把 `wangxinyu-pet/sam3-service` 这个目录复制到 4090 电脑，比如放到：

```text
E:\desktop-pet\wangxinyu-pet\sam3-service
```

在 WSL 里进入该目录：

```bash
cd /mnt/e/desktop-pet/wangxinyu-pet/sam3-service
conda activate sam3
pip install -r requirements.txt
```

启动服务：

```bash
PUBLIC_BASE_URL=http://127.0.0.1:9000 python server.py --host 0.0.0.0 --port 9000
```

健康检查：

```bash
curl http://127.0.0.1:9000/health
```

正常返回里应该有：

```json
{
  "ok": true,
  "cuda": true,
  "device": "NVIDIA GeForce RTX 4090"
}
```

## 7. 让局域网其它电脑访问

Win10 的 WSL2 默认是 NAT，局域网访问通常需要做端口转发。

先在 WSL 里查 WSL IP：

```bash
hostname -I
```

假设输出里第一个 IP 是：

```text
172.28.100.50
```

在 Windows 管理员 PowerShell 里执行：

```powershell
netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=9000 connectaddress=172.28.100.50 connectport=9000
netsh advfirewall firewall add rule name="SAM3 9000" dir=in action=allow protocol=TCP localport=9000
```

查看 4090 Windows 的局域网 IP：

```powershell
ipconfig
```

假设是：

```text
192.168.1.20
```

在其它电脑测试：

```bash
curl http://192.168.1.20:9000/health
```

如果能返回 JSON，说明局域网 SAM 3 服务可用。

## 8. 配置 Wangxinyu Pet

在运行 `wangxinyu-pet` 后端的电脑上，修改：

```text
wangxinyu-pet/.env
```

如果后端也在 4090 这台电脑上：

```text
SAM3_SERVICE_URL=http://127.0.0.1:9000
SKIP_SAM3=false
```

如果后端在另一台局域网电脑上：

```text
SAM3_SERVICE_URL=http://192.168.1.20:9000
SKIP_SAM3=false
```

改完 `.env` 后重启后端：

```powershell
cd E:\desktop-pet\wangxinyu-pet
npm run backend:dev
```

检查：

```powershell
curl.exe http://127.0.0.1:8765/api/health
```

确认：

```json
"skipSam3": false
```

## 9. 路径注意事项

当前 Wangxinyu Pet 后端传给 SAM 3 服务的是 `videoPath`。

最稳妥的方式：

- Wangxinyu Pet 后端和 SAM 3 服务都跑在 4090 电脑上。
- 视频路径类似 `E:\desktop-pet\...`。
- SAM 3 服务会自动把它转换为 WSL 路径 `/mnt/e/desktop-pet/...`。

如果后端和 SAM 3 服务不在同一台机器，SAM 3 服务可能读不到后端本机的 `videoPath`。这种情况下建议：

- 要么把后端也迁到 4090 电脑；
- 要么后续把后端改成“上传视频文件给 SAM 3 服务”的模式。

## 10. 常见问题

### `/health` 里 `ok=false`

看 `importError`，通常是 SAM 3 没装好、Hugging Face 权限没开、或者 PyTorch/CUDA 不匹配。

### WSL 里 `torch.cuda.is_available()` 是 false

更新 Windows NVIDIA 驱动，确认 WSL 里能运行：

```bash
nvidia-smi
```

### 其它电脑访问不了 9000

检查：

- Windows 防火墙是否放行 9000。
- `netsh interface portproxy show all` 是否存在转发规则。
- WSL IP 是否变了。WSL IP 变了要重新执行 portproxy。

### SAM 3 服务返回找不到视频

确认后端和 SAM 3 服务是否在同一台机器，或者 Windows 路径是否能转换成 WSL 路径。
