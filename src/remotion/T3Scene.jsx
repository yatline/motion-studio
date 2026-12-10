// T3 3D 物理 + 粒子 + 电影后期：Rapier 确定性预计算（逐帧从 t=0 以固定 dt 步进到本帧，严禁实时 delta）、
// three.quarks 粒子（种子随机 + 同样逐帧预步进）、postprocessing Bloom。
// 无独显走 SwiftShader 软件渲染（本组件在无头 Chrome 内由 CanvasForRemotion 驱动）。
import React, { useEffect, useMemo, useState } from 'react';
import { AbsoluteFill, cancelRender, continueRender, delayRender, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { ThreeCanvas } from '@remotion/three';
import { PerspectiveCamera } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { ParticleSystem, ParticleEmitter, BatchedRenderer, PointEmitter, ConstantValue, ConstantColor, GravityForce, ColorOverLife, RenderMode } from 'three.quarks';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BALL_DEFS = [
  { x: -1.9, y: 6.4, z: -1.2, r: 0.42, color: '#5b8cff' },
  { x: -0.9, y: 7.6, z: 0.8, r: 0.34, color: '#f0b24a' },
  { x: 0.2, y: 6.1, z: -0.4, r: 0.5, color: '#7fe0c3' },
  { x: 1.3, y: 7.9, z: 1.1, r: 0.3, color: '#ff8fb2' },
  { x: 2.1, y: 6.7, z: -1.5, r: 0.45, color: '#5b8cff' },
  { x: -1.4, y: 8.6, z: 1.6, r: 0.28, color: '#f0b24a' },
  { x: 0.9, y: 8.9, z: -1.8, r: 0.38, color: '#b79aff' },
  { x: -2.3, y: 7.2, z: 0.6, r: 0.31, color: '#7fe0c3' },
  { x: 1.9, y: 8.3, z: 0.2, r: 0.26, color: '#ff8fb2' },
];

function simulatePhysics(frame) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(7, 0.5, 7).setRestitution(0.32).setFriction(0.9), ground);
  const wall = (x, z, hx, hz) => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, 1.6, z));
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, 1.6, hz).setRestitution(0.55).setFriction(0.4), body);
  };
  wall(-3.4, 0, 0.3, 3.4); wall(3.4, 0, 0.3, 3.4); wall(0, -3.4, 3.4, 0.3); wall(0, 3.4, 3.4, 0.3);
  const bodies = BALL_DEFS.map((d, i) => {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(d.x, d.y, d.z)
        .setLinvel(Math.sin(i * 2.3) * 0.7, 0, Math.cos(i * 1.7) * 0.7)
        .setAngvel({ x: Math.sin(i * 3.1), y: i * 0.4, z: Math.cos(i * 2.2) }),
    );
    world.createCollider(RAPIER.ColliderDesc.ball(d.r).setRestitution(0.86).setFriction(0.35), body);
    return body;
  });
  // 确定性预计算：固定 dt 步进 frame*2 次（30fps 帧 = 2 个 1/60 子步），与渲染顺序/线程无关
  const steps = frame * 2;
  for (let s = 0; s < steps; s++) world.step();
  const snap = bodies.map((b) => ({ p: b.translation(), q: b.rotation() }));
  world.free();
  return snap;
}

