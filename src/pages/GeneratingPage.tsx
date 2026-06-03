import { useEffect, useMemo, useRef, useState } from 'react';

interface GeneratingPageProps {
  backendUrl: string;
  petId: string;
  onComplete: () => void;
  onRetry: () => void;
}

const STAGE_LABELS: Record<string, string> = {
  vision: '识别照片主体',
  seedream: '生成基准形象',
  seedance: '生成动作动画',
  matting: '生成透明视频',
  complete: '生成完成',
};

const STAGE_WEIGHTS: Record<string, [number, number]> = {
  vision: [0, 0.05],
  seedream: [0.05, 0.25],
  seedance: [0.25, 0.85],
  matting: [0.85, 0.95],
  complete: [0.95, 1],
};

export default function GeneratingPage({ backendUrl, petId, onComplete, onRetry }: GeneratingPageProps) {
  const [stage, setStage] = useState('vision');
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState('正在连接生成服务...');
  const [error, setError] = useState('');
  const wsRef = useRef<WebSocket | null>(null);

  const overallProgress = useMemo(() => {
    const [start, end] = STAGE_WEIGHTS[stage] || [0, 0];
    return Math.min(1, Math.max(0, start + (end - start) * progress));
  }, [stage, progress]);

  useEffect(() => {
    const wsUrl = backendUrl.replace(/^http/, 'ws') + '/ws';
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'subscribe', petId }));
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'progress') {
          setStage(data.stage || 'vision');
          setProgress(Number(data.progress) || 0);
          setMessage(data.message || '');
        } else if (data.type === 'ready') {
          setStage('complete');
          setProgress(1);
          setMessage('桌面宠物已准备好');
          setTimeout(onComplete, 900);
        } else if (data.type === 'error') {
          setError(data.message || '生成失败');
        } else if (data.type === 'status') {
          if (data.status === 'ready') onComplete();
          if (data.status === 'generating') {
            setStage(data.stage || 'vision');
            setProgress(Number(data.progress) || 0);
            setMessage(data.message || '');
          }
          if (data.status === 'error') setError(data.message || '生成失败');
        }
      } catch {
        // Ignore malformed messages.
      }
    };

    const ping = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping' }));
    }, 30000);

    return () => {
      clearInterval(ping);
      ws.close();
    };
  }, [backendUrl, petId, onComplete]);

  return (
    <main className="setup-shell">
      <section className="panel wide">
        <h1>正在创建桌面宠物</h1>
        <p className="muted">{STAGE_LABELS[stage] || '准备中'}</p>

        <div className="stage-row">
          {['vision', 'seedream', 'seedance', 'matting'].map((item) => (
            <div key={item} className={`stage-dot ${stage === item ? 'active' : ''} ${overallProgress >= STAGE_WEIGHTS[item][1] ? 'done' : ''}`}>
              <span />
              <small>{STAGE_LABELS[item]}</small>
            </div>
          ))}
        </div>

        <div className="progress-track">
          <div style={{ width: `${Math.max(overallProgress * 100, 2)}%` }} />
        </div>
        <strong className="percent">{Math.round(overallProgress * 100)}%</strong>
        <p className="muted compact">{message}</p>

        {error && (
          <>
            <div className="error">{error}</div>
            <button className="secondary" onClick={onRetry}>
              返回重新上传
            </button>
          </>
        )}
      </section>
    </main>
  );
}
