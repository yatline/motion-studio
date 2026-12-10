// T2 产品解剖：精密相机镜头组（8 零件，真实材质区分）合拢环绕 → 沿轴爆炸 + 引线标签 → 合拢复位。
// 渲染：@remotion/three CanvasForRemotion + R3F 声明式逐帧姿态（位置纯函数 of frame，确定性）。
// 标签：DOM/SVG 覆盖层，每帧用同参数相机矩阵把零件锚点投影到屏幕后连线（无第三方文本加载）。
import React, { useMemo } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { ThreeCanvas } from '@remotion/three';
import { PerspectiveCamera } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as THREE from 'three';

const PARTS = [
  { id: 'mount', name: '卡口环', en: 'MOUNT', z0: -1.55, len: 0.34, r: 1.02, kind: 'mount', side: 'right' },
  { id: 'aperture', name: '光圈环', en: 'APERTURE', z0: -1.12, len: 0.4, r: 1.24, kind: 'knurl', side: 'right' },
  { id: 'rear-glass', name: '后组镜片', en: 'REAR ELEMENT', z0: -0.72, len: 0.1, r: 0.68, kind: 'glass2', side: 'right' },
  { id: 'inner-tube', name: '内镜筒', en: 'INNER BARREL', z0: -0.28, len: 0.72, r: 0.92, kind: 'tube', side: 'right' },
  { id: 'focus', name: '对焦环', en: 'FOCUS RING', z0: 0.32, len: 0.62, r: 1.32, kind: 'knurl', side: 'left' },
  { id: 'barrel', name: '主镜筒', en: 'BARREL', z0: 1.05, len: 0.95, r: 1.18, kind: 'barrel', side: 'left' },
  { id: 'front-ring', name: '前环', en: 'FRONT RING', z0: 1.68, len: 0.34, r: 1.27, kind: 'ring', side: 'left' },
  { id: 'front-glass', name: '前玻璃', en: 'FRONT ELEMENT', z0: 1.92, len: 0.14, r: 1.0, kind: 'glass', side: 'left' },
];
const CENTER_IDX = (PARTS.length - 1) / 2;
const smooth = (x) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };

export function explodeFactorAt(frame) {
  const up = smooth((frame - 56) / 56);
  const down = 1 - smooth((frame - 138) / 30);
  return Math.min(up, down);
}

