import { useState } from 'react';

interface RedeemPageProps {
  backendUrl: string;
  lastPetId: string | null;
  onSuccess: (petId: string) => void;
  onOpenLast: () => void;
}

export default function RedeemPage({ backendUrl, lastPetId, onSuccess, onOpenLast }: RedeemPageProps) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) {
      setError('请输入兑换码');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${backendUrl}/api/redeem`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: trimmed, name: name.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '兑换失败');
      onSuccess(data.petId);
    } catch (err: any) {
      setError(err.message || '兑换失败');
      setLoading(false);
    }
  };

  return (
    <main className="setup-shell">
      <section className="panel">
        <div className="brand-mark">DP</div>
        <h1>输入兑换码</h1>
        <p className="muted">兑换后上传照片，生成你的桌面陪伴宠物。</p>

        <label className="field">
          <span>兑换码</span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            placeholder="ABCD2345"
            maxLength={8}
            autoFocus
          />
        </label>

        <label className="field">
          <span>宠物名称</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="给宠物起个名字（可选）"
          />
        </label>

        {error && <div className="error">{error}</div>}

        <button className="primary" onClick={submit} disabled={loading || !code.trim()}>
          {loading ? '校验中...' : '确认兑换'}
        </button>

        {lastPetId && (
          <button className="secondary" onClick={onOpenLast}>
            打开上次宠物
          </button>
        )}
      </section>
    </main>
  );
}
