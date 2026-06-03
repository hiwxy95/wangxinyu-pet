import { useRef, useState } from 'react';

interface SetupPageProps {
  backendUrl: string;
  petId: string;
  onStartGeneration: () => void;
  onBack: () => void;
}

export default function SetupPage({ backendUrl, petId, onStartGeneration, onBack }: SetupPageProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const selectPhoto = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setPhoto(file);
    setPreview(URL.createObjectURL(file));
    setError('');
  };

  const submit = async () => {
    if (!photo) {
      setError('请选择照片');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('photo', photo);
      const res = await fetch(`${backendUrl}/api/pets/${petId}/generate`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '生成启动失败');
      onStartGeneration();
    } catch (err: any) {
      setError(err.message || '生成启动失败');
      setLoading(false);
    }
  };

  return (
    <main className="setup-shell">
      <section className="panel">
        <h1>Desktop Pet</h1>
        <p className="muted">上传照片，生成你的桌面陪伴宠物。</p>

        <button
          className={`upload-box ${preview ? 'has-preview' : ''}`}
          onClick={() => fileRef.current?.click()}
          type="button"
        >
          {preview ? (
            <img src={preview} alt="上传预览" />
          ) : (
            <span>
              <b>+</b>
              点击上传照片
            </span>
          )}
        </button>
        <input ref={fileRef} type="file" accept="image/*" onChange={selectPhoto} hidden />

        {error && <div className="error">{error}</div>}

        <button className="primary" onClick={submit} disabled={loading || !photo}>
          {loading ? '启动中...' : '生成桌面宠物'}
        </button>
        <button className="secondary" onClick={onBack} disabled={loading}>
          返回兑换
        </button>
      </section>
    </main>
  );
}
