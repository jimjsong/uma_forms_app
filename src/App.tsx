import { useEffect } from 'react';
import { Scene } from './components/canvas/Scene';
import { Header } from './components/ui/Header';
import { CameraToolbar } from './components/ui/CameraToolbar';
import { StepInfoCard } from './components/ui/StepInfoCard';
import { PlayerControls } from './components/ui/PlayerControls';
import { EditorPanel } from './components/ui/EditorPanel';
import { EditModeToggle } from './components/ui/EditModeToggle';
import { usePlayerStore } from './store/usePlayerStore';
import { useEditorStore } from './store/useEditorStore';

export function App() {
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextStep = usePlayerStore((s) => s.nextStep);
  const prevStep = usePlayerStore((s) => s.prevStep);
  const toggleMirror = usePlayerStore((s) => s.toggleMirror);
  const toggleLoop = usePlayerStore((s) => s.toggleLoop);
  const toggleMode = useEditorStore((s) => s.toggleMode);

  // Global keyboard shortcuts for hands-free martial arts training
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is typing in an input
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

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
      } else if (e.key.toLowerCase() === 'e') {
        e.preventDefault();
        toggleMode();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePlay, nextStep, prevStep, toggleMirror, toggleLoop, toggleMode]);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 font-sans select-none touch-none">
      {/* Top Header Bar */}
      <Header />

      {/* 3D Interactive Canvas Scene */}
      <main className="w-full h-full">
        <Scene />
      </main>

      {/* Camera Presets & Mirror Toolbar (Right) */}
      <CameraToolbar />

      {/* Pose Editor Panel (right, Edit Mode only) */}
      <EditorPanel />

      {/* Edit Mode toggle (bottom-right, above playback bar) */}
      <EditModeToggle />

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
