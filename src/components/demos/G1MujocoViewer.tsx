import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

type SimMode = 'stand' | 'wave' | 'squat' | 'ragdoll';

interface Props {
  /** 是否允许滚轮缩放（首页默认关闭以免打断面试官上下滚动页面，项目详页开启） */
  enableWheelZoom?: boolean;
  heightClass?: string;
}

let cachedMujocoPromise: Promise<any> | null = null;
let cachedPackPromise: Promise<Uint8Array> | null = null;

async function loadMujocoRuntime() {
  if (!cachedMujocoPromise) {
    const nativeImport = new Function('u', 'return import(u)') as (url: string) => Promise<any>;
    const fullUrl = new URL('/vendor/mujoco_wasm.js', window.location.origin).href;
    cachedMujocoPromise = nativeImport(fullUrl).then((m) => m.default());
  }
  return cachedMujocoPromise;
}

async function loadModelPack(): Promise<Uint8Array> {
  if (!cachedPackPromise) {
    cachedPackPromise = (async () => {
      const resp = await fetch('/models/unitree_g1/g1_model.pack');
      if (!resp.ok) throw new Error(`模型资源加载失败 (${resp.status})`);
      const buf = await resp.arrayBuffer();
      const head = new Uint8Array(buf, 0, 2);
      if (head[0] === 0x1f && head[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream('gzip');
        const decompressed = await new Response(new Blob([buf]).stream().pipeThrough(ds)).arrayBuffer();
        return new Uint8Array(decompressed);
      }
      return new Uint8Array(buf);
    })();
  }
  return cachedPackPromise;
}

export default function G1MujocoViewer({
  enableWheelZoom = false,
  heightClass = 'h-[390px] sm:h-[430px]',
}: Props) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [mode, setMode] = useState<SimMode>('stand');
  const [simInfo, setSimInfo] = useState({ hz: 500, pelvisZ: '0.79', pushTip: '' });

  const modeRef = useRef<SimMode>('stand');
  const pushQueueRef = useRef<{ bodyId: number; fx: number; fy: number; fz: number; until: number } | null>(null);
  const resetReqRef = useRef(false);

  const handleMode = (next: SimMode) => {
    if (modeRef.current === 'ragdoll' && next !== 'ragdoll') {
      resetReqRef.current = true;
    }
    modeRef.current = next;
    setMode(next);
  };

  const triggerTorsoPush = () => {
    const angle = (Math.random() - 0.5) * 1.2;
    const mag = 38;
    pushQueueRef.current = {
      bodyId: -1, // -1 表示默认推躯干 torso_link
      fx: -Math.cos(angle) * mag,
      fy: Math.sin(angle) * mag,
      fz: 4,
      until: performance.now() + 130,
    };
    setSimInfo((prev) => ({ ...prev, pushTip: '已向躯干施加 38N 水平脉冲扰动' }));
  };

  const triggerReset = () => {
    modeRef.current = 'stand';
    setMode('stand');
    resetReqRef.current = true;
    setSimInfo((prev) => ({ ...prev, pushTip: '已复位至平衡站立关键帧' }));
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let controls: OrbitControls | null = null;
    let resizeObs: ResizeObserver | null = null;
    let mjInstance: any = null;
    let mjModel: any = null;
    let mjData: any = null;
    const mountDir = `/g1_${Math.random().toString(36).slice(2, 8)}`;

    (async () => {
      try {
        const [mj, packBytes] = await Promise.all([loadMujocoRuntime(), loadModelPack()]);
        if (disposed) return;
        mjInstance = mj;

        // 解包虚拟文件系统
        const view = new DataView(packBytes.buffer, packBytes.byteOffset, packBytes.byteLength);
        const headerLen = view.getUint32(0, true);
        const headerJson = new TextDecoder().decode(packBytes.subarray(4, 4 + headerLen));
        const entries: Array<{ path: string; offset: number; length: number }> = JSON.parse(headerJson);
        const dataStart = 4 + headerLen;

        mj.FS.mkdir(mountDir);
        mj.FS.mount(mj.MEMFS, { root: '.' }, mountDir);
        mj.FS.mkdir(`${mountDir}/assets`);
        for (const entry of entries) {
          const slice = packBytes.subarray(dataStart + entry.offset, dataStart + entry.offset + entry.length);
          mj.FS.writeFile(`${mountDir}/${entry.path}`, slice);
        }

        mjModel = mj.MjModel.loadFromXML(`${mountDir}/scene.xml`);
        mjData = new mj.MjData(mjModel);
        mj.mj_resetDataKeyframe(mjModel, mjData, 0);
        mj.mj_forward(mjModel, mjData);

        const torsoBodyId = mj.mj_name2id(mjModel, mj.mjtObj.mjOBJ_BODY.value, 'torso_link');
        const baseCtrl = Float64Array.from(mjData.ctrl);

        // 初始化 Three.js 场景（采用与 ROS / MuJoCo 一致的 Z 轴向上右手系）
        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0x0f1216);

        const width = container.clientWidth || 520;
        const height = container.clientHeight || 400;
        const camera = new THREE.PerspectiveCamera(36, width / height, 0.05, 30);
        camera.up.set(0, 0, 1);
        camera.position.set(1.78, -1.28, 1.02);

        renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(width, height);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.08;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;

        container.innerHTML = '';
        container.appendChild(renderer.domElement);

        controls = new OrbitControls(camera, renderer.domElement);
        controls.target.set(0, 0, 0.68);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.enablePan = false;
        controls.enableZoom = enableWheelZoom;
        controls.minDistance = 1.1;
        controls.maxDistance = 3.8;
        controls.maxPolarAngle = Math.PI * 0.52;
        controls.update();

        // 灯光：克制的三点工业摄影棚布光
        const hemi = new THREE.HemisphereLight(0xdbe6f0, 0x1b2028, 0.85);
        hemi.position.set(0, 0, 3);
        scene.add(hemi);

        const keyLight = new THREE.DirectionalLight(0xffffff, 1.85);
        keyLight.position.set(2.2, -1.8, 3.2);
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(1024, 1024);
        keyLight.shadow.camera.near = 0.5;
        keyLight.shadow.camera.far = 8;
        keyLight.shadow.bias = -0.0005;
        scene.add(keyLight);

        const rimLight = new THREE.DirectionalLight(0x4cc3a6, 0.65);
        rimLight.position.set(-2.0, 1.8, 1.6);
        scene.add(rimLight);

        // 地面接触阴影圆盘与极坐标刻度环
        const shadowPlane = new THREE.Mesh(
          new THREE.CircleGeometry(2.2, 48),
          new THREE.MeshStandardMaterial({ color: 0x12161b, roughness: 0.92, metalness: 0.05 }),
        );
        shadowPlane.receiveShadow = true;
        scene.add(shadowPlane);

        const gridHelper = new THREE.PolarGridHelper(1.35, 12, 5, 64, 0x26303a, 0x1b222a);
        gridHelper.rotation.x = Math.PI / 2;
        gridHelper.position.z = 0.001;
        scene.add(gridHelper);

        // 构建 35 个 STL 刚体网格（按 meshId 复用 BufferGeometry）
        const geometries = new Map<number, THREE.BufferGeometry>();
        for (let mid = 0; mid < mjModel.nmesh; mid++) {
          const va = mjModel.mesh_vertadr[mid];
          const vn = mjModel.mesh_vertnum[mid];
          const fa = mjModel.mesh_faceadr[mid];
          const fn = mjModel.mesh_facenum[mid];

          const positions = new Float32Array(mjModel.mesh_vert.subarray(va * 3, (va + vn) * 3));
          const indices = new Uint32Array(mjModel.mesh_face.subarray(fa * 3, (fa + fn) * 3));

          const geom = new THREE.BufferGeometry();
          geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
          geom.setIndex(new THREE.BufferAttribute(indices, 1));
          geom.computeVertexNormals();
          geometries.set(mid, geom);
        }

        const matBlack = new THREE.MeshStandardMaterial({
          color: 0x232830,
          roughness: 0.46,
          metalness: 0.28,
        });
        const matMetal = new THREE.MeshStandardMaterial({
          color: 0xb5bec9,
          roughness: 0.34,
          metalness: 0.64,
        });

        const visualGeoms: Array<{ geomId: number; bodyId: number; mesh: THREE.Mesh }> = [];
        const pickTargets: THREE.Object3D[] = [];

        for (let g = 0; g < mjModel.ngeom; g++) {
          // group 2 为 G1 视觉高精度网格
          if (mjModel.geom_group[g] !== 2) continue;
          const mid = mjModel.geom_dataid[g];
          const bufGeom = geometries.get(mid);
          if (!bufGeom) continue;

          const matId = mjModel.geom_matid[g];
          const material = matId === 0 ? matBlack : matMetal;
          const mesh = new THREE.Mesh(bufGeom, material);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.matrixAutoUpdate = false;
          mesh.userData = { geomId: g, bodyId: mjModel.geom_bodyid[g] };

          scene.add(mesh);
          visualGeoms.push({ geomId: g, bodyId: mjModel.geom_bodyid[g], mesh });
          pickTargets.push(mesh);
        }

        // 点击机身任意连杆施加真实物理脉冲推力
        const raycaster = new THREE.Raycaster();
        const pointerDown = { x: 0, y: 0, t: 0 };
        const onPointerDown = (ev: PointerEvent) => {
          pointerDown.x = ev.clientX;
          pointerDown.y = ev.clientY;
          pointerDown.t = performance.now();
        };
        const onPointerUp = (ev: PointerEvent) => {
          const dist = Math.hypot(ev.clientX - pointerDown.x, ev.clientY - pointerDown.y);
          if (dist > 5 || performance.now() - pointerDown.t > 320 || !renderer) return;
          const rect = renderer.domElement.getBoundingClientRect();
          const ndc = new THREE.Vector2(
            ((ev.clientX - rect.left) / rect.width) * 2 - 1,
            -((ev.clientY - rect.top) / rect.height) * 2 + 1,
          );
          raycaster.setFromCamera(ndc, camera);
          const hits = raycaster.intersectObjects(pickTargets, false);
          if (hits.length > 0) {
            const hitBody = hits[0].object.userData.bodyId ?? torsoBodyId;
            const dir = raycaster.ray.direction.clone().setZ(0.08).normalize();
            const force = 34;
            pushQueueRef.current = {
              bodyId: hitBody,
              fx: dir.x * force,
              fy: dir.y * force,
              fz: dir.z * force,
              until: performance.now() + 120,
            };
            const linkName = mj.mj_id2name(mjModel, mj.mjtObj.mjOBJ_BODY.value, hitBody) || 'torso_link';
            setSimInfo((prev) => ({ ...prev, pushTip: `已点击施力：${linkName} (34N)` }));
          }
        };

        renderer.domElement.addEventListener('pointerdown', onPointerDown);
        renderer.domElement.addEventListener('pointerup', onPointerUp);

        resizeObs = new ResizeObserver(() => {
          if (!container || !renderer) return;
          const w = container.clientWidth;
          const h = container.clientHeight;
          if (w > 0 && h > 0) {
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h);
          }
        });
        resizeObs.observe(container);

        setStatus('ready');

        const timestep = mjModel.opt.timestep || 0.002;
        const disableActBit = mj.mjtDisableBit.mjDSBL_ACTUATION.value;
        let lastFrame = performance.now();
        let uiTick = 0;

        const animate = (now: number) => {
          if (disposed || !renderer || !mjModel || !mjData) return;
          rafId = requestAnimationFrame(animate);

          if (resetReqRef.current) {
            resetReqRef.current = false;
            mjModel.opt.disableflags &= ~disableActBit;
            mj.mj_resetDataKeyframe(mjModel, mjData, 0);
            mj.mj_forward(mjModel, mjData);
          }

          const currentMode = modeRef.current;
          if (currentMode === 'ragdoll') {
            mjModel.opt.disableflags |= disableActBit;
          } else {
            mjModel.opt.disableflags &= ~disableActBit;
          }

          const dtWall = Math.min((now - lastFrame) / 1000, 0.035);
          lastFrame = now;
          const steps = Math.max(1, Math.min(18, Math.round(dtWall / timestep)));

          // 清空外力并按需注入脉冲扰动
          mjData.xfrc_applied.fill(0);
          const push = pushQueueRef.current;
          if (push && now < push.until) {
            const targetBody = push.bodyId > 0 ? push.bodyId : torsoBodyId;
            mjData.xfrc_applied[targetBody * 6 + 0] = push.fx;
            mjData.xfrc_applied[targetBody * 6 + 1] = push.fy;
            mjData.xfrc_applied[targetBody * 6 + 2] = push.fz;
          }

          for (let s = 0; s < steps; s++) {
            const t = mjData.time;
            for (let i = 0; i < baseCtrl.length; i++) {
              mjData.ctrl[i] = baseCtrl[i];
            }
            if (currentMode === 'wave') {
              // 右臂抬起挥手 + 左臂微张平衡配重
              mjData.ctrl[22] = -0.78;
              mjData.ctrl[23] = -0.56;
              mjData.ctrl[24] = -0.18;
              mjData.ctrl[25] = 0.56 + 0.36 * Math.sin(t * 6.5);
              mjData.ctrl[26] = 0.25 * Math.cos(t * 6.5);
              mjData.ctrl[15] = 0.24;
              mjData.ctrl[16] = 0.28;
            } else if (currentMode === 'squat') {
              // 双腿对称深蹲（保持质心投影落在双足支撑多边形中心）
              const phase = 0.5 - 0.5 * Math.cos(t * 2.8);
              mjData.ctrl[0] = -0.42 * phase;
              mjData.ctrl[3] = 0.84 * phase;
              mjData.ctrl[4] = -0.42 * phase;
              mjData.ctrl[6] = -0.42 * phase;
              mjData.ctrl[9] = 0.84 * phase;
              mjData.ctrl[10] = -0.42 * phase;
              mjData.ctrl[15] = 0.2 - 0.35 * phase;
              mjData.ctrl[22] = 0.2 - 0.35 * phase;
            }
            mj.mj_step(mjModel, mjData);
          }

          // 同步 MuJoCo 刚体世界位姿至 Three.js 网格
          const xpos = mjData.geom_xpos;
          const xmat = mjData.geom_xmat;
          for (let i = 0; i < visualGeoms.length; i++) {
            const { geomId, mesh } = visualGeoms[i];
            const p = geomId * 3;
            const m = geomId * 9;
            mesh.matrix.set(
              xmat[m + 0], xmat[m + 1], xmat[m + 2], xpos[p + 0],
              xmat[m + 3], xmat[m + 4], xmat[m + 5], xpos[p + 1],
              xmat[m + 6], xmat[m + 7], xmat[m + 8], xpos[p + 2],
              0, 0, 0, 1,
            );
          }

          uiTick++;
          if (uiTick % 15 === 0) {
            setSimInfo((prev) => ({
              ...prev,
              hz: Math.round(1 / timestep),
              pelvisZ: Number(mjData.qpos[2]).toFixed(2),
            }));
          }

          controls?.update();
          renderer.render(scene, camera);
        };

        rafId = requestAnimationFrame(animate);
      } catch (err: any) {
        if (!disposed) {
          setStatus('error');
          setErrorMsg(err?.message || 'MuJoCo 仿真初始化异常');
        }
      }
    })();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObs?.disconnect();
      controls?.dispose();
      renderer?.dispose();
      try {
        mjData?.delete();
        mjModel?.delete();
        mjInstance?.FS?.unmount(mountDir);
      } catch {
        // 忽略卸载清理异常
      }
    };
  }, [enableWheelZoom]);

  const modeButtons: Array<{ key: SimMode; label: string }> = [
    { key: 'stand', label: '平衡站立' },
    { key: 'wave', label: '挥手致意' },
    { key: 'squat', label: '深蹲屈膝' },
    { key: 'ragdoll', label: '卸力倒地' },
  ];

  return (
    <div className="overflow-hidden rounded-xl border border-ink-700 bg-ink-900">
      {/* 顶部极简控制状态栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-700/80 px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2.5">
          <span
            className={`h-2 w-2 rounded-full ${
              status === 'ready' ? 'bg-accent' : status === 'error' ? 'bg-warn' : 'animate-pulse bg-muted'
            }`}
          />
          <span className="font-medium text-fg">宇树 G1 实时物理仿真</span>
          <span className="hidden font-mono text-muted sm:inline">MuJoCo WASM · 29 自由度 · {simInfo.hz}Hz</span>
        </div>
        <span className="font-mono text-[11px] text-muted">
          {status === 'ready' ? `骨盆高度 ${simInfo.pelvisZ}m` : '正在加载刚体动力学模型...'}
        </span>
      </div>

      {/* 3D 物理画布区 */}
      <div className={`relative w-full bg-[#0f1216] ${heightClass}`}>
        <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

        {status === 'loading' && (
          <div className="absolute inset-0 grid place-items-center bg-[#0f1216] text-center">
            <div>
              <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-ink-600 border-t-accent" />
              <p className="mt-3 text-xs text-muted">正在加载宇树 G1 网格与 MuJoCo WebAssembly 求解器...</p>
            </div>
          </div>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 grid place-items-center bg-[#0f1216] p-6 text-center">
            <div>
              <p className="text-sm text-fg">仿真场景未能加载</p>
              <p className="mt-1 text-xs text-muted">{errorMsg}</p>
            </div>
          </div>
        )}

        {status === 'ready' && (
          <>
            <div className="pointer-events-none absolute left-3 top-3 rounded bg-ink-950/75 px-2.5 py-1 text-[11px] text-muted backdrop-blur-sm">
              {simInfo.pushTip || '拖拽旋转视角 · 点击机器人任意部位施加物理推力'}
            </div>

            <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {modeButtons.map((b) => (
                  <button
                    key={b.key}
                    type="button"
                    onClick={() => handleMode(b.key)}
                    className={`rounded border px-2.5 py-1 text-xs transition-colors ${
                      mode === b.key
                        ? 'border-accent/70 bg-accent/15 font-medium text-accent'
                        : 'border-ink-600 bg-ink-950/85 text-muted hover:text-fg'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={triggerTorsoPush}
                  className="rounded border border-ink-600 bg-ink-950/85 px-2.5 py-1 text-xs text-fg transition-colors hover:border-accent/60 hover:text-accent"
                >
                  推力扰动
                </button>
                <button
                  type="button"
                  onClick={triggerReset}
                  className="rounded border border-ink-600 bg-ink-950/85 px-2.5 py-1 text-xs text-muted transition-colors hover:text-fg"
                >
                  复位
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
