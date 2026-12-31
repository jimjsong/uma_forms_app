import { Suspense, useEffect, useMemo } from 'react';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';

export const UMA_SCHOOL_URL = 'https://www.uma-musado.com/';

const WALL_WIDTH = 10;
const WALL_HEIGHT = 5.2;
const BACK_WALL_Z = -5.0;
const OPPOSITE_WALL_Z = 5.0;

// Aspect ratio of public/images/uma-dojo-wall.png (886 x 1200)
const MURAL_HEIGHT = 4.4;
const MURAL_WIDTH = MURAL_HEIGHT * (886 / 1200);

const WallMural = () => {
  const texture = useTexture(`${import.meta.env.BASE_URL}images/uma-dojo-wall.png`);

  useEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
  }, [texture]);

  return (
    <mesh position={[0, 2.34, BACK_WALL_Z + 0.03]}>
      <planeGeometry args={[MURAL_WIDTH, MURAL_HEIGHT]} />
      <meshBasicMaterial
        map={texture}
        transparent
        opacity={0.42}
        depthWrite={false}
      />
    </mesh>
  );
};

/**
 * Large translucent watermark banner for the opposite dojang wall (z = +5),
 * displaying the Universal Martial Arts website URL in matching slate-200 styling.
 */
const OppositeWallUrlBanner = () => {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 640;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Subtle eyebrow label above the big URL
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 66px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText('UNIVERSAL MARTIAL ARTS', canvas.width / 2, 185);

      // Decorative subtle divider line
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(canvas.width / 2 - 420, 255);
      ctx.lineTo(canvas.width / 2 + 420, 255);
      ctx.stroke();

      // Big translucent URL watermark
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '800 138px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText('WWW.UMA-MUSADO.COM', canvas.width / 2, 380);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }, []);

  useEffect(() => {
    return () => texture.dispose();
  }, [texture]);

  const handleOpenSite = () => {
    window.open(UMA_SCHOOL_URL, '_blank', 'noopener,noreferrer');
  };

  return (
    <mesh
      position={[0, 2.55, OPPOSITE_WALL_Z - 0.03]}
      rotation={[0, Math.PI, 0]}
      onClick={handleOpenSite}
      onPointerOver={() => {
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = '';
      }}
    >
      <planeGeometry args={[8.6, 2.7]} />
      <meshBasicMaterial
        map={texture}
        transparent
        opacity={0.42}
        depthWrite={false}
      />
    </mesh>
  );
};

/**
 * 3D Dojang back wall (z = -5) with the UMA homepage watermark emblem and the
 * opposite wall (z = +5) with the large translucent WWW.UMA-MUSADO.COM banner.
 * Both walls use front-face rendering so orbiting behind either wall never
 * occludes the practitioner.
 */
export const DojoBackWall = () => {
  return (
    <group>
      {/* Rear Dojang Wall (z = -5, facing +Z into the mat) */}
      <mesh position={[0, WALL_HEIGHT / 2 - 0.01, BACK_WALL_Z]} receiveShadow>
        <planeGeometry args={[WALL_WIDTH, WALL_HEIGHT]} />
        <meshStandardMaterial
          color="#0f172a"
          roughness={0.92}
          metalness={0.05}
        />
      </mesh>
      <mesh position={[0, 0.03, BACK_WALL_Z + 0.02]}>
        <planeGeometry args={[WALL_WIDTH, 0.08]} />
        <meshStandardMaterial color="#334155" roughness={0.7} metalness={0.15} />
      </mesh>
      <mesh position={[0, WALL_HEIGHT - 0.04, BACK_WALL_Z + 0.02]}>
        <planeGeometry args={[WALL_WIDTH, 0.06]} />
        <meshStandardMaterial color="#1e293b" roughness={0.8} metalness={0.1} />
      </mesh>
      <Suspense fallback={null}>
        <WallMural />
      </Suspense>

      {/* Opposite Dojang Wall (z = +5, facing -Z into the mat) */}
      <mesh
        position={[0, WALL_HEIGHT / 2 - 0.01, OPPOSITE_WALL_Z]}
        rotation={[0, Math.PI, 0]}
        receiveShadow
      >
        <planeGeometry args={[WALL_WIDTH, WALL_HEIGHT]} />
        <meshStandardMaterial
          color="#0f172a"
          roughness={0.92}
          metalness={0.05}
        />
      </mesh>
      <mesh position={[0, 0.03, OPPOSITE_WALL_Z - 0.02]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[WALL_WIDTH, 0.08]} />
        <meshStandardMaterial color="#334155" roughness={0.7} metalness={0.15} />
      </mesh>
      <mesh position={[0, WALL_HEIGHT - 0.04, OPPOSITE_WALL_Z - 0.02]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[WALL_WIDTH, 0.06]} />
        <meshStandardMaterial color="#1e293b" roughness={0.8} metalness={0.1} />
      </mesh>
      <OppositeWallUrlBanner />
    </group>
  );
};
