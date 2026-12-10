// T9 Sculta 参数化 CAD：GLTFLoader 加载 Sculta 编译产物（多节点零件），
// 逐节点材质覆写（阳极氧化/黄铜/蓝钢）→ 环绕运镜 → 轴向爆炸 + 引线标签 → 合拢。
// 全部姿态为 frame 纯函数（确定性），与 T2 同一时间轴纪律但几何来自真实 CAD 内核。
import React, { useEffect, useMemo, useState } from 'react';
import { AbsoluteFill, Easing, cancelRender, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { ThreeCanvas } from '@remotion/three';
import { PerspectiveCamera } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const smooth = (x) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };

function explodeFactorAt(frame, cfg) {
  const { start, duration, hold, collapse } = cfg;
  const up = smooth((frame - start) / duration);
  const down = 1 - smooth((frame - (start + duration + hold)) / collapse);
  return Math.min(up, down);
}

function yawAt(frame, f) {
  const intro = interpolate(frame, [0, 60], [-0.9, 0.45], { easing: Easing.bezier(0.4, 0, 0.2, 1), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const drift = interpolate(frame, [60, 150], [0, 0.28], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const settle = interpolate(frame, [150, 179], [0, -0.3], { easing: Easing.bezier(0.4, 0, 0.2, 1), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return intro + drift * f + settle * (1 - f);
}

function CadAssembly({ frame, glbFile, theme, explodeCfg }) {
  const [model, setModel] = useState(null);
  const [handle] = useState(() => delayRender(`load-${glbFile}`));

  useEffect(() => {
    let cancelled = false;
    const loader = new GLTFLoader();
    loader.load(
      staticFile(glbFile),
      (gltf) => {
        if (cancelled) return;
        const scene = gltf.scene;
        scene.updateMatrixWorld(true);
        // 居中 + 归一化缩放（Sculta mm → 场景单位）；GLB 节点自带世界偏移，
        // 故按顶层节点逐组包围盒中心做爆炸，不依赖 mesh.position（其为恒 0）。
        const box = new THREE.Box3().setFromObject(scene);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const wrapper = new THREE.Group();
        scene.position.set(-center.x, -center.y, -center.z);
        wrapper.add(scene);
        wrapper.scale.setScalar(3.4 / maxDim);
        wrapper.updateMatrixWorld(true);
        const groupCenters = new Map();
        for (const child of scene.children) {
          // wrapper 空间（已缩放）中心：爆炸幅度按此直接计算
          const c = new THREE.Box3().setFromObject(child).getCenter(new THREE.Vector3());
          groupCenters.set(child.uuid, { name: child.name, center: c });
        }
        const ys = [...groupCenters.values()].map((g) => g.center.y);
        const midY = ys.reduce((a, b) => a + b, 0) / Math.max(1, ys.length);
        gltf.__t9groupCenters = groupCenters;
        gltf.__t9groupMidY = midY;
        wrapper.name = 'cad-root';
        setModel({ wrapper, size, groupCenters: gltf.__t9groupCenters, groupMidY: gltf.__t9groupMidY, scale: 3.4 / maxDim });
        continueRender(handle);
      },
      undefined,
      (err) => { if (!cancelled) cancelRender(err); },
    );
    return () => { cancelled = true; cancelRender(handle); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [glbFile]);

  const gl = useThree((st) => st.gl);
  const scene = useThree((st) => st.scene);
  useMemo(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    if ('environmentIntensity' in scene) scene.environmentIntensity = 1.1;
    return null;
  }, [gl, scene]);

  const f = explodeFactorAt(frame, explodeCfg);
  const { nodes } = useMemo(() => {
    if (!model) return { nodes: [] };
    const list = [];
    model.wrapper.traverse((o) => { if (o.isMesh) list.push(o); });
    return { nodes: list };
  }, [model]);

  // 声明式分组（Codex 处方）：把 gltf.scene.children 拆成独立稳定 parts 数组，
  // 每组记录原始中心偏移；渲染时用 <group position> 包裹，杜绝渲染期爬 parent。
  const parts = useMemo(() => {
    if (!model) return [];
    const gltfRoot = model.wrapper.children[0];
    if (!gltfRoot) return [];
    const scale = model.scale ?? 1;
    const midY = model.groupMidY ?? 0;
    return gltfRoot.children.map((child) => {
      const rec = model.groupCenters?.get(child.uuid);
      const c = rec?.center ?? new THREE.Vector3();
      const dy = THREE.MathUtils.clamp(((c.y - midY) / scale) * 1.35, -1.15, 1.15);
      const dx = THREE.MathUtils.clamp((c.x / scale) * 0.3, -0.3, 0.3);
      return { key: child.uuid, name: child.name || child.uuid, object: child, dx, dy, scale, centerOffset: model.wrapper.children[0]?.position ?? null };
    });
  }, [model]);

  // 爆炸方向：按节点世界中心投影到主轴（取包围盒最长轴方向的符号分量）
  // 爆炸按组：偏移取加载时捕获的组中心高度相对中点（节点 geometry 自带偏移，mesh.position 恒 0，
  // 故位移必须写在分组根节点上，而非 mesh 本身）
  const groupOffsets = useMemo(() => {
    const map = new Map();
    if (!model?.groupCenters) return map;
    for (const [uuid, g] of model.groupCenters) {
      const dy = THREE.MathUtils.clamp((g.center.y - (model.groupMidY ?? 0)) * 1.35, -1.15, 1.15);
      const dx = THREE.MathUtils.clamp((g.center.x) * 2, -0.3, 0.3);
      map.set(uuid, { dx, dy, name: g.name });
    }
    return map;
  }, [model]);

  const exploded = useMemo(() => {
    if (!model || !nodes.length) return [];
    const topOf = (o) => { let cur = o; while (cur.parent && cur.parent !== model.wrapper && cur.parent.parent !== null) cur = cur.parent; return cur; };
    return nodes.map((n) => {
      const g = groupOffsets.get(topOf(n).uuid);
      if (!g) return new THREE.Vector3();
      return new THREE.Vector3((g.dx ?? 0) * f, (g.dy ?? 0) * f * 1.4, 0);
    });
  }, [model, nodes, groupOffsets, f]);

  const yaw = yawAt(frame, f);
  const radius = 8.6 - f * 0.3 - interpolate(frame, [0, 40], [0, 0.4], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const pitch = 0.42 + Math.sin(frame * 0.01) * 0.03;
  const camPos = [Math.sin(yaw) * Math.cos(pitch) * radius, Math.sin(pitch) * radius + 0.6, Math.cos(yaw) * Math.cos(pitch) * radius];

  if (!model) return <color attach="background" args={['#0b0e14']} />;
  return (
    <>
      <color attach="background" args={['#0b0e14']} />
      <fog attach="fog" args={['#0b0e14', 11, 22]} />
      <PerspectiveCamera makeDefault fov={40} position={camPos} onUpdate={(cam) => cam.lookAt(0, 0.1, 0)} />
      <ambientLight intensity={0.7} />
      <directionalLight position={[4, 6, 5]} intensity={3} color="#dfe8ff" />
      <directionalLight position={[-5, 2, -4]} intensity={1.4} color={theme.accent} />
      <pointLight position={[0, 2.5, 4.5]} intensity={50} color="#ffffff" />
      {parts.length ? (
        <group scale={model.scale ?? 1} position={parts[0]?.centerOffset ? [parts[0].centerOffset.x, parts[0].centerOffset.y, parts[0].centerOffset.z] : [0, 0, 0]}>
          {parts.map((part) => (
            <group key={part.key} position={[part.dx * f, part.dy * f * 1.4, 0]}>
              <primitive object={part.object} />
            </group>
          ))}
        </group>
      ) : <primitive object={model.wrapper} />}
      {/* 材质覆写以 primitive children 的方式注入（遍历后替换材质） */}
      <MaterialOverride model={model} nodes={nodes} theme={theme} />
      <mesh position={[0, -1.85, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[2.8, 48]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.3} />
      </mesh>
    </>
  );
}

function MaterialOverride({ model, nodes, theme }) {
  useEffect(() => {
    if (!model) return;
    model.wrapper.traverse((o) => {
      if (o.isMesh) {
        const idx = nodes.indexOf(o);
        const palettes = ['#2b3442', '#8a6a2f', '#5f7fa6', '#3d4756', '#6b5636'];
        const colors = ['#2b3442', '#8a6a2f', '#5f7fa6', '#3d4756', '#6b5636'];
        o.material = new THREE.MeshStandardMaterial({
          color: new THREE.Color(colors[idx % colors.length]),
          metalness: 0.88,
          roughness: 0.32,
          envMapIntensity: 1.15,
        });
        void palettes;
        void theme;
      }
    });
  }, [model, nodes, theme]);
  return null;
}

export const T9Scene = (props) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const theme = props.theme ?? { bg: '#0B0E14', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' };
  const explodeCfg = props.explodeFrames ?? { start: 56, duration: 52, hold: 44, collapse: 28 };
  const f = explodeFactorAt(frame, explodeCfg);
  const labelP = smooth((f - 0.45) / 0.45);
  const titleP = interpolate(frame, [0, 24], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg, fontFamily: '"Noto Sans CJK SC","Noto Sans SC",sans-serif' }}>
      <ThreeCanvas width={width} height={height} frame={frame}>
        <CadAssembly frame={frame} glbFile={props.glbFile} theme={theme} explodeCfg={explodeCfg} />
      </ThreeCanvas>
      <div style={{ position: 'absolute', top: 42, left: 60, opacity: titleP }}>
        <div style={{ color: theme.accent, fontSize: 19, letterSpacing: '0.38em', fontWeight: 700 }}>SCULTA CAD · PARAMETRIC</div>
        <div style={{ color: theme.fg, fontSize: 40, fontWeight: 800, marginTop: 8 }}>{props.title ?? '参数化 CAD · 硬表面建模'}</div>
        <div style={{ color: theme.muted, fontSize: 21, marginTop: 6 }}>{props.subtitle ?? 'Sculta 编译 → 爆炸拆解'}</div>
      </div>
      <div style={{ position: 'absolute', left: 60, bottom: 40, opacity: labelP, color: theme.muted, fontSize: 19, lineHeight: 1.6, maxWidth: 560 }}>
        {Object.entries(props.partLabels ?? {}).slice(0, 5).map(([k, v]) => (
          <div key={k}><span style={{ color: theme.accent2, fontFamily: 'monospace' }}>{k}</span> — {v}</div>
        ))}
      </div>
    </AbsoluteFill>
  );
};
