import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface PetRendererProps {
  backendUrl: string;
  petId: string;
  transparent?: boolean;
}

type PetState = 'sitting' | 'sleeping' | 'eating' | 'moving';

const STATES: PetState[] = ['sitting', 'sleeping', 'eating', 'moving'];

export default function PetRenderer({ backendUrl, petId, transparent = false }: PetRendererProps) {
  const [manifest, setManifest] = useState<any>(null);
  const [currentState, setCurrentState] = useState<PetState>('sitting');
  const [videoUrls, setVideoUrls] = useState<Record<string, string>>({});
  const [baseImageUrl, setBaseImageUrl] = useState('');
  const [loadedStates, setLoadedStates] = useState<Set<string>>(new Set(['sitting']));
  const [error, setError] = useState('');
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});

  const cacheBust = useMemo(() => `v=${Date.now()}`, [petId]);

  useEffect(() => {
    setManifest(null);
    setError('');
    setVideoUrls({});
    setBaseImageUrl('');
    fetch(`${backendUrl}/api/pets/${petId}/manifest`)
      .then((res) => {
        if (!res.ok) throw new Error('Manifest not found');
        return res.json();
      })
      .then((data) => {
        setManifest(data);
        const urls: Record<string, string> = {};
        for (const state of STATES) {
          const matted = data?.videos?.matted?.[state] || '';
          const idle = data?.videos?.idle?.[state] || '';
          if (matted && String(matted).endsWith('.webm')) {
            urls[state] = `${backendUrl}/api/pets/${petId}/assets/matted/${state}.webm?${cacheBust}`;
          } else if (matted && String(matted).endsWith('.mp4')) {
            urls[state] = `${backendUrl}/api/pets/${petId}/assets/videos/${state}.mp4?${cacheBust}`;
          } else if (idle) {
            urls[state] = `${backendUrl}/api/pets/${petId}/assets/videos/${state}.mp4?${cacheBust}`;
          }
        }
        setVideoUrls(urls);
        if (data?.base_image) {
          setBaseImageUrl(`${backendUrl}/api/pets/${petId}/assets/images/base.png?${cacheBust}`);
        }
      })
      .catch(() => setError('加载宠物失败'));
  }, [backendUrl, petId, cacheBust]);

  useEffect(() => {
    if (!manifest) return;
    const timer = setTimeout(() => setLoadedStates(new Set(STATES)), 1200);
    return () => clearTimeout(timer);
  }, [manifest]);

  useEffect(() => {
    const timer = setInterval(() => {
      const candidates = STATES.filter((state) => videoUrls[state] && state !== currentState);
      if (candidates.length === 0) return;
      setCurrentState(candidates[Math.floor(Math.random() * candidates.length)]);
    }, 9000 + Math.random() * 5000);
    return () => clearInterval(timer);
  }, [currentState, videoUrls]);

  useEffect(() => {
    setLoadedStates((prev) => {
      if (prev.has(currentState)) return prev;
      const next = new Set(prev);
      next.add(currentState);
      return next;
    });
  }, [currentState]);

  useEffect(() => {
    for (const state of STATES) {
      const video = videoRefs.current[state];
      if (!video) continue;
      if (state === currentState) {
        video.currentTime = 0;
        video.play().catch(() => {});
      } else {
        video.pause();
      }
    }
  }, [currentState, loadedStates]);

  const setVideoRef = useCallback((state: PetState) => (element: HTMLVideoElement | null) => {
    videoRefs.current[state] = element;
  }, []);

  if (error) {
    return (
      <div className={transparent ? 'pet-stage transparent' : 'pet-stage'}>
        <div className="pet-message error-text">{error}</div>
      </div>
    );
  }

  if (!manifest) {
    return (
      <div className={transparent ? 'pet-stage transparent' : 'pet-stage'}>
        <div className="pet-message">加载中...</div>
      </div>
    );
  }

  if (Object.keys(videoUrls).length === 0 && baseImageUrl) {
    return (
      <div className={transparent ? 'pet-stage transparent' : 'pet-stage'}>
        <img className="pet-base-image" src={baseImageUrl} alt="桌面宠物" />
      </div>
    );
  }

  return (
    <div className={transparent ? 'pet-stage transparent' : 'pet-stage'}>
      <div className="video-stack">
        {STATES.map((state) => {
          const url = videoUrls[state];
          if (!url || !loadedStates.has(state)) return null;
          const active = state === currentState;
          return (
            <video
              key={state}
              ref={setVideoRef(state)}
              src={url}
              autoPlay={active}
              loop
              muted
              playsInline
              preload="auto"
              style={{
                opacity: active ? 1 : 0,
                zIndex: active ? 2 : 1,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