function yawAt(frame, f) {
  const intro = interpolate(frame, [0, 56], [-0.95, 0.5], { easing: Easing.bezier(0.4, 0, 0.2, 1), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const drift = interpolate(frame, [56, 138], [0, 0.3], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const settle = interpolate(frame, [138, 179], [0, -0.35], { easing: Easing.bezier(0.4, 0, 0.2, 1), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return intro + drift * f + settle * (1 - f);
}

function cameraAt(frame, f) {
  const yaw = yawAt(frame, f);
  const pitch = 0.34 + Math.sin(frame * 0.012) * 0.03;
  const radius = 10.4 - interpolate(frame, [0, 40], [0, 0.6], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) + f * 2.4;
  return {
    pos: [Math.sin(yaw) * Math.cos(pitch) * radius, Math.sin(pitch) * radius, Math.cos(yaw) * Math.cos(pitch) * radius],
    yaw,
  };
}

function partZ(part, idx, f) {
  return part.z0 + f * (idx - CENTER_IDX) * 0.62;
}

function KnurlRing({ r, len, theme }) {
  const grips = useMemo(() => Array.from({ length: 36 }, (_, i) => (i / 36) * Math.PI * 2), []);
  return (
    <group>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[r, r, len, 64, 1, true]} />
        <meshStandardMaterial color="#1c2027" metalness={0.85} roughness={0.42} />
      </mesh>
      {grips.map((a, i) => (
        <mesh key={i} position={[Math.cos(a) * (r + 0.015), Math.sin(a) * (r + 0.015), 0]} rotation={[0, 0, a]}>
          <boxGeometry args={[0.09, 0.055, len * 0.82]} />
          <meshStandardMaterial color="#2b3038" metalness={0.7} roughness={0.55} />
        </mesh>
      ))}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, len / 2]}>
        <torusGeometry args={[r - 0.02, 0.028, 12, 72]} />
        <meshStandardMaterial color={theme.accent} metalness={0.4} roughness={0.3} emissive={theme.accent} emissiveIntensity={0.35} />
      </mesh>
    </group>
  );
}

function PartMesh({ part, theme }) {
  const { r, len, kind } = part;
  if (kind === 'knurl') return <KnurlRing r={r} len={len} theme={theme} />;
  if (kind === 'mount') {
    return (
      <group>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[r, r * 0.96, len, 64]} />
          <meshStandardMaterial color="#3a4048" metalness={0.95} roughness={0.28} />
        </mesh>
        {Array.from({ length: 6 }, (_, i) => {
          const a = (i / 6) * Math.PI * 2 + 0.3;
          return (
            <mesh key={i} position={[Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72, -len / 2 - 0.02]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.075, 0.075, 0.05, 16]} />
              <meshStandardMaterial color="#14171c" metalness={0.9} roughness={0.35} />
            </mesh>
          );
        })}
        <mesh position={[r * 0.62, r * 0.55, -len / 2 - 0.03]}>
          <sphereGeometry args={[0.07, 16, 16]} />
          <meshStandardMaterial color={theme.accent2} emissive={theme.accent2} emissiveIntensity={0.8} metalness={0.2} roughness={0.4} />
        </mesh>
      </group>
    );
  }
  if (kind === 'tube') {
    return (
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[r, r, len, 64, 1, true]} />
        <meshStandardMaterial color="#101216" metalness={0.6} roughness={0.6} side={THREE.DoubleSide} />
      </mesh>
    );
  }
  if (kind === 'glass' || kind === 'glass2') {
    const tint = kind === 'glass' ? '#6fa8ff' : '#a184ff';
    return (
      <group>
        <mesh position={[0, 0, -0.05]}>
          <circleGeometry args={[r * 0.94, 48]} />
          <meshStandardMaterial color="#0d1626" metalness={0.2} roughness={0.18} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.55, 1]} position={[0, 0, -len * 0.18]}>
          <sphereGeometry args={[r, 48, 24, 0, Math.PI * 2, 0, 1.15]} />
          <meshPhysicalMaterial color={tint} metalness={0} roughness={0.06} transparent opacity={0.42} clearcoat={1} envMapIntensity={2.2} clearcoatRoughness={0.08} side={THREE.DoubleSide} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[r, r, len, 64, 1, true]} />
          <meshStandardMaterial color="#171a1f" metalness={0.8} roughness={0.4} side={THREE.DoubleSide} />
        </mesh>
      </group>
    );
  }
  // barrel / ring
  return (
    <group>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[r, r, len, 72]} />
        <meshStandardMaterial color={kind === 'barrel' ? '#23262d' : '#2e333b'} metalness={0.88} roughness={kind === 'barrel' ? 0.34 : 0.26} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, len / 2]}>
        <torusGeometry args={[r - 0.015, 0.03, 12, 80]} />
        <meshStandardMaterial color={theme.accent} metalness={0.5} roughness={0.3} emissive={theme.accent} emissiveIntensity={0.5} />
      </mesh>
    </group>
  );
}

function LensScene({ frame, theme, explodeScale = 1 }) {
  const f = Math.min(1.4, explodeFactorAt(frame) * (explodeScale ?? 1));
  const { pos } = cameraAt(frame, f);
  const gl = useThree((st) => st.gl);
  const scene = useThree((st) => st.scene);
  useMemo(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    if ('environmentIntensity' in scene) scene.environmentIntensity = 1.15;
    return null;
  }, [gl, scene]);
  return (
    <>
      <color attach="background" args={['#0b0e14']} />
      <fog attach="fog" args={['#0b0e14', 10, 20]} />
      <PerspectiveCamera makeDefault fov={40} position={pos} onUpdate={(cam) => cam.lookAt(0, 0, 0.15)} />
      <ambientLight intensity={0.9} />
      <directionalLight position={[4, 6, 5]} intensity={3.4} color="#dfe8ff" />
      <directionalLight position={[-5, 2, -4]} intensity={1.8} color={theme.accent} />
      <pointLight position={[0, 2.2, 4.5]} intensity={60} color="#ffffff" />
      <group position={[0, 0.15, 0]}>
        {PARTS.map((part, i) => (
          <group key={part.id} position={[0, 0, partZ(part, i, f)]}>
            <PartMesh part={part} theme={theme} />
          </group>
        ))}
        {/* 地面柔和投影椭圆 */}
        <mesh position={[0, -2.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[2.6 + f * 1.1, 48]} />
          <meshBasicMaterial color="#000000" transparent opacity={0.32} />
        </mesh>
      </group>
    </>
  );
}

