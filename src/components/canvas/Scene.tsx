import { Canvas, useThree } from '@react-three/fiber';
import { ContactShadows } from '@react-three/drei';
import { useEffect } from 'react';
import { CameraController } from './CameraController';
import { DojoBackWall } from './DojoBackWall';
import { FloorMat } from './FloorMat';
import { MartialArtist } from './MartialArtist';

/**
 * Dev-only bridge: exposes the live scene graph as `window.__umaScene` so rig pose
 * bugs can be measured with exact world-space joint positions in the console,
 * instead of being eyeballed from renders. Compiled out of production builds.
 */
const RigDebugBridge = () => {
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __umaScene?: unknown }).__umaScene = scene;
  }, [scene]);
  return null;
};

export const Scene = () => {
  return (
    <div className="w-full h-full relative cursor-grab active:cursor-grabbing">
      <Canvas
        shadows
        camera={{ position: [0, 1.4, 3.4], fov: 45 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        {/* Studio Lighting Setup for Realistic Fabric & Character Shading */}
        <ambientLight intensity={0.9} />
        <hemisphereLight intensity={0.6} color="#ffffff" groundColor="#1e293b" />
        
        {/* Main Key Light (Front-Right) with Crisp Shadows */}
        <directionalLight
          position={[4, 6, 4]}
          intensity={1.2}
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-near={0.5}
          shadow-camera-far={15}
          shadow-camera-left={-3}
          shadow-camera-right={3}
          shadow-camera-top={3}
          shadow-camera-bottom={-3}
          shadow-bias={-0.0001}
        />
        {/* Fill Light (Front-Left) for balanced exposure when turning */}
        <directionalLight position={[-4, 5, 4]} intensity={1.1} color="#f8fafc" />

        {/* Rim Back Light for Distinct Silhouette Definition */}
        <directionalLight position={[-3, 4, -3.5]} intensity={0.9} color="#bae6fd" />

        {/* Rear Fill Light */}
        <directionalLight position={[3, 3, -3]} intensity={0.6} color="#fef08a" />

        {/* Camera Controller & Orbit Limits */}
        <CameraController />

        {/* Dev-only rig inspection bridge */}
        <RigDebugBridge />

        {/* Dojang Mat & Footprint Vectors */}
        <FloorMat />

        {/* Dojang Back Wall with UMA Watermark */}
        <DojoBackWall />

        {/* 3D Animated Taekwondo Practitioner */}
        <MartialArtist />

        {/* Realistic Ground Contact Shadow */}
        <ContactShadows
          position={[0, 0.005, 0]}
          opacity={0.65}
          scale={6}
          blur={2.0}
          far={3}
          resolution={512}
          color="#020617"
        />
      </Canvas>
    </div>
  );
};
