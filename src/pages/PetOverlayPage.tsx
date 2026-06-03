import { useEffect } from 'react';
import PetRenderer from '../components/PetRenderer';

interface PetOverlayPageProps {
  backendUrl: string;
  petId: string;
  transparent?: boolean;
  onReupload?: () => void;
}

export default function PetOverlayPage({ backendUrl, petId, transparent = false, onReupload }: PetOverlayPageProps) {
  useEffect(() => {
    if (!transparent) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      window.electronAPI?.zoomPet(event.deltaY < 0 ? 20 : -20);
    };
    window.addEventListener('wheel', handleWheel, { passive: false });
    return () => window.removeEventListener('wheel', handleWheel);
  }, [transparent]);

  if (transparent) {
    return (
      <div className="overlay-root">
        <PetRenderer backendUrl={backendUrl} petId={petId} transparent />
      </div>
    );
  }

  return (
    <main className="browser-pet-page">
      <PetRenderer backendUrl={backendUrl} petId={petId} />
      {onReupload && (
        <button className="floating-reupload" onClick={onReupload}>
          重新上传
        </button>
      )}
    </main>
  );
}
