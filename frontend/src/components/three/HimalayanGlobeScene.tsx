import {useEffect, useMemo, useRef, useState} from 'react';
import {Canvas, useFrame, useThree} from '@react-three/fiber';
import {OrbitControls} from '@react-three/drei';
import {Compass} from 'lucide-react';
import * as THREE from 'three';
import {useMotionTier} from '../../motion';

const _beaconA = new THREE.Vector3();
const _beaconB = new THREE.Vector3();

const GLOBE_RADIUS = 1.66;
// Rotate globe so central India (78°E) faces +Z directly toward the camera
const INDIA_CENTER_ROT_Y = Math.PI / 2 - ((78 + 180) * Math.PI) / 180;

function latLngToSphere(lat: number, lng: number, radius: number): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lng + 180) * (Math.PI / 180);
  return new THREE.Vector3(
    -(radius * Math.sin(phi) * Math.cos(theta)),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  );
}

const DESTINATION_HUBS = [
  {name: 'Ladakh', lat: 34.15, lng: 77.57, highlight: true},
  {name: 'Manali', lat: 32.24, lng: 77.18, highlight: true},
  {name: 'Jaipur', lat: 26.91, lng: 75.78, highlight: true},
  {name: 'Hyderabad', lat: 17.38, lng: 78.48, highlight: true},
  {name: 'Goa', lat: 15.29, lng: 74.12, highlight: true},
  {name: 'Munnar', lat: 10.08, lng: 77.05, highlight: true},
  // Global gateway connections
  {name: 'Dubai', lat: 25.2, lng: 55.27, highlight: false},
  {name: 'Singapore', lat: 1.35, lng: 103.82, highlight: false},
  {name: 'London', lat: 51.5, lng: -0.12, highlight: false},
];

// Simplified equirectangular continent polygons ([lng, lat]) for recognizable Earth geometry
const WORLD_CONTINENTS: Array<Array<[number, number]>> = [
  // North America
  [
    [-166, 65], [-156, 71], [-132, 70], [-105, 72], [-84, 70], [-64, 60], [-56, 52],
    [-66, 45], [-74, 40], [-81, 30], [-82, 25], [-90, 29], [-97, 26], [-96, 19],
    [-87, 21], [-84, 10], [-78, 8], [-85, 11], [-94, 15], [-105, 20], [-110, 24],
    [-117, 32], [-124, 41], [-125, 49], [-138, 59], [-152, 60], [-162, 56],
  ],
  // Greenland
  [[-52, 60], [-42, 60], [-22, 70], [-18, 81], [-58, 82], [-62, 74], [-55, 67]],
  // South America
  [
    [-77, 10], [-68, 12], [-60, 8], [-50, 1], [-35, -6], [-39, -18], [-44, -23],
    [-53, -33], [-62, -41], [-67, -54], [-74, -52], [-73, -38], [-71, -18], [-81, -5],
  ],
  // Europe
  [
    [-9, 37], [-9, 43], [-2, 43], [-4, 48], [2, 51], [8, 54], [10, 58], [5, 61],
    [16, 68], [29, 71], [42, 67], [46, 58], [40, 46], [30, 42], [24, 37], [16, 38],
    [12, 43], [5, 43], [-5, 36],
  ],
  // UK & Ireland
  [[-6, 50], [1.5, 51], [-1, 56], [-5, 58], [-7, 54]],
  // Africa
  [
    [-17, 15], [-12, 27], [-6, 36], [10, 37], [12, 33], [24, 32], [32, 31],
    [43, 12], [51, 12], [44, 2], [40, -11], [35, -24], [28, -33], [19, -35],
    [15, -26], [12, -14], [9, 4], [2, 6], [-8, 5], [-16, 11],
  ],
  // Madagascar
  [[44, -25], [47, -25], [50, -14], [48, -12], [44, -18]],
  // Asia (mainland)
  [
    [35, 30], [36, 37], [42, 42], [50, 40], [58, 42], [62, 56], [70, 69],
    [102, 76], [140, 72], [176, 66], [162, 55], [140, 54], [134, 43], [128, 36],
    [121, 39], [122, 30], [116, 23], [109, 18], [108, 12], [104, 2], [100, 7],
    [97, 16], [92, 22], [89, 22], [80, 32], [72, 34], [67, 25], [60, 25],
    [56, 26], [48, 29], [59, 22], [53, 16], [44, 13], [39, 21],
  ],
  // Japan
  [[130, 31], [136, 34], [141, 38], [145, 44], [140, 42], [135, 36]],
  // Indonesia / Borneo / Sumatra
  [[95, 5], [104, -1], [106, -6], [102, -5], [96, 2]],
  [[109, 2], [118, 5], [117, -3], [110, -3]],
  // Australia
  [
    [114, -22], [122, -17], [131, -12], [136, -14], [142, -11], [149, -20],
    [153, -28], [149, -37], [141, -38], [134, -34], [124, -33], [115, -34],
  ],
];