export const T2Scene = (props) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const theme = props.theme ?? { bg: '#0B0E14', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' };
  const f = explodeFactorAt(frame);
  const labelP = smooth((f - 0.45) / 0.45);
  const { pos } = cameraAt(frame, f);

  const anchors = useMemo(() => {
    const cam = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    cam.position.set(...pos);
    cam.lookAt(0, 0, 0.15);
    cam.updateMatrixWorld();
    return PARTS.map((part, i) => {
      const z = partZ(part, i, f);
      const locked = part.side === 'left' ? new THREE.Vector3(-part.r * 0.82, part.r * 0.5, z) : new THREE.Vector3(part.r * 0.82, part.r * 0.5, z);
      const p = locked.clone().project(cam);
      return { part, x: ((p.x + 1) / 2) * width, y: ((1 - p.y) / 2) * height, z };
    });
  }, [frame, width, height, fps]); // eslint-disable-line react-hooks/exhaustive-deps

  // 标签盒位置：左右分列，锚点纵向排序后最小间距避让
  const labelBoxes = useMemo(() => {
    const boxes = {};
    for (const side of ['left', 'right']) {
      const rows = anchors.filter((a) => a.part.side === side).sort((a, b) => a.y - b.y);
      let prevY = 215;
      for (const row of rows) {
        const y = Math.min(Math.max(row.y, prevY), height - 120);
        boxes[row.part.id] = { x: side === 'left' ? 64 : width - 64, y };
        prevY = y + 72;
      }
    }
    return boxes;
  }, [anchors, width, height]);

  const titleP = interpolate(frame, [0, 24], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg, fontFamily: '"Noto Sans CJK SC","Noto Sans SC",sans-serif' }}>
      <ThreeCanvas width={width} height={height} frame={frame}>
        <LensScene frame={frame} theme={theme} explodeScale={props.explodeScale ?? 1} />
      </ThreeCanvas>
      {/* 引线 + 标签覆盖层 */}
      {labelP > 0.01 ? (
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: 'absolute', inset: 0 }}>
          {anchors.map((a) => {
            const box = labelBoxes[a.part.id];
            const dirSign = a.part.side === 'left' ? -1 : 1; // WP13: 向外展开指向各自标签（原符号写反导致向内穿插）
            const stubX = a.x + dirSign * 46;
            const edgeX = a.part.side === 'left' ? box.x + 196 : box.x - 196;
            const midX = stubX + dirSign * Math.max(18, Math.abs(edgeX - stubX) * 0.45);
            return (
              <g key={a.part.id} opacity={labelP}>
                <polyline points={`${a.x},${a.y} ${stubX},${a.y} ${midX},${box.y} ${edgeX},${box.y}`} fill="none" stroke={theme.muted} strokeWidth={1.6} opacity={0.75} />
                <circle cx={a.x} cy={a.y} r={4.5} fill={theme.accent2} />
              </g>
            );
          })}
        </svg>
      ) : null}
      {anchors.map((a) => {
        const box = labelBoxes[a.part.id];
        return (
          <div
            key={a.part.id}
            style={{
              position: 'absolute',
              left: a.part.side === 'left' ? box.x : box.x - 196,
              top: box.y - 26,
              width: 196,
              opacity: labelP,
              textAlign: a.part.side === 'left' ? 'left' : 'right',
            }}
          >
            <div style={{ color: theme.fg, fontSize: 27, fontWeight: 700 }}>{a.part.name}</div>
            <div style={{ color: theme.muted, fontSize: 15, letterSpacing: '0.28em', marginTop: 4 }}>{a.part.en}</div>
          </div>
        );
      })}
      <div style={{ position: 'absolute', top: 44, left: 64, opacity: titleP }}>
        <div style={{ color: theme.accent, fontSize: 20, letterSpacing: '0.4em', fontWeight: 700 }}>PRODUCT ANATOMY</div>
        <div style={{ color: theme.fg, fontSize: 42, fontWeight: 800, marginTop: 10 }}>{props.title ?? '精密镜头组 · 解剖'}</div>
        <div style={{ color: theme.muted, fontSize: 22, marginTop: 8 }}>{props.subtitle ?? '合拢 — 爆炸拆解 — 复位'}</div>
      </div>
    </AbsoluteFill>
  );
};
