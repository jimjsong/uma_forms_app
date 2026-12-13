import { useEffect, useState } from 'react';
import { Scene } from './components/canvas/Scene';
import { Header } from './components/ui/Header';
import { CameraToolbar } from './components/ui/CameraToolbar';
import { StepInfoCard } from './components/ui/StepInfoCard';
import { PlayerControls } from './components/ui/PlayerControls';
import { VoiceCoach } from './components/ui/VoiceCoach';
import { CharacterAudit } from './components/debug/CharacterAudit';
import { PoseEditor } from './components/editor/PoseEditor';
import { usePlayerStore } from './store/usePlayerStore';

export type AppViewMode = 'student' | 'audit' | 'editor';

export function App() {
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextStep = usePlayerStore((s) => s.nextStep);
  const prevStep = usePlayerStore((s) => s.prevStep);
  const toggleMirror = usePlayerStore((s) => s.toggleMirror);
  const toggleLoop = usePlayerStore((s) => s.toggleLoop);
  const toggleVoiceCoach = usePlayerStore((s) => s.toggleVoiceCoach);

  const [viewMode, setViewMode] = useState<AppViewMode>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const mode = params.get('mode');
      if (mode === 'audit' || params.get('audit') === 'true') return 'audit';
      if (mode === 'editor' || params.get('editor') === 'true') return 'editor';
    }
    return 'student';
  });

  const handleSetViewMode = (mode: AppViewMode) => {
    setViewMode(mode);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (mode === 'student') {
        url.searchParams.delete('mode');
        url.searchParams.delete('audit');
        url.searchParams.delete('editor');
      } else {
        url.searchParams.set('mode', mode);
      }
      window.history.replaceState({}, '', url.toString());
    }
  };

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is typing in an input, textarea, or select
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      // Shift+D toggles Character Audit mode
      if (e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleSetViewMode(viewMode === 'audit' ? 'student' : 'audit');
        return;
      }

      // Shift+E toggles Pose Authoring Editor mode
      if (e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        handleSetViewMode(viewMode === 'editor' ? 'student' : 'editor');
        return;
      }

      if (viewMode !== 'student') return;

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
      } else if (e.key.toLowerCase() === 'v') {
        e.preventDefault();
        toggleVoiceCoach();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePlay, nextStep, prevStep, toggleMirror, toggleLoop, toggleVoiceCoach, viewMode]);

  if (viewMode === 'audit') {
    return <CharacterAudit onExit={() => handleSetViewMode('student')} />;
  }

  if (viewMode === 'editor') {
    return <PoseEditor onExit={() => handleSetViewMode('student')} />;
  }

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 font-sans select-none flex flex-col">
      {/* Top Header Bar */}
      <Header
        onOpenAudit={() => handleSetViewMode('audit')}
        onOpenEditor={() => handleSetViewMode('editor')}
      />

      {/* 3D Interactive Canvas Scene (Reserved Viewport Above Controls) */}
      <main className="flex-1 w-full relative min-h-0 pt-14 sm:pt-16 pb-2">
        <Scene />
      </main>

      {/* Camera Presets & Mirror Toolbar (Right) */}
      <CameraToolbar />

      {/* Educational Step Info Card (Left) */}
      <StepInfoCard />

      {/* Bottom Video-like Playback Bar (In Flow) */}
      <div className="relative z-30 px-4 pb-3 w-full max-w-3xl mx-auto">
        <PlayerControls />
      </div>

      {/* Optional Web Speech Voice Synthesis Coach (Off by Default) */}
      <VoiceCoach />
    </div>
  );
}

export default App;


