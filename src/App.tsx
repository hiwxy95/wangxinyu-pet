import { useEffect, useMemo, useState } from 'react';
import RedeemPage from './pages/RedeemPage';
import SetupPage from './pages/SetupPage';
import GeneratingPage from './pages/GeneratingPage';
import PetOverlayPage from './pages/PetOverlayPage';

type Page = 'redeem' | 'setup' | 'generating' | 'pet';

function parseHash(): { page: Page; petId: string | null } {
  const hash = window.location.hash.replace('#/', '').replace('#', '').replace(/\/+$/, '');
  const petMatch = hash.match(/^pet\/([^/]+)(\/(.+))?$/);
  if (petMatch) {
    const petId = petMatch[1];
    const sub = petMatch[3];
    if (sub === 'setup') return { page: 'setup', petId };
    if (sub === 'generating') return { page: 'generating', petId };
    return { page: 'pet', petId };
  }
  return { page: 'redeem', petId: null };
}

function browserBackendUrl() {
  if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    return 'http://127.0.0.1:8765';
  }
  return `${window.location.protocol}//${window.location.host}`;
}

export default function App() {
  const initial = useMemo(parseHash, []);
  const [backendUrl, setBackendUrl] = useState(browserBackendUrl());
  const [page, setPage] = useState<Page>(initial.page);
  const [petId, setPetId] = useState<string | null>(initial.petId);
  const [lastPetId, setLastPetId] = useState<string | null>(null);
  const isElectron = !!window.electronAPI;
  const transparentPet = isElectron && page === 'pet';

  useEffect(() => {
    window.electronAPI?.getBackendUrl().then(setBackendUrl).catch(() => {});
    window.electronAPI?.getLastPetId().then(setLastPetId).catch(() => {});
  }, []);

  useEffect(() => {
    if (isElectron || lastPetId) return;
    fetch(`${backendUrl}/api/pets/last`)
      .then((r) => r.json())
      .then((data) => {
        if (data?.petId && data.status === 'ready') setLastPetId(data.petId);
      })
      .catch(() => {});
  }, [backendUrl, isElectron, lastPetId]);

  const navigate = (nextPage: Page, nextPetId?: string | null) => {
    const resolvedPetId = nextPetId !== undefined ? nextPetId : petId;
    if (nextPetId !== undefined) setPetId(nextPetId);
    setPage(nextPage);

    if (nextPage === 'redeem') window.location.hash = '#/';
    else if (resolvedPetId) {
      window.location.hash = nextPage === 'pet'
        ? `#/pet/${resolvedPetId}`
        : `#/pet/${resolvedPetId}/${nextPage}`;
    }
  };

  const openPet = (id: string | null = petId) => {
    if (!id) return;
    if (isElectron) {
      window.electronAPI?.showPetWindow(id);
      window.electronAPI?.closeSetupWindow();
    } else {
      navigate('pet', id);
    }
  };

  if (page === 'setup' && petId) {
    return (
      <SetupPage
        backendUrl={backendUrl}
        petId={petId}
        onStartGeneration={() => navigate('generating')}
        onBack={() => navigate('redeem')}
      />
    );
  }

  if (page === 'generating' && petId) {
    return (
      <GeneratingPage
        backendUrl={backendUrl}
        petId={petId}
        onComplete={() => openPet(petId)}
        onRetry={() => navigate('setup')}
      />
    );
  }

  if (page === 'pet' && petId) {
    return (
      <PetOverlayPage
        backendUrl={backendUrl}
        petId={petId}
        transparent={transparentPet}
        onReupload={() => navigate('setup')}
      />
    );
  }

  return (
    <RedeemPage
      backendUrl={backendUrl}
      lastPetId={lastPetId}
      onSuccess={(id) => navigate('setup', id)}
      onOpenLast={() => lastPetId && openPet(lastPetId)}
    />
  );
}
