export type TerrainType = 'flat' | 'course' | 'wet';

export interface TerrainBoxSpec {
  name: string;
  /** 半尺寸 [hx, hy, hz] (MuJoCo box convention) */
  halfSize: [number, number, number];
  pos: [number, number, number];
  /** 绕 Y 轴俯仰欧拉角 (弧度) */
  pitchY?: number;
  colorHex: number;
}

export const TERRAIN_LABELS: Record<TerrainType, { label: string; desc: string; friction: number }> = {
  flat: {
    label: '标准平地',
    desc: '高附着系数测试地面 (μ = 0.85)',
    friction: 0.85,
  },
  course: {
    label: '缓坡与低矮台阶',
    desc: '5° 上坡 → 12cm 高台 → 三级 3cm 连续盲踩台阶越障',
    friction: 0.9,
  },
  wet: {
    label: '低摩擦湿滑地面',
    desc: '模拟湿滑瓷砖/薄冰低附着路面 (μ = 0.22)，观察打滑步态自救',
    friction: 0.22,
  },
};

export function getTerrainBoxes(terrain: TerrainType): TerrainBoxSpec[] {
  if (terrain !== 'course') return [];
  return [
    {
      name: 'ramp_up',
      halfSize: [0.72, 0.95, 0.04],
      pos: [1.40, 0, 0.022],
      pitchY: -0.087,
      colorHex: 0x242e38,
    },
    {
      name: 'top_deck',
      halfSize: [0.52, 0.95, 0.061],
      pos: [2.60, 0, 0.061],
      colorHex: 0x2a3642,
    },
    {
      name: 'step_d1',
      halfSize: [0.28, 0.95, 0.046],
      pos: [3.40, 0, 0.046],
      colorHex: 0x26313c,
    },
    {
      name: 'step_d2',
      halfSize: [0.28, 0.95, 0.031],
      pos: [3.96, 0, 0.031],
      colorHex: 0x222c36,
    },
    {
      name: 'step_d3',
      halfSize: [0.28, 0.95, 0.016],
      pos: [4.52, 0, 0.016],
      colorHex: 0x1e2730,
    },
  ];
}

export function buildSceneXml(terrain: TerrainType): string {
  const info = TERRAIN_LABELS[terrain];
  const boxes = getTerrainBoxes(terrain);
  const obstaclesXml = boxes
    .map((b) => {
      const eulerAttr = b.pitchY ? ` euler="0 ${b.pitchY} 0"` : '';
      return `<geom name="${b.name}" type="box" size="${b.halfSize.join(' ')}" pos="${b.pos.join(' ')}"${eulerAttr} friction="${info.friction} 0.005 0.0001" rgba="0.22 0.28 0.34 1"/>`;
    })
    .join('\n        ');

  // 将动态地形放在独立静态子 body 内（置于 include 之后），确保 G1 所有刚体与视觉 geomId 永远固定不偏移
  return `<mujoco model="g1_interactive_scene">
  <option timestep="0.002" integrator="implicitfast"/>
  <worldbody>
    <geom name="floor" type="plane" size="0 0 0.05" friction="${info.friction} 0.005 0.0001"/>
  </worldbody>
  <include file="g1_12dof.xml"/>
  <worldbody>
    <body name="terrain_static" pos="0 0 0">
      ${obstaclesXml}
    </body>
    <body name="throw_box" pos="0 -12 0.12">
      <freejoint name="throw_box_jnt"/>
      <geom name="throw_box_geom" type="box" size="0.105 0.105 0.105" mass="2.5" friction="0.7 0.005 0.0001" rgba="0.85 0.51 0.36 1"/>
    </body>
  </worldbody>
</mujoco>`;
}
