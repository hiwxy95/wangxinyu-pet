/// <reference types="vite/client" />

interface Window {
  electronAPI?: {
    moveWindowBy: (dx: number, dy: number) => void;
    resizeWindow: (width: number, height: number) => void;
    zoomPet: (delta: number) => void;
    showPetWindow: (petId?: string) => void;
    closeSetupWindow: () => void;
    getBackendUrl: () => Promise<string>;
    getLastPetId: () => Promise<string | null>;
  };
}