// Dedicated India polygon so the subcontinent + Himalayan border read crisply
const INDIA_POLYGON: Array<[number, number]> = [
  [68.2, 23.6], [70.2, 20.8], [72.8, 19.0], [74.0, 15.2], [75.8, 11.4],
  [77.5, 8.1], [79.8, 10.3], [80.3, 13.2], [82.5, 16.8], [85.2, 19.8],
  [88.2, 21.7], [89.1, 22.8], [91.5, 23.8], [94.5, 25.6], [97.0, 28.0],
  [92.5, 27.7], [88.5, 27.9], [84.2, 27.5], [80.2, 29.8], [78.6, 32.4],
  [79.4, 34.4], [75.0, 35.6], [73.8, 32.5], [70.5, 28.2], [68.4, 24.4],
];

const SRI_LANKA_POLYGON: Array<[number, number]> = [
  [79.9, 9.6], [81.7, 7.6], [80.6, 6.0], [79.7, 7.8],
];

function drawPolygon(
  ctx: CanvasRenderingContext2D,
  coords: Array<[number, number]>,
  width: number,
  height: number,
) {
  ctx.beginPath();
  coords.forEach(([lng, lat], idx) => {
    const x = ((lng + 180) / 360) * width;
    const y = ((90 - lat) / 180) * height;
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

function createEarthTextures(maxAnisotropy: number): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const W = 1024;
  const H = 512;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = W;
  colorCanvas.height = H;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = W;
  bumpCanvas.height = H;
  const bctx = bumpCanvas.getContext('2d')!;

  // 1. Ocean canvas gradient
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, H);
  oceanGrad.addColorStop(0, '#0D262E');
  oceanGrad.addColorStop(0.5, '#123742');
  oceanGrad.addColorStop(1, '#0C2229');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, W, H);

  bctx.fillStyle = '#141414';
  bctx.fillRect(0, 0, W, H);

  // Subtle latitude/longitude graticule lines over ocean
  ctx.strokeStyle = 'rgba(129, 178, 154, 0.14)';
  ctx.lineWidth = 1;
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * H;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  for (let lng = -150; lng <= 180; lng += 30) {
    const x = ((lng + 180) / 360) * W;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }

  // 2. Continents
  WORLD_CONTINENTS.forEach((poly) => {
    drawPolygon(ctx, poly, W, H);
    ctx.fillStyle = '#265346';
    ctx.fill();
    ctx.strokeStyle = 'rgba(129, 178, 154, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    drawPolygon(bctx, poly, W, H);
    bctx.fillStyle = '#888888';
    bctx.fill();
  });

  // 3. Highlight India & Sri Lanka clearly
  drawPolygon(ctx, SRI_LANKA_POLYGON, W, H);
  ctx.fillStyle = '#3B7864';
  ctx.fill();
  ctx.strokeStyle = '#DDB892';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  drawPolygon(ctx, INDIA_POLYGON, W, H);
  const indiaGrad = ctx.createLinearGradient(0, ((90 - 36) / 180) * H, 0, ((90 - 8) / 180) * H);
  indiaGrad.addColorStop(0, '#72AD92');
  indiaGrad.addColorStop(0.35, '#4A8970');
  indiaGrad.addColorStop(1, '#366E5A');
  ctx.fillStyle = indiaGrad;
  ctx.fill();
  ctx.strokeStyle = '#DDB892';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Subtle Himalayan snow crest stroke across northern India
  ctx.beginPath();
  const himalayaArc: Array<[number, number]> = [
    [73.5, 34.5], [77.2, 33.8], [80.0, 31.0], [84.5, 28.4], [89.0, 28.1], [95.0, 28.4],
  ];
  himalayaArc.forEach(([lng, lat], idx) => {
    const x = ((lng + 180) / 360) * W;
    const y = ((90 - lat) / 180) * H;
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = 'rgba(245, 243, 235, 0.78)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.stroke();

  drawPolygon(bctx, INDIA_POLYGON, W, H);
  bctx.fillStyle = '#C8C8C8';
  bctx.fill();

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = Math.min(8, maxAnisotropy);
  colorMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = Math.min(4, maxAnisotropy);
  bumpMap.needsUpdate = true;

  return {colorMap, bumpMap};
}

function createArcCurve(
  from: {lat: number; lng: number},
  to: {lat: number; lng: number},
  radius: number,
  lift: number,
) {
  const start = latLngToSphere(from.lat, from.lng, radius);
  const end = latLngToSphere(to.lat, to.lng, radius);
  const mid = start.clone().add(end).multiplyScalar(0.5).normalize().multiplyScalar(radius + lift);
  return new THREE.QuadraticBezierCurve3(start, mid, end);
}

function EarthGlobeAssembly({
  reducedMotion,
  lightweight = false,
  pointerOffset,
}: {
  reducedMotion: boolean;
  lightweight?: boolean;
  pointerOffset: React.MutableRefObject<{x: number; y: number}>;
}) {
  const {gl} = useThree();
  const globeGroupRef = useRef<THREE.Group>(null);
  const beaconARef = useRef<THREE.Mesh>(null);
  const beaconBRef = useRef<THREE.Mesh>(null);

  const {colorMap, bumpMap} = useMemo(
    () => createEarthTextures(gl.capabilities.getMaxAnisotropy()),
    [gl],
  );

  const {arcGeometries, routeA, routeB, pinPositions} = useMemo(() => {
    const r = GLOBE_RADIUS + 0.015;
    const ladakh = DESTINATION_HUBS[0];
    const manali = DESTINATION_HUBS[1];
    const jaipur = DESTINATION_HUBS[2];
    const hyderabad = DESTINATION_HUBS[3];
    const goa = DESTINATION_HUBS[4];
    const munnar = DESTINATION_HUBS[5];
    const dubai = DESTINATION_HUBS[6];
    const singapore = DESTINATION_HUBS[7];
    const london = DESTINATION_HUBS[8];

    const c1 = createArcCurve(hyderabad, manali, r, 0.24);
    const c2 = createArcCurve(manali, ladakh, r, 0.14);
    const c3 = createArcCurve(jaipur, goa, r, 0.2);
    const c4 = createArcCurve(goa, munnar, r, 0.14);
    const c5 = createArcCurve(london, jaipur, r, 0.56);
    const c6 = createArcCurve(dubai, hyderabad, r, 0.28);
    const c7 = createArcCurve(munnar, singapore, r, 0.34);

    return {
      arcGeometries: [
        new THREE.TubeGeometry(c1, 32, 0.013, 8, false),
        new THREE.TubeGeometry(c2, 20, 0.013, 8, false),
        new THREE.TubeGeometry(c3, 28, 0.011, 8, false),
        new THREE.TubeGeometry(c4, 20, 0.011, 8, false),
        new THREE.TubeGeometry(c5, 40, 0.008, 6, false),
        new THREE.TubeGeometry(c6, 28, 0.009, 6, false),
        new THREE.TubeGeometry(c7, 32, 0.009, 6, false),
      ],
      routeA: c1,
      routeB: c5,
      pinPositions: DESTINATION_HUBS.map((h) => ({
        ...h,
        pos: latLngToSphere(h.lat, h.lng, GLOBE_RADIUS + 0.025),
      })),
    };
  }, []);

  useEffect(() => {
    return () => {
      colorMap.dispose();
      bumpMap.dispose();
      arcGeometries.forEach((g) => g.dispose());
    };
  }, [colorMap, bumpMap, arcGeometries]);

  useFrame((state, delta) => {
    if (!globeGroupRef.current) return;
    const t = state.clock.getElapsedTime();

    if (!reducedMotion) {
      // Smooth oscillation centered on India + subtle pointer interaction tilt
      const targetRotY = INDIA_CENTER_ROT_Y + Math.sin(t * 0.22) * 0.28 + pointerOffset.current.x * 0.25;
      const targetRotX = 0.34 + pointerOffset.current.y * 0.14;
      globeGroupRef.current.rotation.y = THREE.MathUtils.damp(
        globeGroupRef.current.rotation.y,
        targetRotY,
        3.2,
        delta,
      );
      globeGroupRef.current.rotation.x = THREE.MathUtils.damp(
        globeGroupRef.current.rotation.x,
        targetRotX,
        3.2,
        delta,
      );

      if (beaconARef.current) {
        routeA.getPointAt((t * 0.22) % 1, _beaconA);
        beaconARef.current.position.copy(_beaconA);
      }
      if (beaconBRef.current) {
        routeB.getPointAt((t * 0.14) % 1, _beaconB);
        beaconBRef.current.position.copy(_beaconB);
      }
    }
  });

  return (
    <group ref={globeGroupRef} rotation={[0.34, INDIA_CENTER_ROT_Y, 0]}>
      {/* Earth Sphere with Continents & Highlighted India */}
      <mesh>
        <sphereGeometry args={[GLOBE_RADIUS, lightweight ? 36 : 44, lightweight ? 24 : 32]} />
        <meshStandardMaterial
          map={colorMap}
          bumpMap={bumpMap}
          bumpScale={0.035}
          roughness={0.62}
          metalness={0.12}
        />
      </mesh>

      {/* Atmospheric rim halo */}
      <mesh>
        <sphereGeometry args={[GLOBE_RADIUS + 0.065, lightweight ? 24 : 32, lightweight ? 18 : 24]} />
        <meshBasicMaterial
          color="#81B29A"
          transparent
          opacity={0.14}
          side={THREE.BackSide}
          depthWrite={false}
        />
      </mesh>

      {/* Outer orbital compass ring */}
      <mesh rotation={[Math.PI / 2.1, 0.18, 0]}>
        <torusGeometry args={[2.06, 0.008, 10, 84]} />
        <meshStandardMaterial color="#DDB892" metalness={0.75} roughness={0.3} transparent opacity={0.65} />
      </mesh>

      {/* Destination markers */}
      {pinPositions.map((pin) => (
        <group key={pin.name} position={pin.pos}>
          <mesh>
            <sphereGeometry args={[pin.highlight ? 0.038 : 0.024, 12, 12]} />
            <meshStandardMaterial
              color={pin.highlight ? '#DDB892' : '#81B29A'}
              emissive={pin.highlight ? '#DDB892' : '#81B29A'}
              emissiveIntensity={pin.highlight ? 0.8 : 0.4}
              roughness={0.25}
            />
          </mesh>
        </group>
      ))}

      {/* Curved route arcs */}
      {arcGeometries.map((geo, idx) => (
        <mesh key={idx} geometry={geo}>
          <meshStandardMaterial
            color={idx < 4 ? '#DDB892' : '#81B29A'}
            emissive={idx < 4 ? '#DDB892' : '#81B29A'}
            emissiveIntensity={idx < 4 ? 0.5 : 0.25}
            transparent
            opacity={idx < 4 ? 0.95 : 0.55}
            roughness={0.25}
          />
        </mesh>
      ))}

      {/* Animated traveller beacons */}
      <mesh ref={beaconARef}>
        <sphereGeometry args={[0.044, 14, 14]} />
        <meshStandardMaterial
          color="#F5F3EB"
          emissive="#DDB892"
          emissiveIntensity={1.4}
          roughness={0.15}
        />
      </mesh>
      <mesh ref={beaconBRef}>
        <sphereGeometry args={[0.032, 12, 12]} />
        <meshStandardMaterial
          color="#F5F3EB"
          emissive="#81B29A"
          emissiveIntensity={1.2}
          roughness={0.2}
        />
      </mesh>
    </group>
  );
}

function detectSoftwareOrUnsupportedWebGL(): {supported: boolean; isSoftwareGl: boolean} {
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

export default function HimalayanGlobeScene({
  reducedMotion,
  enabled,
}: {
  reducedMotion: boolean;
  enabled: boolean;
}) {
  const {isReduced, isLightweight} = useMotionTier();
  const effectiveReduced = reducedMotion || isReduced;
  const [contextLost, setContextLost] = useState(false);
  const [inViewport, setInViewport] = useState(true);
  const [tabVisible, setTabVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState !== 'hidden',
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasCleanupRef = useRef<(() => void) | null>(null);
  const pointerOffset = useRef({x: 0, y: 0});
  const glProbe = useMemo(() => detectSoftwareOrUnsupportedWebGL(), []);

  // Pause 3D render loop when scrolled offscreen or browser tab is hidden
  useEffect(() => {
    const el = containerRef.current;
    let observer: IntersectionObserver | null = null;
    if (el && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries[0]) setInViewport(entries[0].isIntersecting);
        },
        {rootMargin: '80px'},
      );
      observer.observe(el);
    }

    const onVisibility = () => {
      setTabVisible(document.visibilityState !== 'hidden');
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      canvasCleanupRef.current?.();
      canvasCleanupRef.current = null;
    };
  }, [enabled, effectiveReduced]);

  if (!enabled || effectiveReduced || !glProbe.supported || contextLost) {
    return (
      <div className="w-full h-full min-h-[300px] sm:min-h-[340px] flex items-center justify-center p-6">
        <div className="w-64 h-64 sm:w-72 sm:h-72 rounded-full border border-[#DDB892]/40 bg-[#0D211D]/70 flex flex-col items-center justify-center text-center p-6 space-y-2.5">
          <Compass className="w-9 h-9 text-[#DDB892]" aria-hidden="true" />
          <p className="font-display text-lg text-[#F5F3EB]">India Route Compass</p>
          <p className="text-xs text-[#F5F3EB]/80 leading-relaxed">
            {!glProbe.supported || contextLost
              ? 'Static atmospheric preview active (WebGL unavailable on this device).'
              : 'Static high-performance mode active. Enable 3D Earth in Settings for interactive orbit.'}
          </p>
        </div>
      </div>
    );
  }

  const isRenderingActive = inViewport && tabVisible;
  const adaptiveDpr: number | [number, number] = glProbe.isSoftwareGl
    ? 1
    : isLightweight
      ? [1, 1.25]
      : [1, 1.75];

  return (
    <div
      ref={containerRef}
      className="w-full h-full min-h-[300px] sm:min-h-[340px]"
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse') return;
        const rect = e.currentTarget.getBoundingClientRect();
        pointerOffset.current.x = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
        pointerOffset.current.y = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      }}
      onPointerLeave={() => {
        pointerOffset.current.x = 0;
        pointerOffset.current.y = 0;
      }}
      aria-hidden="true"
    >
      <Canvas
        frameloop={isRenderingActive ? 'always' : 'demand'}
        dpr={adaptiveDpr}
        camera={{position: [0, 0.25, 4.85], fov: 40}}
        gl={{
          antialias: !glProbe.isSoftwareGl && !isLightweight,
          alpha: true,
          powerPreference: 'high-performance',
        }}
        onCreated={({gl}) => {
          const dom = gl.domElement;
          const handleLost = (e: Event) => {
            e.preventDefault();
            setContextLost(true);
          };
          dom.addEventListener('webglcontextlost', handleLost, false);
          canvasCleanupRef.current = () => {
            dom.removeEventListener('webglcontextlost', handleLost, false);
          };
        }}
      >
        <ambientLight intensity={0.75} color="#DFECE6" />
        <directionalLight position={[4.5, 3.5, 5.5]} intensity={1.85} color="#FFF3E0" />
        <directionalLight position={[-4.5, -2.5, -2]} intensity={0.75} color="#81B29A" />
        <EarthGlobeAssembly
          reducedMotion={effectiveReduced}
          lightweight={isLightweight}
          pointerOffset={pointerOffset}
        />
        <OrbitControls
          enableZoom={false}
          enablePan={false}
          enableDamping={!glProbe.isSoftwareGl && !isLightweight}
          dampingFactor={0.06}
          rotateSpeed={0.55}
          minPolarAngle={Math.PI / 3.2}
          maxPolarAngle={(Math.PI * 2.1) / 3}
        />
      </Canvas>
    </div>
  );
}
