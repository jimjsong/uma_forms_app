import { Suspense, useEffect } from 'react';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';

const WALL_WIDTH = 10;
const WALL_HEIGHT = 5.2;
const WALL_Z = -5.0;

// Aspect ratio of public/images/uma-dojo-wall.png (886 x 1200)
const MURAL_HEIGHT = 4.4;
const MURAL_WIDTH = MURAL_HEIGHT * (886 / 1200);

const WallMural = () => {
  const texture = useTexture('/images/uma-dojo-wall.png');

  useEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
  }, [texture]);

  return (
    <mesh position={[0, 2.34, WALL_Z + 0.03]}>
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
 * 3D Dojang back wall anchored to the rear edge of the 10 m mat (z = -5),
 * displaying the Universal Martial Arts homepage watermark emblem.
 * Uses front-face rendering so orbiting behind the wall never occludes the student.
 */
export const DojoBackWall = () => {
  return (
    <group>
      {/* Matte dark-slate dojo wall surface */}
      <mesh position={[0, WALL_HEIGHT / 2 - 0.01, WALL_Z]} receiveShadow>
        <planeGeometry args={[WALL_WIDTH, WALL_HEIGHT]} />
        <meshStandardMaterial
          color="#0f172a"
          roughness={0.92}
          metalness={0.05}
        />
      </mesh>

      {/* Baseboard trim flush with the floor mat */}
      <mesh position={[0, 0.03, WALL_Z + 0.02]}>
        <planeGeometry args={[WALL_WIDTH, 0.08]} />
        <meshStandardMaterial color="#334155" roughness={0.7} metalness={0.15} />
      </mesh>

      {/* Top wall molding trim */}
      <mesh position={[0, WALL_HEIGHT - 0.04, WALL_Z + 0.02]}>
        <planeGeometry args={[WALL_WIDTH, 0.06]} />
        <meshStandardMaterial color="#1e293b" roughness={0.8} metalness={0.1} />
      </mesh>

      {/* Universal Martial Arts translucent homepage watermark */}
      <Suspense fallback={null}>
        <WallMural />
      </Suspense>
    </group>
  );
};