function simulateParticles(frame) {
  const originalRandom = Math.random;
  Math.random = mulberry32(2026);
  try {
    const material = new THREE.MeshBasicMaterial({
      color: 0xffc46b,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const system = new ParticleSystem({
      duration: 2.4,
      looping: true,
      shape: new PointEmitter(),
      startLife: new ConstantValue(1.7),
      startSpeed: new ConstantValue(1.6),
      startSize: new ConstantValue(0.22),
      startColor: new ConstantColor(new THREE.Color(1.0, 0.72, 0.3)),
      emissionOverTime: new ConstantValue(110),
      renderMode: RenderMode.Mesh,
      instancingGeometry: new THREE.SphereGeometry(0.085, 8, 6),
      material,
      behaviors: [new GravityForce(new THREE.Vector3(0, -1.4, 0))],
    });
    const emitter = new ParticleEmitter(system);
    emitter.position.set(-1.2, 4.6, -0.6);
    emitter.updateMatrixWorld(true);
    system.play();
    const batch = new BatchedRenderer();
    batch.addSystem(system);
    for (let s = 0; s < frame; s++) batch.update(1 / 30);
    batch.traverse((o) => { o.frustumCulled = false; });
    return { batch, emitter };
  } finally {
    Math.random = originalRandom;
  }
}

// 手工后期通道：@react-three/postprocessing 的 EffectComposer 与 @remotion/three
// sequencer 时序不兼容（实测全黑帧），改用 three addons 同名管线在 useFrame 优先级 1 接管渲染。
function Postfx({ camPos, target }) {
  const gl = useThree((st) => st.gl);
  const scene = useThree((st) => st.scene);
  const camera = useThree((st) => st.camera);
  const size = useThree((st) => st.size);
  const { composer, renderPass } = useMemo(() => {
    const c = new EffectComposer(gl);
    const rp = new RenderPass(scene, camera);
    c.addPass(rp);
    const bloom = new UnrealBloomPass(new THREE.Vector2(size.width, size.height), 0.45, 0.45, 0.5);
    c.addPass(bloom);
    c.addPass(new OutputPass());
    return { composer: c, renderPass: rp };
  }, [gl, scene, camera]);
  useEffect(() => {
    composer.setSize(size.width, size.height);
  }, [composer, size]);
  const ownCamera = useMemo(() => new THREE.PerspectiveCamera(42, size.width / size.height, 0.1, 100), [size.width, size.height]);
  useFrame(() => {
    // 不依赖 drei PerspectiveCamera 的注册时序：每帧用自有相机（与无后期路径同参数）驱动 RenderPass
    ownCamera.position.set(camPos[0], camPos[1], camPos[2]);
    ownCamera.lookAt(target[0], target[1], target[2]);
    ownCamera.aspect = size.width / size.height;
    ownCamera.updateProjectionMatrix();
    ownCamera.updateMatrixWorld();
    renderPass.camera = ownCamera;
    composer.render();
  }, 1);
  return null;
}

// 解析火花层（确定性）：quarks 系统在 @remotion/three sequencer 下四种渲染模式均不呈现（见 STATE），
// 本层以种子随机 + 解析弹道逐帧算点位，保证成片可见的粒子轨迹与预步进语义一致。
function Sparkles({ frame }) {
  const positions = useMemo(() => {
    const rand = mulberry32(777);
    const count = 260;
    const arr = new Float32Array(count * 3);
    const t = frame / 30;
    const life = 1.7;
    for (let i = 0; i < count; i++) {
      const phase = rand() * life;
      const age = (t + phase) % life;
      const th = rand() * Math.PI * 2;
      const ph = Math.acos(2 * rand() - 1);
      const sp = 1.1 + rand() * 1.3;
      const vx = Math.sin(ph) * Math.cos(th) * sp;
      const vy = Math.sin(ph) * Math.sin(th) * sp;
      const vz = Math.cos(ph) * sp;
      arr[i * 3] = -1.2 + vx * age;
      const rawY = 4.6 + vy * age - 0.7 * age * age;
      arr[i * 3 + 1] = Math.min(rawY, 3.1); // 精修：顶部包络封顶，避左上角标题呼吸区
      arr[i * 3 + 2] = -0.6 + vz * age;
    }
    return arr;
  }, [frame]);
  return (
    <points frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#ffc46b" size={0.13} transparent opacity={0.9} blending={THREE.AdditiveBlending} depthWrite={false} sizeAttenuation />
    </points>
  );
}

function PhysicsScene({ frame, theme, usePostfx }) {
  const balls = useMemo(() => simulatePhysics(frame), [frame]);
  const particles = useMemo(() => simulateParticles(frame), [frame]);
  const edgeLines = useMemo(() => {
    const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(6.8, 3.2, 6.8));
    return <lineSegments geometry={geo} position={[0, 1.6, 0]}><lineBasicMaterial color={theme.accent} transparent opacity={0.5} /></lineSegments>;
  }, [theme.accent]);

  const camX = 6.8 + Math.sin(frame * 0.008) * 0.5;
  const camY = 4.4 + Math.sin(frame * 0.006 + 1) * 0.3;

  return (
    <>
      <color attach="background" args={['#07090e']} />
      <fog attach="fog" args={['#07090e', 13, 24]} />
      <PerspectiveCamera makeDefault fov={42} position={[camX, camY, 8.2]} onUpdate={(cam) => cam.lookAt(0, 1.1, 0)} />
      <ambientLight intensity={0.5} />
      <directionalLight position={[5, 8, 4]} intensity={2.2} color="#e8eeff" />
      <pointLight position={[-4, 3, -3]} intensity={40} color={theme.accent} />
      <pointLight position={[3, 1.5, 3]} intensity={18} color={theme.accent2} />
      {/* 地面与玻璃箱 */}
      <mesh position={[0, -0.26, 0]}>
        <boxGeometry args={[14, 0.5, 14]} />
        <meshStandardMaterial color="#11141a" metalness={0.4} roughness={0.55} />
      </mesh>
      <mesh position={[0, 1.6, 0]}>
        <boxGeometry args={[6.8, 3.2, 6.8]} />
        <meshPhysicalMaterial color="#9fc0ff" transparent opacity={0.07} roughness={0.08} metalness={0} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      {edgeLines}
      {/* 刚体小球（位置来自确定性预计算快照） */}
      {balls
        ? BALL_DEFS.map((d, i) => (
            <mesh key={i} position={[balls[i].p.x, balls[i].p.y, balls[i].p.z]}>
              <sphereGeometry args={[d.r, 36, 24]} />
              <meshStandardMaterial color="#101319" emissive={d.color} emissiveIntensity={1.6} metalness={0.65} roughness={0.28} />
            </mesh>
          ))
        : null}
      {/* 粒子（种子确定性预步进） */}
      <primitive object={particles.batch} />
      <primitive object={particles.emitter} />
      <Sparkles frame={frame} />
      {/* postfx 实验开关：先验证无 EffectComposer 时场景可见性（见 STATE） */}
      {usePostfx ? <Postfx camPos={[camX, camY, 8.2]} target={[0, 1.1, 0]} /> : null}
    </>
  );
}

export const T3Scene = (props) => {
  const frame = useCurrentFrame();
  // Rapier 必须在 Canvas 首次 advance 之前初始化完成（否则空场景帧被捕获）。
  // delayRender 挂起本帧捕获，init 完成后才挂载 ThreeCanvas，子场景第一次 advance 即含小球。
  const [rapierReady, setRapierReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const handle = delayRender('rapier-init');
    RAPIER.init()
      .then(() => {
        if (!cancelled) {
          setRapierReady(true);
          continueRender(handle);
        }
      })
      .catch((e) => {
        if (!cancelled) cancelRender(e);
      });
    return () => {
      cancelled = true;
      cancelRender(handle);
    };
  }, []);
  const { width, height } = useVideoConfig();
  const theme = props.theme ?? { bg: '#07090E', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' };
  const titleP = interpolate(frame, [0, 24], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg, fontFamily: '"Noto Sans CJK SC","Noto Sans SC",sans-serif' }}>
      {rapierReady ? (
        <ThreeCanvas width={width} height={height} frame={frame}>
          <PhysicsScene frame={frame} theme={theme} usePostfx={props.usePostfx} />
        </ThreeCanvas>
      ) : (
        <AbsoluteFill style={{ backgroundColor: theme.bg }} />
      )}
      <div style={{ position: 'absolute', top: 42, left: 60, opacity: titleP }}>
        <div style={{ color: theme.accent, fontSize: 19, letterSpacing: '0.4em', fontWeight: 700 }}>REALTIME PHYSICS · DETERMINISTIC</div>
        <div style={{ color: theme.fg, fontSize: 40, fontWeight: 800, marginTop: 8 }}>{props.title ?? '真实碰撞 · 粒子辉光'}</div>
      </div>
    </AbsoluteFill>
  );
};
