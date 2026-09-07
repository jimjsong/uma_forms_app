import { useEffect, useState } from 'react';
import { Scene } from './components/canvas/Scene';
import { Header } from './components/ui/Header';
import { CameraToolbar } from './components/ui/CameraToolbar';
import { StepInfoCard } from './components/ui/StepInfoCard';
import { PlayerControls } from './components/ui/PlayerControls';
import { CharacterAudit } from './components/debug/CharacterAudit';
import { usePlayerStore } from './store/usePlayerStore';

export function App() {
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextStep = usePlayerStore((s) => s.nextStep);
  const prevStep = usePlayerStore((s) => s.prevStep);
  const toggleMirror = usePlayerStore((s) => s.toggleMirror);
  const toggleLoop = usePlayerStore((s) => s.toggleLoop);

  const [isAuditMode, setIsAuditMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('mode') === 'audit' || params.get('audit') === 'true';
    }
    return false;
  });

  const handleSetAuditMode = (enabled: boolean) => {
    setIsAuditMode(enabled);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (enabled) {
        url.searchParams.set('mode', 'audit');
      } else {
        url.searchParams.delete('mode');
        url.searchParams.delete('audit');
      }
      window.history.replaceState({}, '', url.toString());
    }
  };

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is typing in an input
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      // Shift+D toggles Character Audit mode
      if (e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleSetAuditMode(!isAuditMode);
        return;
      }

      if (isAuditMode) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        nextStep();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        prevStep();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMirror();
      } else if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        toggleLoop();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePlay, nextStep, prevStep, toggleMirror, toggleLoop, isAuditMode]);

  if (isAuditMode) {
    return <CharacterAudit onExit={() => handleSetAuditMode(false)} />;
  }

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 font-sans select-none touch-none">
      {/* Top Header Bar */}
      <Header onOpenAudit={() => handleSetAuditMode(true)} />

      {/* 3D Interactive Canvas Scene */}
      <main className="w-full h-full">
        <Scene />
      </main>

      {/* Camera Presets & Mirror Toolbar (Right) */}
      <CameraToolbar />

      {/* Educational Step Info Card (Left) */}
      <StepInfoCard />

      {/* Bottom Video-like Playback Bar */}
      <div className="absolute bottom-4 left-0 right-0 z-30 px-4">
        <PlayerControls />
      </div>
    </div>
  );
}

export default App;

