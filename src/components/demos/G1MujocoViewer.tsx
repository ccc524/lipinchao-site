import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { loadG1RuntimeAndAssets } from '../../lib/mujoco/runtime';
import { G1HybridController } from '../../lib/mujoco/policy';
import {
  buildSceneXml,
  getTerrainBoxes,
  TERRAIN_LABELS,
  type TerrainType,
} from '../../lib/mujoco/terrain';

type CameraMode = 'follow' | 'free' | 'fpv';

interface Props {
  /** hero: 首页极简舞台；workbench: 详页完整 Sim-to-Real 动力学实验台 */
  variant?: 'hero' | 'workbench';
  enableWheelZoom?: boolean;
  heightClass?: string;
}

const RIGHT_UPPER_ARM = new Set(['right_shoulder_roll_link', 'right_shoulder_yaw_link']);
const RIGHT_FOREARM = new Set(['right_elbow_link', 'right_wrist_roll_rubber_hand']);
const LEFT_UPPER_ARM = new Set(['left_shoulder_roll_link', 'left_shoulder_yaw_link']);
const LEFT_FOREARM = new Set(['left_elbow_link', 'left_wrist_roll_rubber_hand']);

export default function G1MujocoViewer({
  variant = 'hero',
  enableWheelZoom = false,
  heightClass = 'h-[400px] sm:h-[440px]',
}: Props) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [inView, setInView] = useState(variant === 'hero');
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [loadPct, setLoadPct] = useState(0);
  const [loadStage, setLoadStage] = useState('准备加载物理引擎...');
  const [errorMsg, setErrorMsg] = useState('');

  // 动作与实验台 UI 状态
  const [waving, setWaving] = useState(false);
  const [squatting, setSquatting] = useState(false);
  const [ragdoll, setRagdoll] = useState(false);
  const [terrain, setTerrain] = useState<TerrainType>('flat');
  const [latencyOn, setLatencyOn] = useState(false);
  const [weakTorqueOn, setWeakTorqueOn] = useState(false);
  const [showGrf, setShowGrf] = useState(false);
  const [slowMo, setSlowMo] = useState(false);
  const [camMode, setCamMode] = useState<CameraMode>('follow');
  const [activePad, setActivePad] = useState<string>('');
  const [simSleeping, setSimSleeping] = useState(false);

  const [telemetry, setTelemetry] = useState({
    stateLabel: '平衡待命',
    speed: '0.00',
    pelvisZ: '0.78',
    grfN: 315,
    tip: '',
  });

  // 供 60fps 渲染循环无锁读取的 Refs
  const keysRef = useRef<Set<string>>(new Set());
  const padCmdRef = useRef<{ vx: number; vy: number; wz: number }>({ vx: 0, vy: 0, wz: 0 });
  const autoWalkRef = useRef<{ vx: number; until: number } | null>(null);
  const wavingRef = useRef(false);
  const squatRef = useRef(false);
  const ragdollRef = useRef(false);
  const latencyRef = useRef(false);
  const weakTorqueRef = useRef(false);
  const showGrfRef = useRef(false);
  const slowMoRef = useRef(false);
  const camModeRef = useRef<CameraMode>('follow');
  const hoveredRef = useRef(false);

  const pushReqRef = useRef<{ bodyId: number; fx: number; fy: number; fz: number; until: number } | null>(null);
  const throwReqRef = useRef(false);
  const resetReqRef = useRef(false);
  const terrainReqRef = useRef<TerrainType | null>(null);

  // 视口懒加载监听
  useEffect(() => {
    if (inView) return;
    const el = wrapperRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          obs.disconnect();
        }
      },
      { rootMargin: '240px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [inView]);

  // 键盘 WASD / 方向键监听（不劫持输入框；仅悬停舞台时拦截方向键滚动）
  useEffect(() => {
    const isTyping = () => {
      const tag = document.activeElement?.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || (document.activeElement as HTMLElement)?.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping()) return;
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        if (!hoveredRef.current) return;
        e.preventDefault();
      }
      if (['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        keysRef.current.add(k);
        autoWalkRef.current = null;
        if (ragdollRef.current) {
          ragdollRef.current = false;
          setRagdoll(false);
          resetReqRef.current = true;
        }
        if (squatRef.current) {
          squatRef.current = false;
          setSquatting(false);
        }
      } else if (k === 'r' && hoveredRef.current) {
        triggerReset();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };

    const onBlur = () => {
      keysRef.current.clear();
      padCmdRef.current = { vx: 0, vy: 0, wz: 0 };
      setActivePad('');
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const setPadHold = (name: string, vx: number, vy: number, wz: number) => {
    autoWalkRef.current = null;
    if (ragdollRef.current) {
      ragdollRef.current = false;
      setRagdoll(false);
      resetReqRef.current = true;
    }
    if (squatRef.current && (vx !== 0 || wz !== 0)) {
      squatRef.current = false;
      setSquatting(false);
    }
    padCmdRef.current = { vx, vy, wz };
    setActivePad(name);
  };

  const toggleWave = () => {
    const next = !wavingRef.current;
    wavingRef.current = next;
    setWaving(next);
  };

  const toggleSquat = () => {
    if (ragdollRef.current) {
      ragdollRef.current = false;
      setRagdoll(false);
      resetReqRef.current = true;
    }
    autoWalkRef.current = null;
    const next = !squatRef.current;
    squatRef.current = next;
    setSquatting(next);
  };

  const toggleRagdoll = () => {
    const next = !ragdollRef.current;
    ragdollRef.current = next;
    setRagdoll(next);
    if (!next) {
      resetReqRef.current = true;
    }
  };

  const triggerStepDemo = () => {
    if (ragdollRef.current) {
      ragdollRef.current = false;
      setRagdoll(false);
      resetReqRef.current = true;
    }
    squatRef.current = false;
    setSquatting(false);
    // 点击“迈步演示”让 G1 自主向前闭环行走 3.2 秒后自动收步停稳，方便未按键盘的面试官一键看效果
    autoWalkRef.current = { vx: 0.58, until: performance.now() + 3200 };
    setTelemetry((prev) => ({ ...prev, tip: '正在执行 50Hz LSTM 强化学习闭环行走（也可随时按 WASD 接管）' }));
  };

  const triggerPush = () => {
    const angle = (Math.random() - 0.5) * 1.1;
    const force = 52;
    pushReqRef.current = {
      bodyId: 1,
      fx: -Math.cos(angle) * force,
      fy: Math.sin(angle) * force,
      fz: 6,
      until: performance.now() + 140,
    };
    setTelemetry((prev) => ({ ...prev, tip: '已施加 52N 躯干冲击，唤醒闭环迈步抗推恢复' }));
  };

  const triggerThrowBox = () => {
    throwReqRef.current = true;
    setTelemetry((prev) => ({ ...prev, tip: '已投掷 2.5kg 刚体物块撞击躯干' }));
  };

  const triggerReset = () => {
    ragdollRef.current = false;
    setRagdoll(false);
    squatRef.current = false;
    setSquatting(false);
    autoWalkRef.current = null;
    resetReqRef.current = true;
    setTelemetry((prev) => ({ ...prev, tip: '已复位至初始平衡站立状态' }));
  };

  const switchTerrain = (next: TerrainType) => {
    setTerrain(next);
    ragdollRef.current = false;
    setRagdoll(false);
    squatRef.current = false;
    setSquatting(false);
    terrainReqRef.current = next;
    if (next === 'course') {
      autoWalkRef.current = { vx: 0.58, until: performance.now() + 8500 };
      setTelemetry((prev) => ({ ...prev, tip: '已切换缓坡与三级 3cm 盲踩台阶，自动演示闭环越障（可按 WASD 自由操控）' }));
    } else if (next === 'wet') {
      autoWalkRef.current = { vx: 0.52, until: performance.now() + 4200 };
      setTelemetry((prev) => ({ ...prev, tip: '已切换 μ=0.22 低摩擦湿滑地面，观察脚底打滑时的步态自救' }));
    } else {
      autoWalkRef.current = null;
      setTelemetry((prev) => ({ ...prev, tip: '已切换至标准高附着平地 (μ=0.85)' }));
    }
  };

  useEffect(() => {
    if (!inView) return;
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let controls: OrbitControls | null = null;
    let resizeObs: ResizeObserver | null = null;
    let mj: any = null;
    let model: any = null;
    let data: any = null;
    let forceBuf: any = null;
    const mountDir = `/g1w_${Math.random().toString(36).slice(2, 8)}`;

    setStatus('loading');

    (async () => {
      try {
        const assets = await loadG1RuntimeAndAssets((pct, stg) => {
          if (!disposed) {
            setLoadPct(pct);
            setLoadStage(stg);
          }
        });
        if (disposed) return;

        mj = assets.mj;
        mj.FS.mkdir(mountDir);
        mj.FS.mount(mj.MEMFS, { root: '.' }, mountDir);
        mj.FS.mkdir(`${mountDir}/meshes`);
        for (const entry of assets.entries) {
          mj.FS.writeFile(`${mountDir}/${entry.path}`, entry.data);
        }

        const controller = new G1HybridController(assets.policyWeights);
        forceBuf = new mj.DoubleBuffer(6);

        // 初始化 Three.js Z-up 右手系场景
        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0x0f1216);
        scene.fog = new THREE.FogExp2(0x0f1216, 0.085);

        const width = container.clientWidth || 560;
        const height = container.clientHeight || 420;
        const camera = new THREE.PerspectiveCamera(38, width / height, 0.05, 45);
        camera.up.set(0, 0, 1);
        camera.position.set(1.85, -1.45, 1.08);

        renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(width, height);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.1;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;

        container.innerHTML = '';
        container.appendChild(renderer.domElement);

        controls = new OrbitControls(camera, renderer.domElement);
        controls.target.set(0, 0, 0.68);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.enablePan = variant === 'workbench';
        controls.enableZoom = enableWheelZoom;
        controls.minDistance = 0.95;
        controls.maxDistance = 6.5;
        controls.maxPolarAngle = Math.PI * 0.51;
        controls.update();

        // 工业三点灯光
        const hemi = new THREE.HemisphereLight(0xdce7f2, 0x1a2028, 0.9);
        hemi.position.set(0, 0, 4);
        scene.add(hemi);

        const keyLight = new THREE.DirectionalLight(0xffffff, 1.9);
        keyLight.position.set(2.8, -2.2, 3.8);
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(1024, 1024);
        keyLight.shadow.camera.near = 0.5;
        keyLight.shadow.camera.far = 14;
        keyLight.shadow.camera.left = -4.5;
        keyLight.shadow.camera.right = 4.5;
        keyLight.shadow.camera.top = 4.5;
        keyLight.shadow.camera.bottom = -4.5;
        keyLight.shadow.bias = -0.0005;
        scene.add(keyLight);

        const rimLight = new THREE.DirectionalLight(0x4cc3a6, 0.65);
        rimLight.position.set(-2.4, 2.0, 1.8);
        scene.add(rimLight);

        // 地面与无限延伸感坐标网格
        const floorMat = new THREE.MeshStandardMaterial({
          color: 0x12161c,
          roughness: 0.9,
          metalness: 0.06,
        });
        const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), floorMat);
        floorMesh.receiveShadow = true;
        scene.add(floorMesh);

        const grid = new THREE.GridHelper(24, 48, 0x26313c, 0x1a2129);
        grid.rotation.x = Math.PI / 2;
        grid.position.z = 0.001;
        scene.add(grid);

        // 动态地形几何容器 + 2.5kg 投掷物块 + GRF 接触力矢量箭头池
        const terrainGroup = new THREE.Group();
        scene.add(terrainGroup);

        const throwBoxMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.21, 0.21, 0.21),
          new THREE.MeshStandardMaterial({ color: 0xd9825b, roughness: 0.45, metalness: 0.2 }),
        );
        throwBoxMesh.castShadow = true;
        throwBoxMesh.receiveShadow = true;
        throwBoxMesh.matrixAutoUpdate = false;
        scene.add(throwBoxMesh);

        const grfGroup = new THREE.Group();
        scene.add(grfGroup);
        const MAX_ARROWS = 12;
        const grfArrows: THREE.ArrowHelper[] = [];
        for (let i = 0; i < MAX_ARROWS; i++) {
          const arrow = new THREE.ArrowHelper(
            new THREE.Vector3(0, 0, 1),
            new THREE.Vector3(0, 0, 0),
            0.3,
            0x4cc3a6,
            0.06,
            0.035,
          );
          arrow.visible = false;
          grfGroup.add(arrow);
          grfArrows.push(arrow);
        }

        // 机器人渲染根容器与上下肢协调骨骼树
        const robotRoot = new THREE.Group();
        scene.add(robotRoot);

        const matDark = new THREE.MeshStandardMaterial({ color: 0x232830, roughness: 0.46, metalness: 0.28 });
        const matSilver = new THREE.MeshStandardMaterial({ color: 0xb6bfc9, roughness: 0.34, metalness: 0.64 });

        let directBodyGeoms: Array<{ geomId: number; bodyId: number; meshId: number; mesh: THREE.Mesh }> = [];
        let pelvisBodyId = 1;
        let pelvisGroup = new THREE.Group();
        let rShoulderPivot = new THREE.Group();
        let rElbowPivot = new THREE.Group();
        let lShoulderPivot = new THREE.Group();
        let lElbowPivot = new THREE.Group();
        let pickTargets: THREE.Object3D[] = [];
        let throwBoxGeomId = -1;
        let throwBoxJntQposAdr = -1;
        let throwBoxJntDofAdr = -1;

        const R_SHOULDER_POS = new THREE.Vector3(0, -0.14055, 0.28896);
        const R_ELBOW_POS = new THREE.Vector3(0.01577, -0.1468, 0.10524);
        const L_SHOULDER_POS = new THREE.Vector3(0, 0.14055, 0.28896);
        const L_ELBOW_POS = new THREE.Vector3(0.01577, 0.1468, 0.10524);

        const compileTerrainWorld = (nextTerrain: TerrainType) => {
          // 清理旧 C++ 句柄
          if (data) {
            data.delete();
            data = null;
          }
          if (model) {
            model.delete();
            model = null;
          }

          mj.FS.writeFile(`${mountDir}/scene.xml`, buildSceneXml(nextTerrain));
          model = mj.MjModel.mj_loadXML(`${mountDir}/scene.xml`);
          data = new mj.MjData(model);
          controller.resetState(mj, model, data);

          // 更新地面湿滑材质反光表现
          if (nextTerrain === 'wet') {
            floorMat.color.setHex(0x131d27);
            floorMat.roughness = 0.22;
            floorMat.metalness = 0.38;
          } else {
            floorMat.color.setHex(0x12161c);
            floorMat.roughness = 0.9;
            floorMat.metalness = 0.06;
          }

          // 重建地形斜坡/盲踩台阶网格
          terrainGroup.clear();
          for (const b of getTerrainBoxes(nextTerrain)) {
            const boxMesh = new THREE.Mesh(
              new THREE.BoxGeometry(b.halfSize[0] * 2, b.halfSize[1] * 2, b.halfSize[2] * 2),
              new THREE.MeshStandardMaterial({
                color: b.colorHex,
                roughness: 0.65,
                metalness: 0.2,
              }),
            );
            boxMesh.position.set(b.pos[0], b.pos[1], b.pos[2]);
            if (b.pitchY) boxMesh.rotation.y = b.pitchY;
            boxMesh.castShadow = true;
            boxMesh.receiveShadow = true;
            // 顶部边缘高亮细线便于看清每级 3cm 台阶边界
            const edges = new THREE.LineSegments(
              new THREE.EdgesGeometry(boxMesh.geometry),
              new THREE.LineBasicMaterial({ color: 0x3b4a59 }),
            );
            boxMesh.add(edges);
            terrainGroup.add(boxMesh);
          }

          // 定位骨盆与投掷物块 ID
          pelvisBodyId = mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, 'pelvis');
          throwBoxGeomId = mj.mj_name2id(model, mj.mjtObj.mjOBJ_GEOM.value, 'throw_box_geom');
          const boxJntId = mj.mj_name2id(model, mj.mjtObj.mjOBJ_JOINT.value, 'throw_box_jnt');
          throwBoxJntQposAdr = boxJntId >= 0 ? model.jnt_qposadr[boxJntId] : -1;
          throwBoxJntDofAdr = boxJntId >= 0 ? model.jnt_dofadr[boxJntId] : -1;

          // 构建 meshId -> 最新 geomId 映射，保证任何地形重编译后视觉网格 100% 精确对齐
          const visualGeomByMeshId = new Map<number, number>();
          for (let g = 0; g < model.ngeom; g++) {
            if (model.geom_group[g] === 1) {
              visualGeomByMeshId.set(model.geom_dataid[g], g);
            }
          }

          // 首次编译时提取 27 个 STL 网格并构建双臂运动学挂点树
          if (robotRoot.children.length === 0) {
            const geometries = new Map<number, THREE.BufferGeometry>();
            for (let mid = 0; mid < model.nmesh; mid++) {
              const va = model.mesh_vertadr[mid];
              const vn = model.mesh_vertnum[mid];
              const fa = model.mesh_faceadr[mid];
              const fn = model.mesh_facenum[mid];
              const posArr = new Float32Array(model.mesh_vert.subarray(va * 3, (va + vn) * 3));
              const idxArr = new Uint32Array(model.mesh_face.subarray(fa * 3, (fa + fn) * 3));
              const geom = new THREE.BufferGeometry();
              geom.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
              geom.setIndex(new THREE.BufferAttribute(idxArr, 1));
              geom.computeVertexNormals();
              geometries.set(mid, geom);
            }

            pelvisGroup = new THREE.Group();
            pelvisGroup.matrixAutoUpdate = false;
            robotRoot.add(pelvisGroup);

            rShoulderPivot = new THREE.Group();
            rShoulderPivot.rotation.order = 'YXZ';
            rShoulderPivot.position.copy(R_SHOULDER_POS);
            pelvisGroup.add(rShoulderPivot);

            rElbowPivot = new THREE.Group();
            rElbowPivot.rotation.order = 'YXZ';
            rElbowPivot.position.copy(R_ELBOW_POS.clone().sub(R_SHOULDER_POS));
            rShoulderPivot.add(rElbowPivot);

            lShoulderPivot = new THREE.Group();
            lShoulderPivot.rotation.order = 'YXZ';
            lShoulderPivot.position.copy(L_SHOULDER_POS);
            pelvisGroup.add(lShoulderPivot);

            lElbowPivot = new THREE.Group();
            lElbowPivot.rotation.order = 'YXZ';
            lElbowPivot.position.copy(L_ELBOW_POS.clone().sub(L_SHOULDER_POS));
            lShoulderPivot.add(lElbowPivot);

            const pmOff = pelvisBodyId * 9;
            const ppOff = pelvisBodyId * 3;
            const p0 = new THREE.Matrix4().set(
              data.xmat[pmOff + 0], data.xmat[pmOff + 1], data.xmat[pmOff + 2], data.xpos[ppOff + 0],
              data.xmat[pmOff + 3], data.xmat[pmOff + 4], data.xmat[pmOff + 5], data.xpos[ppOff + 1],
              data.xmat[pmOff + 6], data.xmat[pmOff + 7], data.xmat[pmOff + 8], data.xpos[ppOff + 2],
              0, 0, 0, 1,
            );
            const p0Inv = p0.clone().invert();

            directBodyGeoms = [];
            pickTargets = [];

            for (let g = 0; g < model.ngeom; g++) {
              if (model.geom_group[g] !== 1) continue;
              const mid = model.geom_dataid[g];
              const bufGeom = geometries.get(mid);
              if (!bufGeom) continue;

              const mname = mj.mj_id2name(model, mj.mjtObj.mjOBJ_MESH.value, mid) || '';
              const r = model.geom_rgba[g * 4];
              const mesh = new THREE.Mesh(bufGeom, r < 0.35 ? matDark : matSilver);
              mesh.castShadow = true;
              mesh.receiveShadow = true;
              mesh.userData = { geomId: g, bodyId: model.geom_bodyid[g], meshId: mid };
              pickTargets.push(mesh);

              const gWorld0 = new THREE.Matrix4().set(
                data.geom_xmat[g * 9 + 0], data.geom_xmat[g * 9 + 1], data.geom_xmat[g * 9 + 2], data.geom_xpos[g * 3 + 0],
                data.geom_xmat[g * 9 + 3], data.geom_xmat[g * 9 + 4], data.geom_xmat[g * 9 + 5], data.geom_xpos[g * 3 + 1],
                data.geom_xmat[g * 9 + 6], data.geom_xmat[g * 9 + 7], data.geom_xmat[g * 9 + 8], data.geom_xpos[g * 3 + 2],
                0, 0, 0, 1,
              );
              const pelvisLocal = p0Inv.clone().multiply(gWorld0);

              const attachToPivot = (pivotOrigin: THREE.Vector3, parentGroup: THREE.Group) => {
                const shift = new THREE.Matrix4().makeTranslation(-pivotOrigin.x, -pivotOrigin.y, -pivotOrigin.z);
                const rel = shift.multiply(pelvisLocal);
                mesh.matrixAutoUpdate = false;
                mesh.matrix.copy(rel);
                parentGroup.add(mesh);
              };

              if (RIGHT_UPPER_ARM.has(mname)) {
                attachToPivot(R_SHOULDER_POS, rShoulderPivot);
              } else if (RIGHT_FOREARM.has(mname)) {
                attachToPivot(R_ELBOW_POS, rElbowPivot);
              } else if (LEFT_UPPER_ARM.has(mname)) {
                attachToPivot(L_SHOULDER_POS, lShoulderPivot);
              } else if (LEFT_FOREARM.has(mname)) {
                attachToPivot(L_ELBOW_POS, lElbowPivot);
              } else {
                mesh.matrixAutoUpdate = false;
                robotRoot.add(mesh);
                directBodyGeoms.push({ geomId: g, bodyId: model.geom_bodyid[g], meshId: mid, mesh });
              }
            }
          } else {
            // 地形重编译后重新绑定最新 geomId 与 bodyId
            for (const item of directBodyGeoms) {
              const newG = visualGeomByMeshId.get(item.meshId);
              if (newG !== undefined) {
                item.geomId = newG;
                item.bodyId = model.geom_bodyid[newG];
                item.mesh.userData.geomId = newG;
                item.mesh.userData.bodyId = item.bodyId;
              }
            }
          }
        };

        compileTerrainWorld('flat');

        // 点击机身任意部位施加真实 3D 冲量推力
        const raycaster = new THREE.Raycaster();
        const pDown = { x: 0, y: 0, t: 0 };
        const onPointerDown = (ev: PointerEvent) => {
          pDown.x = ev.clientX;
          pDown.y = ev.clientY;
          pDown.t = performance.now();
        };
        const onPointerUp = (ev: PointerEvent) => {
          if (!renderer || !model) return;
          if (Math.hypot(ev.clientX - pDown.x, ev.clientY - pDown.y) > 6 || performance.now() - pDown.t > 320) return;
          const rect = renderer.domElement.getBoundingClientRect();
          const ndc = new THREE.Vector2(
            ((ev.clientX - rect.left) / rect.width) * 2 - 1,
            -((ev.clientY - rect.top) / rect.height) * 2 + 1,
          );
          raycaster.setFromCamera(ndc, camera);
          const hits = raycaster.intersectObjects(pickTargets, false);
          if (hits.length > 0) {
            const hitBody = hits[0].object.userData.bodyId || 1;
            const dir = raycaster.ray.direction.clone().setZ(0.06).normalize();
            const force = 48;
            pushReqRef.current = {
              bodyId: hitBody,
              fx: dir.x * force,
              fy: dir.y * force,
              fz: dir.z * force,
              until: performance.now() + 135,
            };
            const bName = mj.mj_id2name(model, mj.mjtObj.mjOBJ_BODY.value, hitBody) || 'pelvis';
            setTelemetry((prev) => ({ ...prev, tip: `已向 ${bName} 施加 48N 外力冲击` }));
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

        let lastTime = performance.now();
        let waveBlend = 0;
        let walkArmBlend = 0;
        let uiFrame = 0;
        let prevPelvisPos = new THREE.Vector3(0, 0, 0.755);
        let inViewport = true;
        let tabVisible = typeof document !== 'undefined' ? !document.hidden : true;
        let loopRunning = false;

        const updateSleepLoop = () => {
          const shouldRun = !disposed && inViewport && tabVisible;
          setSimSleeping(!shouldRun);
          if (shouldRun && !loopRunning) {
            loopRunning = true;
            lastTime = performance.now();
            rafId = requestAnimationFrame(animate);
          } else if (!shouldRun && loopRunning) {
            loopRunning = false;
            cancelAnimationFrame(rafId);
          }
        };

        const sleepObserver = new IntersectionObserver(
          (entries) => {
            inViewport = entries.some((e) => e.isIntersecting);
            updateSleepLoop();
          },
          { threshold: 0.02 },
        );
        if (wrapperRef.current) sleepObserver.observe(wrapperRef.current);

        const onVisChange = () => {
          tabVisible = !document.hidden;
          updateSleepLoop();
        };
        document.addEventListener('visibilitychange', onVisChange);

        const animate = (now: number) => {
          if (disposed || !loopRunning || !renderer || !model || !data) return;
          rafId = requestAnimationFrame(animate);

          // 热切换地形
          if (terrainReqRef.current) {
            const nextT = terrainReqRef.current;
            terrainReqRef.current = null;
            compileTerrainWorld(nextT);
            prevPelvisPos.set(0, 0, 0.755);
            if (controls) {
              controls.target.set(0, 0, 0.68);
              camera.position.set(1.85, -1.45, 1.08);
            }
          }

          if (resetReqRef.current) {
            resetReqRef.current = false;
            controller.resetState(mj, model, data);
            prevPelvisPos.set(0, 0, 0.755);
            if (controls && camModeRef.current !== 'free') {
              controls.target.set(0, 0, 0.68);
              camera.position.set(1.85, -1.45, 1.08);
            }
          }

          // 投掷 2.5kg 干扰物块
          if (throwReqRef.current && throwBoxJntQposAdr >= 0 && throwBoxJntDofAdr >= 0) {
            throwReqRef.current = false;
            const px = data.qpos[0];
            const py = data.qpos[1];
            const pz = data.qpos[2];
            const qw = data.qpos[3], qx = data.qpos[4], qy = data.qpos[5], qz = data.qpos[6];
            const yaw = Math.atan2(2 * (qw * qz + qx * qy), 1 - 2 * (qy * qy + qz * qz));
            const spawnDist = 0.92;
            data.qpos[throwBoxJntQposAdr + 0] = px + Math.cos(yaw) * spawnDist;
            data.qpos[throwBoxJntQposAdr + 1] = py + Math.sin(yaw) * spawnDist;
            data.qpos[throwBoxJntQposAdr + 2] = pz + 0.14;
            data.qpos[throwBoxJntQposAdr + 3] = 1;
            data.qvel[throwBoxJntDofAdr + 0] = -Math.cos(yaw) * 4.3;
            data.qvel[throwBoxJntDofAdr + 1] = -Math.sin(yaw) * 4.3;
            data.qvel[throwBoxJntDofAdr + 2] = 1.05;
          }

          // 汇总键盘 + 屏幕方向键 + 一键迈步指令
          const ks = keysRef.current;
          let vx = padCmdRef.current.vx;
          let vy = padCmdRef.current.vy;
          let wz = padCmdRef.current.wz;
          if (ks.has('w') || ks.has('arrowup')) vx = 0.62;
          if (ks.has('s') || ks.has('arrowdown')) vx = -0.45;
          if (ks.has('a') || ks.has('arrowleft')) wz = 0.85;
          if (ks.has('d') || ks.has('arrowright')) wz = -0.85;
          if (ks.has('q')) vy = 0.32;
          if (ks.has('e')) vy = -0.32;

          if (autoWalkRef.current) {
            if (now < autoWalkRef.current.until) {
              vx = autoWalkRef.current.vx;
            } else {
              autoWalkRef.current = null;
            }
          }

          const dtWall = Math.min((now - lastTime) / 1000, 0.035);
          lastTime = now;
          const timeScale = slowMoRef.current ? 0.25 : 1.0;
          const subSteps = Math.max(1, Math.min(18, Math.round((dtWall * timeScale) / 0.002)));

          data.xfrc_applied.fill(0);
          const push = pushReqRef.current;
          if (push && now < push.until) {
            const bid = Math.min(model.nbody - 1, Math.max(1, push.bodyId));
            data.xfrc_applied[bid * 6 + 0] = push.fx;
            data.xfrc_applied[bid * 6 + 1] = push.fy;
            data.xfrc_applied[bid * 6 + 2] = push.fz;
          }

          let autoRecovered = false;
          for (let s = 0; s < subSteps; s++) {
            const recovered = controller.stepPhysics(mj, model, data, {
              vx,
              vy,
              wz,
              squat: squatRef.current,
              ragdoll: ragdollRef.current,
              latencySteps: latencyRef.current ? 15 : 0,
              torqueScale: weakTorqueRef.current ? 0.68 : 1.0,
            });
            if (recovered) autoRecovered = true;
          }
          if (autoRecovered) {
            setTelemetry((prev) => ({ ...prev, tip: '检测到失稳倾覆 1.5s，已自动起身恢复平衡站立' }));
            prevPelvisPos.set(data.qpos[0], data.qpos[1], data.qpos[2]);
          }

          // 同步骨盆与下肢刚体世界矩阵
          const gxpos = data.geom_xpos;
          const gxmat = data.geom_xmat;
          for (let i = 0; i < directBodyGeoms.length; i++) {
            const { geomId, mesh } = directBodyGeoms[i];
            const p = geomId * 3;
            const m = geomId * 9;
            mesh.matrix.set(
              gxmat[m + 0], gxmat[m + 1], gxmat[m + 2], gxpos[p + 0],
              gxmat[m + 3], gxmat[m + 4], gxmat[m + 5], gxpos[p + 1],
              gxmat[m + 6], gxmat[m + 7], gxmat[m + 8], gxpos[p + 2],
              0, 0, 0, 1,
            );
          }

          // 同步骨盆 Group 与双臂挥手/自然摆臂运动学
          const pm = pelvisBodyId * 9;
          const pp = pelvisBodyId * 3;
          pelvisGroup.matrix.set(
            data.xmat[pm + 0], data.xmat[pm + 1], data.xmat[pm + 2], data.xpos[pp + 0],
            data.xmat[pm + 3], data.xmat[pm + 4], data.xmat[pm + 5], data.xpos[pp + 1],
            data.xmat[pm + 6], data.xmat[pm + 7], data.xmat[pm + 8], data.xpos[pp + 2],
            0, 0, 0, 1,
          );

          waveBlend += ((wavingRef.current ? 1 : 0) - waveBlend) * 0.1;
          walkArmBlend += ((controller.rlActive && !ragdollRef.current ? 1 : 0) - walkArmBlend) * 0.1;
          const swing = Math.sin(controller.gaitPhase * Math.PI * 2);

          // 左臂在行走时与步态反相自然摆动
          lShoulderPivot.rotation.set(0, 0.24 * swing * walkArmBlend, 0);
          lElbowPivot.rotation.set(0, -0.26 * walkArmBlend, 0);

          // 右臂支持行走摆臂与随时抬高至肩头挥手致意平滑混合
          const waveOsc = Math.sin(data.time * 7.2);
          rShoulderPivot.rotation.set(
            -0.48 * waveBlend,
            -0.24 * swing * walkArmBlend * (1 - waveBlend) - 1.52 * waveBlend,
            0,
          );
          rElbowPivot.rotation.set(
            0.36 * waveOsc * waveBlend,
            -0.26 * walkArmBlend * (1 - waveBlend) - 0.52 * waveBlend,
            0,
          );

          // 同步投掷物块位姿
          if (throwBoxGeomId >= 0) {
            const p = throwBoxGeomId * 3;
            const m = throwBoxGeomId * 9;
            throwBoxMesh.matrix.set(
              gxmat[m + 0], gxmat[m + 1], gxmat[m + 2], gxpos[p + 0],
              gxmat[m + 3], gxmat[m + 4], gxmat[m + 5], gxpos[p + 1],
              gxmat[m + 6], gxmat[m + 7], gxmat[m + 8], gxpos[p + 2],
              0, 0, 0, 1,
            );
          }

          // 提取并渲染三维地面反作用力 (GRF) 接触矢量箭头
          let totalVerticalForce = 0;
          if (showGrfRef.current || uiFrame % 12 === 0) {
            const contacts = data.contact;
            const ncon = contacts.size();
            let arrowIdx = 0;
            for (let i = 0; i < ncon; i++) {
              const con = contacts.get(i);
              mj.mj_contactForce(model, data, i, forceBuf);
              const fv = forceBuf.GetView();
              const fr = con.frame;
              const wx = fv[0] * fr[0] + fv[1] * fr[3] + fv[2] * fr[6];
              const wy = fv[0] * fr[1] + fv[1] * fr[4] + fv[2] * fr[7];
              const wzF = fv[0] * fr[2] + fv[1] * fr[5] + fv[2] * fr[8];
              const mag = Math.hypot(wx, wy, wzF);
              totalVerticalForce += Math.abs(wzF);

              if (showGrfRef.current && mag > 8 && arrowIdx < MAX_ARROWS) {
                const arrow = grfArrows[arrowIdx++];
                arrow.visible = true;
                arrow.position.set(con.pos[0], con.pos[1], con.pos[2]);
                const dir = new THREE.Vector3(wx, wy, Math.abs(wzF)).normalize();
                arrow.setDirection(dir);
                const len = Math.min(0.85, Math.max(0.08, mag / 290));
                arrow.setLength(len, Math.min(0.11, len * 0.28), 0.042);
              }
              con.delete();
            }
            contacts.delete();
            for (let i = arrowIdx; i < MAX_ARROWS; i++) {
              grfArrows[i].visible = false;
            }
          } else {
            for (let i = 0; i < MAX_ARROWS; i++) grfArrows[i].visible = false;
          }

          // 相机跟随 / 自由 / 第一人称头部雷达视角
          const curPelvis = new THREE.Vector3(data.qpos[0], data.qpos[1], data.qpos[2]);
          const cm = camModeRef.current;
          if (cm === 'follow' && controls) {
            if (!controls.enabled) {
              // 刚从第一人称切回第三人称跟随时，恢复标准观察距离
              controls.enabled = true;
              camera.position.set(curPelvis.x + 1.85, curPelvis.y - 1.45, curPelvis.z + 0.32);
              controls.target.set(curPelvis.x, curPelvis.y, Math.max(0.5, curPelvis.z - 0.06));
            }
            const delta = curPelvis.clone().sub(prevPelvisPos);
            camera.position.add(new THREE.Vector3(delta.x, delta.y, 0));
            controls.target.add(new THREE.Vector3(delta.x, delta.y, 0));
            controls.target.z += (Math.max(0.45, curPelvis.z - 0.06) - controls.target.z) * 0.1;
            controls.update();
          } else if (cm === 'fpv') {
            if (controls) controls.enabled = false;
            const qw = data.qpos[3], qx = data.qpos[4], qy = data.qpos[5], qz = data.qpos[6];
            const quat = new THREE.Quaternion(qx, qy, qz, qw);
            const headOffset = new THREE.Vector3(0.11, 0, 0.46).applyQuaternion(quat);
            const lookAhead = new THREE.Vector3(1.8, 0, 0.22).applyQuaternion(quat);
            camera.position.copy(curPelvis).add(headOffset);
            camera.lookAt(curPelvis.clone().add(lookAhead));
          } else if (controls) {
            controls.enabled = true;
            controls.update();
          }
          prevPelvisPos.copy(curPelvis);

          uiFrame++;
          if (uiFrame % 12 === 0) {
            const spd = Math.hypot(data.qvel[0], data.qvel[1]);
            const stLabel = ragdollRef.current
              ? '力矩切断'
              : controller.rlActive
                ? 'LSTM 闭环步态'
                : squatRef.current
                  ? '闭环深蹲平衡'
                  : '安静站立待命';
            setTelemetry((prev) => ({
              ...prev,
              stateLabel: stLabel,
              speed: spd.toFixed(2),
              pelvisZ: Number(data.qpos[2]).toFixed(2),
              grfN: Math.round(totalVerticalForce),
            }));
          }

          renderer.render(scene, camera);
        };

        updateSleepLoop();

        (container as any).__cleanupSleep = () => {
          sleepObserver.disconnect();
          document.removeEventListener('visibilitychange', onVisChange);
        };
      } catch (err: any) {
        if (!disposed) {
          setStatus('error');
          setErrorMsg(err?.message || '物理引擎初始化失败');
        }
      }
    })();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      (container as any)?.__cleanupSleep?.();
      resizeObs?.disconnect();
      controls?.dispose();
      renderer?.dispose();
      try {
        forceBuf?.delete();
        data?.delete();
        model?.delete();
        mj?.FS?.unmount(mountDir);
      } catch {
        // 忽略清理异常
      }
    };
  }, [inView, enableWheelZoom, variant]);

  return (
    <div
      ref={wrapperRef}
      data-sim-running={status === 'ready' && !simSleeping ? 'true' : 'false'}
      onMouseEnter={() => {
        hoveredRef.current = true;
      }}
      onMouseLeave={() => {
        hoveredRef.current = false;
      }}
      className="overflow-hidden rounded-xl border border-ink-700 bg-ink-900"
    >
      {/* 顶部极简状态栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-700/80 px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2.5">
          <span
            className={`h-2 w-2 rounded-full ${
              status === 'ready' ? 'bg-accent' : status === 'error' ? 'bg-warn' : 'animate-pulse bg-muted'
            }`}
          />
          <span className="font-medium text-fg">宇树 G1 闭环强化学习仿真</span>
          <span className="hidden font-mono text-muted sm:inline">
            MuJoCo 4.1 · 50Hz LSTM 步态 / 500Hz 动力学
          </span>
        </div>

        <div className="flex items-center gap-3 font-mono text-[11px] text-muted">
          {status === 'ready' ? (
            <>
              <span className="text-accent">{simSleeping ? '后台省电休眠' : telemetry.stateLabel}</span>
              <span>{telemetry.speed} m/s</span>
              <span className="hidden sm:inline">高度 {telemetry.pelvisZ}m</span>
            </>
          ) : (
            <span>加载中 {loadPct}%</span>
          )}
        </div>
      </div>

      {/* 三维渲染视口 */}
      <div className={`relative w-full bg-[#0f1216] ${heightClass}`}>
        <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

        {/* 字节级加载进度条 */}
        {(status === 'idle' || status === 'loading') && (
          <div className="absolute inset-0 grid place-items-center bg-[#0f1216] px-8 text-center">
            <div className="w-full max-w-xs">
              <div className="flex justify-between font-mono text-xs text-muted">
                <span>初始化仿真环境</span>
                <span>{loadPct}%</span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-ink-800">
                <div
                  className="h-full bg-accent transition-all duration-150"
                  style={{ width: `${Math.max(4, loadPct)}%` }}
                />
              </div>
              <p className="mt-2.5 text-xs text-muted">{loadStage}</p>
            </div>
          </div>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 grid place-items-center bg-[#0f1216] p-6 text-center">
            <div>
              <p className="text-sm text-fg">仿真环境加载异常</p>
              <p className="mt-1 text-xs text-muted">{errorMsg}</p>
            </div>
          </div>
        )}

        {status === 'ready' && (
          <>
            {/* 左上角轻量操作指引 */}
            <div className="pointer-events-none absolute left-3 top-3 max-w-[78%] rounded bg-ink-950/75 px-2.5 py-1 text-[11px] text-muted backdrop-blur-sm">
              {telemetry.tip || '按 W A S D / 右下方向键行走 · 点击机身施力 · 支持边走边挥手'}
            </div>

            {/* 底部极简操控条 + 鼠标/触屏方向键 */}
            <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-end justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={triggerStepDemo}
                  className="rounded border border-accent/70 bg-accent/15 px-2.5 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent/25"
                >
                  迈步行走
                </button>
                <button
                  type="button"
                  onClick={toggleWave}
                  className={`rounded border px-2.5 py-1 text-xs transition-colors ${
                    waving
                      ? 'border-accent/70 bg-accent/15 font-medium text-accent'
                      : 'border-ink-600 bg-ink-950/85 text-muted hover:text-fg'
                  }`}
                >
                  挥手
                </button>
                <button
                  type="button"
                  onClick={toggleSquat}
                  className={`rounded border px-2.5 py-1 text-xs transition-colors ${
                    squatting
                      ? 'border-accent/70 bg-accent/15 font-medium text-accent'
                      : 'border-ink-600 bg-ink-950/85 text-muted hover:text-fg'
                  }`}
                >
                  深蹲
                </button>
                <button
                  type="button"
                  onClick={triggerPush}
                  className="rounded border border-ink-600 bg-ink-950/85 px-2.5 py-1 text-xs text-fg transition-colors hover:border-accent/60 hover:text-accent"
                >
                  推力冲击
                </button>
                {variant === 'workbench' && (
                  <button
                    type="button"
                    onClick={toggleRagdoll}
                    className={`rounded border px-2.5 py-1 text-xs transition-colors ${
                      ragdoll
                        ? 'border-warn/70 bg-warn/15 text-warn'
                        : 'border-ink-600 bg-ink-950/85 text-muted hover:text-fg'
                    }`}
                  >
                    卸力
                  </button>
                )}
                <button
                  type="button"
                  onClick={triggerReset}
                  className="rounded border border-ink-600 bg-ink-950/85 px-2.5 py-1 text-xs text-muted transition-colors hover:text-fg"
                >
                  复位
                </button>
              </div>

              {/* 免键盘屏幕方向键（按住即走，松开自动收步停稳） */}
              <div className="flex items-center gap-1 rounded-lg border border-ink-700/90 bg-ink-950/85 p-1 backdrop-blur-sm">
                {(
                  [
                    { k: 'left', label: '↺ 左转', vx: 0, vy: 0, wz: 0.85 },
                    { k: 'fwd', label: '↑ 前进', vx: 0.62, vy: 0, wz: 0 },
                    { k: 'back', label: '↓ 后退', vx: -0.45, vy: 0, wz: 0 },
                    { k: 'right', label: '↻ 右转', vx: 0, vy: 0, wz: -0.85 },
                  ] as const
                ).map((d) => (
                  <button
                    key={d.k}
                    type="button"
                    onPointerDown={() => setPadHold(d.k, d.vx, d.vy, d.wz)}
                    onPointerUp={() => setPadHold('', 0, 0, 0)}
                    onPointerLeave={() => {
                      if (activePad === d.k) setPadHold('', 0, 0, 0);
                    }}
                    onPointerCancel={() => setPadHold('', 0, 0, 0)}
                    className={`select-none rounded px-2 py-1 text-[11px] transition-colors ${
                      activePad === d.k
                        ? 'bg-accent text-ink-950 font-medium'
                        : 'text-muted hover:bg-ink-800 hover:text-fg'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      {/* 二级详页专属：Sim-to-Real 地形越障、扰动压测与动力学透视实验台（首页不渲染，保持一级极简） */}
      {variant === 'workbench' && status === 'ready' && (
        <div className="grid gap-3 border-t border-ink-700 bg-ink-950/90 px-4 py-3.5 text-xs sm:grid-cols-3">
          {/* 1. 真实可通行测试地形 */}
          <div>
            <div className="text-[11px] text-muted">测试地形（即时重编译）</div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {(['flat', 'course', 'wet'] as TerrainType[]).map((tKey) => (
                <button
                  key={tKey}
                  type="button"
                  onClick={() => switchTerrain(tKey)}
                  className={`rounded border px-2.5 py-1 text-xs transition-colors ${
                    terrain === tKey
                      ? 'border-accent/60 bg-accent/15 text-accent'
                      : 'border-ink-700 text-muted hover:text-fg'
                  }`}
                >
                  {TERRAIN_LABELS[tKey].label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Sim-to-Real 恶劣工况压测 */}
          <div>
            <div className="text-[11px] text-muted">Sim-to-Real 扰动注入</div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = !latencyRef.current;
                  latencyRef.current = next;
                  setLatencyOn(next);
                }}
                className={`rounded border px-2 py-1 text-xs ${
                  latencyOn ? 'border-warn/60 bg-warn/15 text-warn' : 'border-ink-700 text-muted hover:text-fg'
                }`}
              >
                +30ms 延迟
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !weakTorqueRef.current;
                  weakTorqueRef.current = next;
                  setWeakTorqueOn(next);
                }}
                className={`rounded border px-2 py-1 text-xs ${
                  weakTorqueOn ? 'border-warn/60 bg-warn/15 text-warn' : 'border-ink-700 text-muted hover:text-fg'
                }`}
              >
                70% 弱电机
              </button>
              <button
                type="button"
                onClick={triggerThrowBox}
                className="rounded border border-ink-700 px-2 py-1 text-xs text-fg hover:border-accent/50 hover:text-accent"
              >
                投掷 2.5kg 物块
              </button>
            </div>
          </div>

          {/* 3. 动力学透视与相机模式 */}
          <div>
            <div className="text-[11px] text-muted">
              动力学透视 {showGrf && <span className="font-mono text-accent">· 垂直支撑 {telemetry.grfN}N</span>}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = !showGrfRef.current;
                  showGrfRef.current = next;
                  setShowGrf(next);
                }}
                className={`rounded border px-2 py-1 text-xs ${
                  showGrf ? 'border-accent/60 bg-accent/15 text-accent' : 'border-ink-700 text-muted hover:text-fg'
                }`}
              >
                接触力箭头
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !slowMoRef.current;
                  slowMoRef.current = next;
                  setSlowMo(next);
                }}
                className={`rounded border px-2 py-1 text-xs ${
                  slowMo ? 'border-accent/60 bg-accent/15 text-accent' : 'border-ink-700 text-muted hover:text-fg'
                }`}
              >
                0.25× 慢放
              </button>
              <button
                type="button"
                onClick={() => {
                  const order: CameraMode[] = ['follow', 'free', 'fpv'];
                  const next = order[(order.indexOf(camModeRef.current) + 1) % order.length];
                  camModeRef.current = next;
                  setCamMode(next);
                }}
                className="rounded border border-ink-700 px-2 py-1 text-xs text-muted hover:text-fg"
              >
                视角：{camMode === 'follow' ? '跟随' : camMode === 'free' ? '自由' : '头部第一人称'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
