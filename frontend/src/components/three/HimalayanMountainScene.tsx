import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Canvas, useFrame, useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import heroHimalayasImg from '../../assets/images/hero_imperial_himalayas_1797125546165.jpg';

export interface MountainPinTarget {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  camOffsetX: number;
}

// 3D world coordinates aligned directly with the Himalayan valley road, passes & monastery ridge
export const MOUNTAIN_ROUTE_PINS: MountainPinTarget[] = [
  {id: 'manali', name: 'Manali Valley', x: 0.45, y: -2.05, z: -7.4, camOffsetX: -0.2},
  {id: 'ladakh', name: 'Ladakh Pass', x: 1.55, y: -1.15, z: -9.4, camOffsetX: 0.35},
  {id: 'kashmir', name: 'Kashmir Ridge', x: -1.65, y: -1.3, z: -8.6, camOffsetX: -0.55},
  {id: 'jaipur', name: 'Monastery Overlook', x: 4.35, y: 0.25, z: -8.9, camOffsetX: 0.65},
];

// Pre-allocated vectors for zero per-frame garbage collection
const _lookTarget = new THREE.Vector3();

function createSoftMistTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const wisps = [
    {x: 256, y: 132, rx: 210, ry: 72, a: 0.34},
    {x: 150, y: 144, rx: 145, ry: 54, a: 0.24},
    {x: 365, y: 138, rx: 155, ry: 58, a: 0.24},
    {x: 245, y: 108, rx: 120, ry: 42, a: 0.2},
  ];

  wisps.forEach(({x, y, rx, ry, a}) => {
    const grad = ctx.createRadialGradient(x, y, 6, x, y, rx);
    grad.addColorStop(0, `rgba(242, 236, 224, ${a})`);
    grad.addColorStop(0.48, `rgba(229, 221, 206, ${a * 0.45})`);
    grad.addColorStop(1, 'rgba(38, 51, 65, 0)');
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSunriseAuraTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Warm controlled champagne-to-antique gold sunrise glow without harsh white overexposure
  const grad = ctx.createRadialGradient(256, 256, 10, 256, 256, 250);
  grad.addColorStop(0, 'rgba(237, 191, 113, 0.64)');
  grad.addColorStop(0.28, 'rgba(213, 165, 85, 0.34)');
  grad.addColorStop(0.6, 'rgba(192, 149, 79, 0.11)');
  grad.addColorStop(1, 'rgba(192, 149, 79, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPinGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(237, 191, 113, 0.92)');
  grad.addColorStop(0.32, 'rgba(213, 165, 85, 0.45)');
  grad.addColorStop(0.68, 'rgba(192, 149, 79, 0.12)');
  grad.addColorStop(1, 'rgba(192, 149, 79, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const ROUTE_PULSE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ROUTE_PULSE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    // Taper transparency softly at start and end of the valley route
    float edgeFade = smoothstep(0.0, 0.12, vUv.x) * (1.0 - smoothstep(0.88, 1.0, vUv.x));

    // Two gentle golden light pulses gliding along the winding mountain road
    float p1 = fract(vUv.x - uTime * 0.11);
    float pulse1 = exp(-pow((p1 - 0.5) * 14.0, 2.0));

    float p2 = fract(vUv.x - uTime * 0.11 + 0.5);
    float pulse2 = exp(-pow((p2 - 0.5) * 16.0, 2.0)) * 0.72;

    vec3 antiqueGold = vec3(0.753, 0.584, 0.310);   // #C0954F
    vec3 champagneGold = vec3(0.929, 0.749, 0.443); // #EDBF71
    vec3 sunCore = vec3(0.985, 0.915, 0.745);

    float intensity = clamp(pulse1 + pulse2, 0.0, 1.0);
    vec3 color = mix(antiqueGold, champagneGold, 0.55 + 0.45 * intensity);
    color = mix(color, sunCore, intensity * 0.55);

    float alpha = edgeFade * (0.48 + 0.52 * intensity);
    gl_FragColor = vec4(color, alpha);
  }
`;

function HimalayanParallaxWorld({
  reducedMotion,
  isCompactViewport,
  pointerRef,
  scrollRef,
  activeDestinationId,
  onSelectPin,
}: {
  reducedMotion: boolean;
  isCompactViewport: boolean;
  pointerRef: React.MutableRefObject<{x: number; y: number}>;
  scrollRef: React.MutableRefObject<number>;
  activeDestinationId?: string;
  onSelectPin?: (destId: string) => void;
}) {
  const {gl, scene, camera, size} = useThree();
  const [heroTex, setHeroTex] = useState<THREE.Texture | null>(null);
  const mistGroupRef = useRef<THREE.Group>(null);
  const pinsGroupRef = useRef<THREE.Group>(null);
  const pinHalosRef = useRef<Array<THREE.Mesh | null>>([]);
  const sunAuraRef = useRef<THREE.Mesh>(null);
  const routePulseMatRef = useRef<THREE.ShaderMaterial>(null);
  const routeGlowMatRef = useRef<THREE.MeshBasicMaterial>(null);

  // Studio PMREM reflections for genuine brushed metallic Imperial Gold destination markers
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();
    return () => {
      scene.environment = null;
      envTarget.dispose();
    };
  }, [gl, scene]);

  // Load photorealistic Himalayan sunrise panorama texture with sRGB & max anisotropy
  useEffect(() => {
    let active = true;
    const loader = new THREE.TextureLoader();
    let loadedTex: THREE.Texture | null = null;
    loader.load(heroHimalayasImg, (tex) => {
      if (!active) {
        tex.dispose();
        return;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = Math.min(isCompactViewport ? 4 : 8, gl.capabilities.getMaxAnisotropy());
      tex.needsUpdate = true;
      loadedTex = tex;
      setHeroTex(tex);
    });
    return () => {
      active = false;
      loadedTex?.dispose();
    };
  }, [gl, isCompactViewport]);

  // Build gently curved 16:9 cinema backdrop + subtle golden winding route + soft mist/glow textures
  const {
    backdropGeo,
    routeCoreGeo,
    routeGlowGeo,
    routeUniforms,
    mistTex,
    sunAuraTex,
    pinGlowTex,
    pinStemGeo,
    pinHeadGeo,
    pinRingGeo,
  } = useMemo(() => {
    // Gently concave cinema plane (aspect 16:9) for natural panoramic lens immersion without edge distortion
    const planeW = 36;
    const planeH = 20.25;
    const bGeo = new THREE.PlaneGeometry(planeW, planeH, 32, 16);
    const pos = bGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const nx = x / (planeW * 0.5);
      // Subtle 1.35-unit amphitheater curvature wrapping gently toward the camera at flanks
      pos.setZ(i, nx * nx * 1.35);
    }
    bGeo.computeVertexNormals();

    // Winding Golden Travel Route aligned cleanly along the photorealistic Himalayan valley switchbacks
    const routePts = [
      new THREE.Vector3(-4.1, -3.5, -5.8),
      new THREE.Vector3(-2.35, -2.95, -6.5),
      new THREE.Vector3(-0.35, -2.55, -7.1),
      new THREE.Vector3(0.45, -2.25, -7.4),
      new THREE.Vector3(-0.2, -1.78, -8.2),
      new THREE.Vector3(-1.35, -1.52, -8.6),
      new THREE.Vector3(0.25, -1.42, -9.0),
      new THREE.Vector3(1.55, -1.28, -9.4),
      new THREE.Vector3(1.05, -0.78, -10.5),
      new THREE.Vector3(1.42, -0.25, -11.6),
    ];
    const curve = new THREE.CatmullRomCurve3(routePts, false, 'catmullrom', 0.45);
    const coreGeo = new THREE.TubeGeometry(curve, 110, 0.028, 8, false);
    const glowGeo = new THREE.TubeGeometry(curve, 110, 0.09, 8, false);

    // Refined composite metallic gold destination pin geometries
    const stemGeo = new THREE.ConeGeometry(0.11, 0.28, 16);
    const headGeo = new THREE.TorusGeometry(0.135, 0.036, 12, 28);
    const ringGeo = new THREE.RingGeometry(0.16, 0.22, 28);

    return {
      backdropGeo: bGeo,
      routeCoreGeo: coreGeo,
      routeGlowGeo: glowGeo,
      routeUniforms: {uTime: {value: 0}},
      mistTex: createSoftMistTexture(),
      sunAuraTex: createSunriseAuraTexture(),
      pinGlowTex: createPinGlowTexture(),
      pinStemGeo: stemGeo,
      pinHeadGeo: headGeo,
      pinRingGeo: ringGeo,
    };
  }, []);

  useEffect(() => {
    return () => {
      backdropGeo.dispose();
      routeCoreGeo.dispose();
      routeGlowGeo.dispose();
      mistTex.dispose();
      sunAuraTex.dispose();
      pinGlowTex.dispose();
      pinStemGeo.dispose();
      pinHeadGeo.dispose();
      pinRingGeo.dispose();
    };
  }, [
    backdropGeo,
    routeCoreGeo,
    routeGlowGeo,
    mistTex,
    sunAuraTex,
    pinGlowTex,
    pinStemGeo,
    pinHeadGeo,
    pinRingGeo,
  ]);

  // Layered translucent valley clouds drifting gently through background & middle-ground depths
  const mistLayers = useMemo(() => {
    const allLayers = [
      {
        x: -5.4,
        y: -0.78,
        z: -11.4,
        scale: [12.8, 3.1, 1] as [number, number, number],
        speed: 0.075,
        driftRange: 1.85,
        opacity: 0.2,
      },
      {
        x: 3.3,
        y: -0.35,
        z: -12.6,
        scale: [13.2, 3.2, 1] as [number, number, number],
        speed: -0.062,
        driftRange: 1.75,
        opacity: 0.18,
      },
      {
        x: -1.4,
        y: -1.72,
        z: -8.8,
        scale: [10.8, 2.5, 1] as [number, number, number],
        speed: 0.09,
        driftRange: 1.5,
        opacity: 0.15,
      },
      {
        x: 5.2,
        y: -1.12,
        z: -9.8,
        scale: [11.2, 2.7, 1] as [number, number, number],
        speed: -0.058,
        driftRange: 1.6,
        opacity: 0.14,
      },
    ];
    // Adaptive layer count for mobile GPUs while keeping atmospheric depth
    return isCompactViewport ? [allLayers[0], allLayers[2]] : allLayers;
  }, [isCompactViewport]);

  // Compute responsive cover scale so the 16:9 panoramic mountain landscape fills any aspect ratio cleanly
  const backdropScale = useMemo(() => {
    const persp = camera as THREE.PerspectiveCamera;
    const distance = 22.5; // camera z (~4.5) to backdrop z (-18)
    const vFovRad = THREE.MathUtils.degToRad(persp.fov || 40);
    const visibleH = 2 * Math.tan(vFovRad / 2) * distance;
    const aspect = size.width / Math.max(1, size.height);
    const visibleW = visibleH * aspect;

    // Overscan by 1.22x so camera drift, scroll zoom & pointer parallax never show canvas borders
    const scaleX = (visibleW / 36) * 1.22;
    const scaleY = (visibleH / 20.25) * 1.22;
    const uniform = Math.max(scaleX, scaleY);
    return [uniform, uniform, 1] as [number, number, number];
  }, [camera, size.width, size.height]);

  const activePinTarget = useMemo(
    () => MOUNTAIN_ROUTE_PINS.find((p) => p.id === activeDestinationId),
    [activeDestinationId],
  );

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();
    const scrollProgress = scrollRef.current;
    const aspect = size.width / Math.max(1, size.height);
    const isPortrait = aspect < 0.9;

    // Gentle autonomous cinematic breathing + subtle pointer parallax + scroll depth zoom
    const autoDriftX = reducedMotion ? 0 : Math.sin(t * 0.15) * (isPortrait ? 0.16 : 0.36);
    const autoDriftY = reducedMotion ? 0 : Math.cos(t * 0.11) * 0.09;

    const focusX = activePinTarget ? activePinTarget.camOffsetX * (isPortrait ? 0.32 : 0.62) : 0;
    const targetCamX =
      focusX + autoDriftX + pointerRef.current.x * (isPortrait ? 0.24 : 0.68);
    const targetCamY =
      (isPortrait ? 0.32 : 0.14) +
      autoDriftY -
      pointerRef.current.y * (isPortrait ? 0.15 : 0.3) -
      scrollProgress * 0.45;
    const targetCamZ = (isPortrait ? 5.2 : 4.5) - scrollProgress * 1.6;

    camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamX, 2.3, delta);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamY, 2.3, delta);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamZ, 2.3, delta);

    _lookTarget.set(
      focusX * 0.32 + pointerRef.current.x * 0.22,
      (isPortrait ? 0.18 : 0.04) - scrollProgress * 0.2,
      -12,
    );
    camera.lookAt(_lookTarget);

    if (!reducedMotion) {
      if (routePulseMatRef.current) {
        routePulseMatRef.current.uniforms.uTime.value = t;
      }

      if (routeGlowMatRef.current) {
        routeGlowMatRef.current.opacity = 0.16 + Math.sin(t * 1.1) * 0.035;
      }

      if (sunAuraRef.current) {
        const breath = 1 + Math.sin(t * 0.48) * 0.045;
        sunAuraRef.current.scale.set(8.2 * breath, 7.6 * breath, 1);
      }

      if (mistGroupRef.current) {
        mistGroupRef.current.children.forEach((child, idx) => {
          const cfg = mistLayers[idx];
          if (cfg) {
            child.position.x = cfg.x + Math.sin(t * cfg.speed + idx * 1.7) * cfg.driftRange;
            child.position.y = cfg.y + Math.cos(t * 0.14 + idx * 1.1) * 0.12;
          }
        });
      }

      if (pinsGroupRef.current) {
        pinsGroupRef.current.children.forEach((pinGroup, idx) => {
          const base = MOUNTAIN_ROUTE_PINS[idx];
          if (base) {
            pinGroup.position.y = base.y + Math.sin(t * 1.3 + idx * 1.3) * 0.06;
            pinGroup.rotation.y = Math.sin(t * 0.52 + idx) * 0.32;
          }
          const halo = pinHalosRef.current[idx];
          if (halo) {
            const pulse = 1 + Math.sin(t * 2.1 + idx * 1.4) * 0.18;
            halo.scale.set(pulse, pulse, 1);
          }
        });
      }
    }
  });

  return (
    <>
      {/* Balanced warm sunrise key + cool alpine sky fill for metallic gold markers */}
      <hemisphereLight args={['#B8C8D8', '#263341', 0.85]} />
      <directionalLight position={[12, 10, -8]} intensity={2.1} color="#EDBF71" />
      <directionalLight position={[-10, 6, 8]} intensity={0.7} color="#B8BEC7" />

      {/* 1. Photorealistic Curved Himalayan Sunrise Panorama Backdrop */}
      {heroTex && (
        <mesh geometry={backdropGeo} position={[0, 0, -18]} scale={backdropScale}>
          <meshBasicMaterial map={heroTex} toneMapped={false} depthWrite={false} />
        </mesh>
      )}

      {/* 2. Controlled Warm Golden Sunrise Aura anchored at distant mountain saddle (keeps upper headline sky crisp) */}
      <mesh ref={sunAuraRef} position={[2.65, 1.05, -13.8]} scale={[8.2, 7.6, 1]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={sunAuraTex}
          transparent
          opacity={0.18}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* 3. Subtle Animated Golden Travel Route tracing the valley road */}
      <mesh geometry={routeCoreGeo}>
        <shaderMaterial
          ref={routePulseMatRef}
          uniforms={routeUniforms}
          vertexShader={ROUTE_PULSE_VERTEX}
          fragmentShader={ROUTE_PULSE_FRAGMENT}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <mesh geometry={routeGlowGeo}>
        <meshBasicMaterial
          ref={routeGlowMatRef}
          color="#D5A555"
          transparent
          opacity={0.18}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* 4. Floating Metallic Gold 3D Destination Markers with subtle pulsing glow */}
      <group ref={pinsGroupRef}>
        {MOUNTAIN_ROUTE_PINS.map((pin, idx) => {
          const isActive = activeDestinationId === pin.id;
          return (
            <group
              key={pin.id}
              position={[pin.x, pin.y, pin.z]}
              scale={isActive ? 1.18 : 0.92}
              onClick={(e) => {
                e.stopPropagation();
                onSelectPin?.(pin.id);
              }}
            >
              {/* Soft additive golden aura behind pin head */}
              <sprite position={[0, 0.04, -0.02]} scale={isActive ? [0.92, 0.92, 1] : [0.66, 0.66, 1]}>
                <spriteMaterial
                  map={pinGlowTex}
                  transparent
                  opacity={isActive ? 0.62 : 0.36}
                  depthWrite={false}
                  blending={THREE.AdditiveBlending}
                />
              </sprite>
              {/* Tapered metallic gold pointer stem */}
              <mesh geometry={pinStemGeo} position={[0, -0.15, 0]} rotation={[Math.PI, 0, 0]}>
                <meshStandardMaterial
                  color="#D5A555"
                  emissive="#C0954F"
                  emissiveIntensity={isActive ? 0.95 : 0.58}
                  metalness={0.92}
                  roughness={0.2}
                />
              </mesh>
              {/* Brushed Champagne Gold navigation ring head */}
              <mesh geometry={pinHeadGeo} position={[0, 0.06, 0]}>
                <meshStandardMaterial
                  color="#EDBF71"
                  emissive="#D5A555"
                  emissiveIntensity={isActive ? 1.25 : 0.78}
                  metalness={0.95}
                  roughness={0.15}
                />
              </mesh>
              {/* Grounded pulsing golden horizon halo beneath marker */}
              <mesh
                ref={(el) => {
                  pinHalosRef.current[idx] = el;
                }}
                geometry={pinRingGeo}
                position={[0, -0.31, 0]}
                rotation={[-Math.PI / 2.2, 0, 0]}
              >
                <meshBasicMaterial
                  color="#EDBF71"
                  transparent
                  opacity={isActive ? 0.72 : 0.38}
                  side={THREE.DoubleSide}
                  depthWrite={false}
                />
              </mesh>
            </group>
          );
        })}
      </group>

      {/* 5. Natural Layered Valley Mist & Drifting Alpine Clouds */}
      <group ref={mistGroupRef}>
        {mistLayers.map((layer, idx) => (
          <mesh key={idx} position={[layer.x, layer.y, layer.z]} scale={layer.scale}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial
              map={mistTex}
              transparent
              opacity={layer.opacity}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>
    </>
  );
}

function detectWebGLSupport(): {supported: boolean; isSoftwareGl: boolean} {
  if (typeof document === 'undefined') return {supported: false, isSoftwareGl: true};
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return {supported: false, isSoftwareGl: true};
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return {supported: true, isSoftwareGl};
  } catch {
    return {supported: false, isSoftwareGl: true};
  }
}

export default function HimalayanMountainScene({
  reducedMotion,
  enabled,
  inView,
  pointerRef,
  scrollRef,
  activeDestinationId,
  onSelectPin,
}: {
  reducedMotion: boolean;
  enabled: boolean;
  inView: boolean;
  pointerRef: React.MutableRefObject<{x: number; y: number}>;
  scrollRef: React.MutableRefObject<number>;
  activeDestinationId?: string;
  onSelectPin?: (destId: string) => void;
}) {
  const detachContext = useRef<(() => void) | null>(null);
  useEffect(() => () => detachContext.current?.(), []);
  const [contextLost, setContextLost] = useState(false);
  const [isCompactViewport, setIsCompactViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );
  const glProbe = useMemo(() => detectWebGLSupport(), []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsCompactViewport(window.innerWidth < 768);
    window.addEventListener('resize', onResize, {passive: true});
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (!enabled || reducedMotion || !glProbe.supported || contextLost) {
    return null;
  }

  const adaptiveDpr: number | [number, number] = glProbe.isSoftwareGl
    ? 1
    : isCompactViewport
      ? [1, 1.35]
      : [1, 1.75];

  return (
    <div className="w-full h-full" aria-hidden="true">
      <Canvas
        frameloop={inView ? 'always' : 'demand'}
        dpr={adaptiveDpr}
        camera={{position: [0, 0.14, 4.5], fov: 40, near: 0.1, far: 80}}
        gl={{
          antialias: !glProbe.isSoftwareGl && !isCompactViewport,
          alpha: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.0,
        }}
        onCreated={({gl}) => {
          gl.outputColorSpace = THREE.SRGBColorSpace;
          const dom = gl.domElement;
          const handleLost = (e: Event) => {
            e.preventDefault();
            setContextLost(true);
          };
          detachContext.current?.();
          dom.addEventListener('webglcontextlost', handleLost, {once: true});
          detachContext.current = () => dom.removeEventListener('webglcontextlost', handleLost);
        }}
      >
        <HimalayanParallaxWorld
          reducedMotion={reducedMotion}
          isCompactViewport={isCompactViewport}
          pointerRef={pointerRef}
          scrollRef={scrollRef}
          activeDestinationId={activeDestinationId}
          onSelectPin={onSelectPin}
        />
      </Canvas>
    </div>
  );
}
