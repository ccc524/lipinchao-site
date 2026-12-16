import React, { useEffect, useMemo, useState } from 'react';

type TabKey = 'incident' | 'safety' | 'profile' | 'logistics';
type MapMode = 'plan' | 'elevation' | 'thermal' | 'drone';

interface Firefighter {
  id: string;
  name: string;
  squad: string;
  role: string;
  floor: number;
  zMeters: number;
  x: number; // 0..100 建筑平面坐标
  y: number; // 0..100
  pressureMpa: number; // 满瓶 30 MPa
  heartRate: number;
  tempC: number;
  radar: [number, number, number, number, number, number]; // 体能 技战术 心理 理论 协同 应变
  missions: Array<{ date: string; title: string; role: string; detail: string }>;
}

const INITIAL_TEAM: Firefighter[] = [
  {
    id: 'U-01',
    name: '张伟',
    squad: '攻坚一班',
    role: '班长 · 水枪主攻',
    floor: 5,
    zMeters: 16.2,
    x: 56,
    y: 38,
    pressureMpa: 22.8,
    heartRate: 112,
    tempC: 54,
    radar: [86, 92, 90, 78, 88, 85],
    missions: [
      { date: '2026-06', title: '高层商住综合体排烟内攻', role: '攻坚组长', detail: '带领班组沿东侧防烟楼梯铺设双干线水带，12 分钟压制五层火势蔓延。' },
      { date: '2026-03', title: '地下车库新能源车火情处置', role: '主攻手', detail: '佩戴热成像仪在低能见度环境下完成火源精确定位与持续降温。' },
    ],
  },
  {
    id: 'U-02',
    name: '陈志强',
    squad: '攻坚一班',
    role: '破拆攻坚手',
    floor: 5,
    zMeters: 16.4,
    x: 66,
    y: 44,
    pressureMpa: 19.5,
    heartRate: 118,
    tempC: 61,
    radar: [91, 84, 86, 68, 82, 80],
    missions: [
      { date: '2026-05', title: '老旧厂房坍塌破拆搜救', role: '液压破拆手', detail: '狭小空间内完成卷帘门与承重障碍安全破拆，开辟内攻通道。' },
      { date: '2026-01', title: '冬季联合实战拉动演练', role: '攻坚手', detail: '负重登高 15 层空呼消耗控制达标，动作衔接流畅。' },
    ],
  },
  {
    id: 'U-03',
    name: '林浩',
    squad: '搜救二班',
    role: '搜救副班长',
    floor: 6,
    zMeters: 19.5,
    x: 42,
    y: 30,
    pressureMpa: 11.4,
    heartRate: 126,
    tempC: 47,
    radar: [80, 88, 91, 82, 90, 87],
    missions: [
      { date: '2026-07', title: '夜间住宅浓烟疏散搜救', role: '搜救组长', detail: '逐户排查六层受困群众 4 人，利用救生面罩安全转移至避难层。' },
    ],
  },
  {
    id: 'U-04',
    name: '王超',
    squad: '搜救二班',
    role: '通信侦察员',
    floor: 3,
    zMeters: 9.8,
    x: 34,
    y: 62,
    pressureMpa: 25.2,
    heartRate: 98,
    tempC: 36,
    radar: [78, 82, 84, 90, 86, 83],
    missions: [
      { date: '2026-04', title: '跨区域通信中继保障演练', role: '通信保障', detail: '地下负二层盲区架设自组网中继节点，恢复单兵定位与语音回传。' },
    ],
  },
  {
    id: 'U-05',
    name: '周凯',
    squad: '侦检三班',
    role: '气体侦检员',
    floor: -1,
    zMeters: -3.8,
    x: 26,
    y: 72,
    pressureMpa: 24.0,
    heartRate: 102,
    tempC: 39,
    radar: [76, 86, 88, 92, 80, 84],
    missions: [
      { date: '2026-05', title: '工业园区危化品泄漏侦检', role: '前沿侦检', detail: '测定下风向可燃气体浓度边界，划定 300 米警戒洗消区。' },
    ],
  },
];

function getRiskLevel(mpa: number, hr: number): 'critical' | 'warn' | 'normal' {
  if (mpa <= 6.5 || hr >= 142) return 'critical';
  if (mpa <= 12.0 || hr >= 125) return 'warn';
  return 'normal';
}

const REVIEW_CASES = {
  highrise: {
    name: '商住综合体五层火灾复盘',
    preplanTitle: '高层建筑火灾内攻与防烟分区处置预案',
    steps: [
      '1. 到场核实建筑消防水泵接合器位置，优先保障五层以上室内消火栓加压供水。',
      '2. 攻坚组与搜救组严格分线推进：攻坚组控火截断楼梯间烟囱效应，搜救组向上逐层清查。',
      '3. 单兵空呼余量低于 10MPa 触发黄色预警，低于 6MPa 强制整组交替撤出安全区。',
    ],
    nodes: [
      { time: '14:12', track: '攻坚线', label: '首战到场', detail: '确认五层东侧商铺明火，切断非消防电源并建立外围水幕。', x: 10, y: 72 },
      { time: '14:18', track: '攻坚线', label: '双干线铺设', detail: '攻坚一班沿东侧防烟楼梯铺设水带至五层分水器阵地。', x: 34, y: 52 },
      { time: '14:26', track: '攻坚线', label: '火势压制', detail: '双水枪夹击堵截火势向六层电缆井蔓延。', x: 64, y: 30 },
      { time: '14:38', track: '攻坚线', label: '余火清理', detail: '红外热成像复测墙体夹层温度低于 45°C，转入排烟阶段。', x: 88, y: 20 },
      { time: '14:15', track: '搜救线', label: '电梯排查', detail: '搜救二班核实两部客梯迫降首层，携带破拆工具登楼。', x: 20, y: 80 },
      { time: '14:24', track: '搜救线', label: '六层疏散', detail: '在六层西侧走廊搜寻并引导 3 名受困人员佩戴面罩撤离。', x: 52, y: 46 },
      { time: '14:34', track: '搜救线', label: '清场核验', detail: '完成五至八层二次拉网搜寻，全员清点归建。', x: 80, y: 26 },
    ],
  },
  chemical: {
    name: '工业园储罐区泄漏处置复盘',
    preplanTitle: '危化装置泄漏警戒、稀释与防爆侦检预案',
    steps: [
      '1. 上风向择高停靠车辆，严禁无关非防爆器材进入核心警戒圈。',
      '2. 侦检班实时上报可燃/有毒气体浓度梯度，动态调整 300m 隔离线。',
      '3. 泡沫车持续覆盖抑制挥发，远程水炮冷却邻近储罐壁温。',
    ],
    nodes: [
      { time: '09:05', track: '攻坚线', label: '上风向布阵', detail: '泡沫车于西北侧上风向 120 米出水阵地就位。', x: 14, y: 74 },
      { time: '09:16', track: '攻坚线', label: '雾状水稀释', detail: '架设移动水炮对泄漏法兰下风向蒸气云持续稀释。', x: 48, y: 48 },
      { time: '09:32', track: '攻坚线', label: '带压堵漏配合', detail: '掩护工艺专家组完成阀门关断，罐体壁温稳定在 32°C。', x: 84, y: 22 },
      { time: '09:08', track: '搜救线', label: '气体侦检', detail: '侦检三班测定边界浓度，划定热区/温区与洗消通道。', x: 26, y: 68 },
      { time: '09:22', track: '搜救线', label: '厂区疏散', detail: '组织下风向车间 42 名作业人员有序撤至集结点。', x: 62, y: 36 },
    ],
  },
};

const INVENTORY = [
  { name: '正压式空气呼吸器 (6.8L 碳纤维)', cat: '防护类', stock: 24, min: 20 },
  { name: '备用满充气瓶 (30MPa)', cat: '防护类', stock: 14, min: 24 },
  { name: '手持双光谱红外热成像仪', cat: '侦检类', stock: 3, min: 4 },
  { name: '四合一复合气体检测仪', cat: '侦检类', stock: 5, min: 6 },
  { name: '电动液压破拆扩张钳组', cat: '破拆类', stock: 4, min: 3 },
  { name: '80mm 耐高压水带 (20m/盘)', cat: '灭火类', stock: 36, min: 30 },
  { name: '防爆自组网单兵定位信标', cat: '通信类', stock: 9, min: 12 },
];

const VEHICLES = [
  {
    id: 'V-01',
    callSign: '消-01',
    type: '压缩空气泡沫消防车',
    plate: '应急·X3108',
    waterCur: 4.6,
    waterMax: 6.0,
    pumpMpa: '1.8 MPa',
    status: '战备执勤',
    gear: {
      灭火类: ['CAFS 泡沫枪 ×4', '65mm 水带 ×18 盘', '多功能直流喷雾水枪 ×6'],
      破拆类: ['液压万向剪切钳 ×1', '无齿锯 ×2', '绝缘断线钳 ×2'],
      防护类: ['空气呼吸器 ×7 套', '重型隔热服 ×2 套', '救生照明线 ×2 盘'],
      侦检类: ['车载热成像仪 ×1', '漏电探测棒 ×2'],
    },
  },
  {
    id: 'V-02',
    callSign: '消-02',
    type: '大功率正负压排烟车',
    plate: '应急·X3125',
    waterCur: 0,
    waterMax: 0,
    pumpMpa: '排风 120,000 m³/h',
    status: '现场作业中',
    gear: {
      灭火类: ['细水雾导风管接口 ×2', '干粉灭火器 ×6'],
      破拆类: ['排烟口破玻器 ×2', '便携切割机 ×1'],
      防护类: ['空气呼吸器 ×4 套', '防毒全面罩 ×6'],
      侦检类: ['风速风压测定仪 ×2', 'CO 浓度监测仪 ×2'],
    },
  },
  {
    id: 'V-03',
    callSign: '消-03',
    type: '抢险救援消防车',
    plate: '应急·X3152',
    waterCur: 1.8,
    waterMax: 2.0,
    pumpMpa: '牵引 80 kN · 吊臂 5t',
    status: '战备执勤',
    gear: {
      灭火类: ['高压细水雾枪 ×2', '车载灭火弹 ×4'],
      破拆类: ['荷马特液压破拆五件套 ×1', '高压起重气垫 ×3', '机动链锯 ×2'],
      防护类: ['空气呼吸器 ×6 套', '防化服 ×2 套', '全身安全吊带 ×6'],
      侦检类: ['雷达生命探测仪 ×1', '蛇眼音视频探测仪 ×1', '多气体侦检仪 ×2'],
    },
  },
];

export default function FireCommandDemo() {
  const [tab, setTab] = useState<TabKey>('incident');
  const [expanded, setExpanded] = useState(false);

  // 警情态势状态
  const [team, setTeam] = useState<Firefighter[]>(INITIAL_TEAM);
  const [selectedId, setSelectedId] = useState<string>('U-01');
  const [mapMode, setMapMode] = useState<MapMode>('plan');
  const [crisisActive, setCrisisActive] = useState(false);
  const [pttActive, setPttActive] = useState(false);
  const [cmdInput, setCmdInput] = useState('');
  const [logs, setLogs] = useState<Array<{ time: string; sender: string; text: string; alert?: boolean }>>([
    { time: '14:28:10', sender: '系统', text: '单兵定位 WSS 通道已建立，本地 WGS84→GCJ-02 纠偏已启用（修正量 Δ412m）。' },
    { time: '14:29:05', sender: '攻坚一班·张伟', text: '五层东侧走廊浓烟较大，水枪阵地已推进至楼梯口。' },
    { time: '14:29:40', sender: '指挥台', text: '收到，注意观察空呼余量，搜救二班正在六层清查。' },
  ]);

  // 安全与复盘状态
  const [caseKey, setCaseKey] = useState<'highrise' | 'chemical'>('highrise');
  const [activeNodeIdx, setActiveNodeIdx] = useState(2);

  // 人员画像状态
  const [squadFilter, setSquadFilter] = useState<string>('全部');
  const [openMissionIdx, setOpenMissionIdx] = useState<number>(0);
  const [aiEvalText, setAiEvalText] = useState<string>('');

  // 战备物资状态
  const [shortageOnly, setShortageOnly] = useState(false);
  const [vehicleId, setVehicleId] = useState('V-01');
  const [gearCat, setGearCat] = useState<'灭火类' | '破拆类' | '防护类' | '侦检类'>('灭火类');

  // 实时微幅生理体征与气压跳动（让界面具备真实在线感，但不喧宾夺主）
  useEffect(() => {
    const timer = window.setInterval(() => {
      setTeam((prev) =>
        prev.map((p) => {
          const hrDelta = Math.round((Math.random() - 0.5) * 3);
          const nextHr = Math.max(82, Math.min(162, p.heartRate + hrDelta));
          const nextMpa = Math.max(2.4, Number((p.pressureMpa - 0.02).toFixed(2)));
          return { ...p, heartRate: nextHr, pressureMpa: nextMpa };
        }),
      );
    }, 2200);
    return () => window.clearInterval(timer);
  }, []);

  // 按风险等级自动置顶排序（危机 > 预警 > 正常）
  const sortedTeam = useMemo(() => {
    const rank = { critical: 0, warn: 1, normal: 2 };
    return [...team].sort((a, b) => {
      const ra = rank[getRiskLevel(a.pressureMpa, a.heartRate)];
      const rb = rank[getRiskLevel(b.pressureMpa, b.heartRate)];
      if (ra !== rb) return ra - rb;
      return a.pressureMpa - b.pressureMpa;
    });
  }, [team]);

  const selectedPerson = useMemo(
    () => team.find((p) => p.id === selectedId) || sortedTeam[0],
    [team, selectedId, sortedTeam],
  );

  const nowStr = () => new Date().toTimeString().slice(0, 8);

  const toggleCrisisSimulation = () => {
    if (!crisisActive) {
      setCrisisActive(true);
      setTeam((prev) =>
        prev.map((p) =>
          p.id === 'U-02' ? { ...p, pressureMpa: 4.8, heartRate: 149, tempC: 74 } : p,
        ),
      );
      setSelectedId('U-02');
      setLogs((prev) => [
        ...prev,
        {
          time: nowStr(),
          sender: '三级告警引擎',
          text: '【空呼低压危机】攻坚一班·陈志强 剩余气压 4.8MPa (预计可用 <5 分钟)，已自动置顶并高亮！',
          alert: true,
        },
      ]);
    } else {
      setCrisisActive(false);
      setTeam((prev) =>
        prev.map((p) =>
          p.id === 'U-02' ? { ...p, pressureMpa: 21.4, heartRate: 114, tempC: 55 } : p,
        ),
      );
      setLogs((prev) => [
        ...prev,
        { time: nowStr(), sender: '系统', text: '陈志强已完成备用气瓶更换，体征与空呼压力恢复正常。' },
      ]);
    }
  };

  const sendCommand = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setLogs((prev) => [
      ...prev,
      { time: nowStr(), sender: `指挥台 → ${selectedPerson.name}`, text: clean },
    ]);
    setCmdInput('');
  };

  const triggerExpertConsult = () => {
    setLogs((prev) => [
      ...prev,
      {
        time: nowStr(),
        sender: '专家组协同',
        text: '已向建筑结构与危化专家组同步五层热成像及单兵态势数据包。',
      },
    ]);
  };

  const generateAiProfile = () => {
    const p = selectedPerson;
    const avg = Math.round(p.radar.reduce((a, b) => a + b, 0) / p.radar.length);
    const full = `综合评定 ${avg} 分（${p.squad} · ${p.role}）：技战术(${p.radar[1]})与心理抗压(${p.radar[2]})表现突出，适合承担高层内攻及复杂低能见度环境作业；建议下一周期针对相对短板项开展专项轮训。`;
    setAiEvalText('');
    let idx = 0;
    const timer = window.setInterval(() => {
      idx += 4;
      setAiEvalText(full.slice(0, idx));
      if (idx >= full.length) window.clearInterval(timer);
    }, 24);
  };

  const currentCase = REVIEW_CASES[caseKey];
  const currentNode = currentCase.nodes[Math.min(activeNodeIdx, currentCase.nodes.length - 1)];
  const currentVehicle = VEHICLES.find((v) => v.id === vehicleId) || VEHICLES[0];

  // 计算六维雷达图顶点
  const radarLabels = ['体能', '技战术', '心理', '理论', '协同', '应变'];
  const radarPoints = selectedPerson.radar
    .map((val, i) => {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / 6;
      const r = (val / 100) * 76;
      return `${110 + Math.cos(angle) * r},${105 + Math.sin(angle) * r}`;
    })
    .join(' ');

  return (
    <section
      className={`not-prose my-10 overflow-hidden rounded-xl border border-ink-700 bg-[#11151a] text-fg ${
        expanded ? 'fixed inset-3 z-50 my-0 flex flex-col shadow-2xl' : ''
      }`}
    >
      {/* 顶部系统栏与四大业务模块导航 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-700 bg-ink-950 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'incident', label: '警情态势' },
              { key: 'safety', label: '安全与复盘' },
              { key: 'profile', label: '单兵能力画像' },
              { key: 'logistics', label: '战备物资' },
            ] as Array<{ key: TabKey; label: string }>
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === item.key
                  ? 'bg-accent/15 text-accent ring-1 ring-accent/50'
                  : 'text-muted hover:bg-ink-900 hover:text-fg'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="hidden items-center gap-1.5 text-muted sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            前端闭环仿真数据 · 可直接点击操作
          </span>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="rounded border border-ink-600 px-2.5 py-1 text-xs text-muted hover:text-fg"
          >
            {expanded ? '退出全屏' : '放大视图'}
          </button>
        </div>
      </div>

      {/* 主体业务视图区 */}
      <div className={`p-4 ${expanded ? 'flex-1 overflow-y-auto' : ''}`}>
        {/* ==================== 模块 1：警情态势 ==================== */}
        {tab === 'incident' && (
          <div className="grid gap-4 lg:grid-cols-12">
            {/* 左栏：指挥通讯流 */}
            <div className="flex flex-col justify-between rounded-lg border border-ink-700 bg-ink-950/70 p-3.5 lg:col-span-4">
              <div>
                <div className="flex items-center justify-between border-b border-ink-700/80 pb-2.5">
                  <div>
                    <div className="text-xs font-semibold text-fg">接警调度与实时通讯</div>
                    <div className="text-[11px] text-muted">东城商住综合体火情 · 三级响应</div>
                  </div>
                  <button
                    type="button"
                    onClick={triggerExpertConsult}
                    className="shrink-0 whitespace-nowrap rounded border border-ink-600 px-2 py-1 text-[11px] text-muted hover:border-accent/50 hover:text-accent"
                  >
                    专家组会商
                  </button>
                </div>

                <div className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1 text-xs">
                  {logs.slice(-6).map((log, i) => (
                    <div
                      key={i}
                      className={`rounded-md p-2 ${
                        log.alert
                          ? 'border border-warn/50 bg-warn/10 text-fg'
                          : 'bg-ink-900/90 text-zinc-300'
                      }`}
                    >
                      <div className="flex justify-between font-mono text-[10px] text-muted">
                        <span className={log.alert ? 'font-semibold text-warn' : 'text-accent'}>{log.sender}</span>
                        <span>{log.time}</span>
                      </div>
                      <p className="mt-1 leading-relaxed">{log.text}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-3 border-t border-ink-700/80 pt-2.5">
                <div className="mb-2 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => sendCommand('报告当前楼层能见度与空呼余量')}
                    className="rounded bg-ink-800 px-2 py-0.5 text-[11px] text-muted hover:text-fg"
                  >
                    查空呼余量
                  </button>
                  <button
                    type="button"
                    onClick={() => sendCommand('立即按双人编组交替撤回避难层')}
                    className="rounded bg-warn/15 px-2 py-0.5 text-[11px] text-warn hover:bg-warn/25"
                  >
                    下发撤离令
                  </button>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendCommand(cmdInput);
                  }}
                  className="flex gap-1.5"
                >
                  <input
                    value={cmdInput}
                    onChange={(e) => setCmdInput(e.target.value)}
                    placeholder={`向 ${selectedPerson.name} 发送指令...`}
                    className="min-w-0 flex-1 rounded border border-ink-700 bg-ink-900 px-2.5 py-1.5 text-xs text-fg placeholder:text-muted focus:border-accent focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded bg-accent px-3 py-1.5 text-xs font-medium text-ink-950 hover:brightness-110"
                  >
                    发送
                  </button>
                </form>
              </div>
            </div>

            {/* 中栏：矢量室内外定位 / Z 轴纵向楼层剖面 / 单兵红外图传 */}
            <div className="flex flex-col justify-between gap-3 lg:col-span-5">
              <div className="rounded-lg border border-ink-700 bg-ink-950/70 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                  <div className="text-xs font-semibold text-fg">三维空间态势与单兵图传</div>
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        { k: 'plan', l: '建筑平面' },
                        { k: 'elevation', l: 'Z轴楼层剖面' },
                        { k: 'thermal', l: '单兵热成像' },
                        { k: 'drone', l: '高空无人机' },
                      ] as Array<{ k: MapMode; l: string }>
                    ).map((m) => (
                      <button
                        key={m.k}
                        type="button"
                        onClick={() => setMapMode(m.k)}
                        className={`rounded px-2 py-0.5 text-[11px] ${
                          mapMode === m.k ? 'bg-accent/20 text-accent' : 'bg-ink-900 text-muted hover:text-fg'
                        }`}
                      >
                        {m.l}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 视图 1：矢量平面态势图 */}
                {mapMode === 'plan' && (
                  <div className="relative h-56 overflow-hidden rounded border border-ink-800 bg-[#0c1015]">
                    <svg viewBox="0 0 260 170" className="h-full w-full">
                      {/* 建筑平面墙体结构 */}
                      <rect x="20" y="18" width="220" height="134" fill="#121820" stroke="#2c3644" strokeWidth="1.5" />
                      <line x1="105" y1="18" x2="105" y2="152" stroke="#26303d" strokeWidth="1" />
                      <line x1="20" y1="88" x2="240" y2="88" stroke="#26303d" strokeWidth="1" strokeDasharray="4 3" />
                      <rect x="148" y="28" width="78" height="50" rx="3" fill="#d9825b" fillOpacity="0.12" stroke="#d9825b" strokeOpacity="0.45" strokeDasharray="3 2" />
                      <text x="154" y="42" fill="#d9825b" fontSize="8">高温火源核心区 (5F)</text>
                      <text x="28" y="32" fill="#6e7785" fontSize="8">西侧防烟楼梯间</text>
                      <text x="28" y="142" fill="#6e7785" fontSize="8">WGS84→GCJ-02 本地实时纠偏已生效</text>

                      {/* 单兵实时信标（可点击切换选中人员） */}
                      {team.map((p) => {
                        const cx = 20 + (p.x / 100) * 220;
                        const cy = 18 + (p.y / 100) * 134;
                        const risk = getRiskLevel(p.pressureMpa, p.heartRate);
                        const color = risk === 'critical' ? '#ef4444' : risk === 'warn' ? '#d9825b' : '#4cc3a6';
                        const isSel = p.id === selectedPerson.id;
                        return (
                          <g
                            key={p.id}
                            onClick={() => setSelectedId(p.id)}
                            className="cursor-pointer"
                          >
                            {isSel && (
                              <circle cx={cx} cy={cy} r="12" fill={color} fillOpacity="0.18" stroke={color} strokeWidth="1" />
                            )}
                            <circle cx={cx} cy={cy} r="5" fill={color} />
                            <text x={cx + 7} y={cy + 3} fill="#eceff3" fontSize="8.5">
                              {p.name} ({p.floor > 0 ? `${p.floor}F` : `B${Math.abs(p.floor)}`})
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                )}

                {/* 视图 2：Z 轴纵向楼层态势图 */}
                {mapMode === 'elevation' && (
                  <div className="flex h-56 flex-col justify-between rounded border border-ink-800 bg-[#0c1015] p-3 text-xs">
                    {[6, 5, 3, 1, -1].map((fl) => {
                      const members = team.filter((p) => p.floor === fl);
                      return (
                        <div key={fl} className="flex items-center gap-3 border-b border-ink-800/80 pb-1.5 last:border-none">
                          <span className="w-14 shrink-0 font-mono text-[11px] text-muted">
                            {fl > 0 ? `+${fl}F` : `B${Math.abs(fl)}`} 层
                          </span>
                          <div className="flex flex-1 flex-wrap gap-1.5">
                            {members.length === 0 ? (
                              <span className="text-[11px] text-ink-600">无作业人员</span>
                            ) : (
                              members.map((m) => {
                                const risk = getRiskLevel(m.pressureMpa, m.heartRate);
                                return (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => setSelectedId(m.id)}
                                    className={`rounded px-2 py-0.5 text-[11px] ${
                                      risk === 'critical'
                                        ? 'bg-red-500/20 text-red-300 ring-1 ring-red-500/50'
                                        : m.id === selectedPerson.id
                                          ? 'bg-accent/20 text-accent ring-1 ring-accent/50'
                                          : 'bg-ink-800 text-fg'
                                    }`}
                                  >
                                    {m.name} ({m.zMeters}m · {m.pressureMpa}MPa)
                                  </button>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 视图 3 & 4：模拟单兵头盔热成像 / 无人机高空红外图传 */}
                {(mapMode === 'thermal' || mapMode === 'drone') && (
                  <div className="relative grid h-56 place-items-center overflow-hidden rounded border border-ink-800 bg-[#10131c]">
                    <svg viewBox="0 0 260 160" className="h-full w-full">
                      <defs>
                        <radialGradient id="heatSpot" cx="58%" cy="46%" r="40%">
                          <stop offset="0%" stopColor="#ff5722" stopOpacity="0.78" />
                          <stop offset="55%" stopColor="#d9825b" stopOpacity="0.32" />
                          <stop offset="100%" stopColor="#10131c" stopOpacity="0" />
                        </radialGradient>
                      </defs>
                      <rect width="260" height="160" fill="url(#heatSpot)" />
                      <line x1="130" y1="62" x2="130" y2="98" stroke="#4cc3a6" strokeWidth="0.9" />
                      <line x1="112" y1="80" x2="148" y2="80" stroke="#4cc3a6" strokeWidth="0.9" />
                      <circle cx="130" cy="80" r="14" fill="none" stroke="#4cc3a6" strokeOpacity="0.6" strokeDasharray="3 2" />
                      <text x="12" y="18" fill="#eceff3" fontSize="8.5" fontFamily="monospace">
                        {mapMode === 'thermal'
                          ? `CAM: ${selectedPerson.name} 头盔双光谱图传 (SharedWorker Stream)`
                          : 'UAV: 高空红外俯视态势流 (RTK 厘米级定位)'}
                      </text>
                      <text x="12" y="146" fill="#4cc3a6" fontSize="8.5" fontFamily="monospace">
                        中心测温: {selectedPerson.tempC}°C | 空呼: {selectedPerson.pressureMpa} MPa
                      </text>
                    </svg>
                  </div>
                )}
              </div>

              {/* 底部：当前选中单兵实时体征与语音对讲控制舱 */}
              <div className="rounded-lg border border-ink-700 bg-ink-950/70 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-semibold text-fg">{selectedPerson.name}</span>
                    <span className="ml-2 text-xs text-muted">
                      {selectedPerson.squad} · {selectedPerson.role}
                    </span>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPttActive((v) => !v)}
                      className={`rounded border px-2.5 py-1 text-xs ${
                        pttActive
                          ? 'border-accent bg-accent/20 text-accent'
                          : 'border-ink-600 text-muted hover:text-fg'
                      }`}
                    >
                      {pttActive ? '对讲通话中 (WSS)' : '发起单兵对讲'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMapMode('thermal')}
                      className="rounded border border-ink-600 px-2.5 py-1 text-xs text-muted hover:text-fg"
                    >
                      调取图传
                    </button>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2.5 text-xs">
                  <div className="rounded bg-ink-900 p-2">
                    <div className="text-muted">空呼气压 (满 30MPa)</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-fg">
                      {selectedPerson.pressureMpa} MPa ({Math.round((selectedPerson.pressureMpa / 30) * 100)}%)
                    </div>
                  </div>
                  <div className="rounded bg-ink-900 p-2">
                    <div className="text-muted">实时心率 / 预计续航</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-fg">
                      {selectedPerson.heartRate} bpm · {Math.max(3, Math.round(selectedPerson.pressureMpa * 1.6))} 分
                    </div>
                  </div>
                  <div className="rounded bg-ink-900 p-2">
                    <div className="text-muted">纵向高度 / 环境温度</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-fg">
                      {selectedPerson.zMeters}m · {selectedPerson.tempC}°C
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 右栏：风险驱动自动置顶队列 */}
            <div className="flex flex-col justify-between rounded-lg border border-ink-700 bg-ink-950/70 p-3.5 lg:col-span-3">
              <div>
                <div className="flex items-center justify-between gap-2 border-b border-ink-700/80 pb-2.5">
                  <span className="text-xs font-semibold text-fg">风险置顶单兵队列</span>
                  <button
                    type="button"
                    onClick={toggleCrisisSimulation}
                    className={`shrink-0 whitespace-nowrap rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                      crisisActive
                        ? 'bg-ink-800 text-fg hover:bg-ink-700'
                        : 'bg-warn/20 text-warn ring-1 ring-warn/50 hover:bg-warn/30'
                    }`}
                  >
                    {crisisActive ? '恢复正常气压' : '模拟低压险情'}
                  </button>
                </div>

                <div className="mt-3 space-y-2">
                  {sortedTeam.map((p) => {
                    const risk = getRiskLevel(p.pressureMpa, p.heartRate);
                    const pct = Math.min(100, Math.max(0, Math.round((p.pressureMpa / 30) * 100)));
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedId(p.id)}
                        className={`w-full rounded-md border p-2.5 text-left text-xs transition-all ${
                          risk === 'critical'
                            ? 'border-red-500/70 bg-red-500/10'
                            : p.id === selectedPerson.id
                              ? 'border-accent/60 bg-ink-900'
                              : 'border-ink-800 bg-ink-900/60 hover:border-ink-600'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-fg">
                            {p.name}
                            <span className="ml-1.5 text-[11px] font-normal text-muted">
                              {p.floor > 0 ? `+${p.floor}F` : `B${Math.abs(p.floor)}`}
                            </span>
                          </span>
                          <span
                            className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              risk === 'critical'
                                ? 'bg-red-500/25 text-red-300'
                                : risk === 'warn'
                                  ? 'bg-warn/20 text-warn'
                                  : 'bg-accent/15 text-accent'
                            }`}
                          >
                            {risk === 'critical' ? '危机置顶' : risk === 'warn' ? '余量预警' : '正常'}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-muted">
                          <span>空呼 {p.pressureMpa}MPa</span>
                          <span>♥ {p.heartRate}</span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-ink-800">
                          <div
                            className={`h-full transition-all ${
                              risk === 'critical' ? 'bg-red-500' : risk === 'warn' ? 'bg-warn' : 'bg-accent'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                提示：点击右上角「模拟低压险情」，观察异常指战员自动跃升至列表首位并联动通讯告警。
              </p>
            </div>
          </div>
        )}

        {/* ==================== 模块 2：作战安全与双轨复盘 ==================== */}
        {tab === 'safety' && (
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="rounded-lg border border-ink-700 bg-ink-950/70 p-4 lg:col-span-4">
              <div className="text-xs font-semibold text-fg">数字化灾害处置预案</div>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCaseKey('highrise');
                    setActiveNodeIdx(0);
                  }}
                  className={`flex-1 rounded border px-2.5 py-1.5 text-xs ${
                    caseKey === 'highrise' ? 'border-accent/60 bg-accent/15 text-accent' : 'border-ink-700 text-muted'
                  }`}
                >
                  高层建筑火灾
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCaseKey('chemical');
                    setActiveNodeIdx(0);
                  }}
                  className={`flex-1 rounded border px-2.5 py-1.5 text-xs ${
                    caseKey === 'chemical' ? 'border-accent/60 bg-accent/15 text-accent' : 'border-ink-700 text-muted'
                  }`}
                >
                  危化装置泄漏
                </button>
              </div>

              <div className="mt-4 text-xs font-medium text-fg">{currentCase.preplanTitle}</div>
              <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-muted">
                {currentCase.steps.map((s, idx) => (
                  <li key={idx} className="rounded bg-ink-900/80 p-2.5">
                    {s}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-ink-700 bg-ink-950/70 p-4 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-fg">{currentCase.name} · 攻坚线 / 搜救线双轨时间轴</div>
                <div className="flex gap-4 text-[11px] text-muted">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-accent" /> 攻坚控火线
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-warn" /> 侦检搜救线
                  </span>
                </div>
              </div>

              <div className="mt-3 h-52 rounded border border-ink-800 bg-[#0c1015] p-2">
                <svg viewBox="0 0 320 140" className="h-full w-full">
                  {[30, 65, 100].map((gy) => (
                    <line key={gy} x1="16" y1={gy} x2="304" y2={gy} stroke="#1d242e" strokeDasharray="3 3" />
                  ))}
                  {['攻坚线', '搜救线'].map((trackName) => {
                    const pts = currentCase.nodes
                      .filter((n) => n.track === trackName)
                      .map((n) => `${(n.x / 100) * 280 + 20},${(n.y / 100) * 110 + 12}`)
                      .join(' ');
                    return (
                      <polyline
                        key={trackName}
                        fill="none"
                        stroke={trackName === '攻坚线' ? '#4cc3a6' : '#d9825b'}
                        strokeWidth="2"
                        points={pts}
                      />
                    );
                  })}

                  {currentCase.nodes.map((node, idx) => {
                    const cx = (node.x / 100) * 276 + 22;
                    const cy = (node.y / 100) * 102 + 16;
                    const isMain = node.track === '攻坚线';
                    const color = isMain ? '#4cc3a6' : '#d9825b';
                    const active = idx === activeNodeIdx;
                    return (
                      <g key={idx} onClick={() => setActiveNodeIdx(idx)} className="cursor-pointer">
                        {active && <circle cx={cx} cy={cy} r="9" fill={color} fillOpacity="0.22" />}
                        <circle cx={cx} cy={cy} r="4.5" fill={color} stroke="#0e1013" strokeWidth="1.5" />
                        <text
                          x={cx}
                          y={isMain ? cy - 8 : cy + 14}
                          textAnchor="middle"
                          fill="#eceff3"
                          fontSize="7.5"
                        >
                          {node.time} {node.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="mt-3 rounded border border-ink-800 bg-ink-900 p-3 text-xs">
                <div className="flex items-center gap-2 font-mono text-accent">
                  <span>[{currentNode.time}]</span>
                  <span>{currentNode.track}</span>
                  <span>·</span>
                  <span className="font-sans font-semibold text-fg">{currentNode.label}</span>
                </div>
                <p className="mt-1.5 text-zinc-300">{currentNode.detail}</p>
              </div>
            </div>
          </div>
        )}

        {/* ==================== 模块 3：单兵能力画像 ==================== */}
        {tab === 'profile' && (
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="rounded-lg border border-ink-700 bg-ink-950/70 p-4 lg:col-span-3">
              <div className="text-xs font-semibold text-fg">班组人员检索</div>
              <div className="mt-2.5 flex flex-wrap gap-1">
                {['全部', '攻坚一班', '搜救二班', '侦检三班'].map((sq) => (
                  <button
                    key={sq}
                    type="button"
                    onClick={() => setSquadFilter(sq)}
                    className={`rounded px-2 py-0.5 text-[11px] ${
                      squadFilter === sq ? 'bg-accent/20 text-accent' : 'bg-ink-900 text-muted'
                    }`}
                  >
                    {sq}
                  </button>
                ))}
              </div>
              <div className="mt-3 space-y-1.5">
                {team
                  .filter((p) => squadFilter === '全部' || p.squad === squadFilter)
                  .map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(p.id);
                        setOpenMissionIdx(0);
                        setAiEvalText('');
                      }}
                      className={`flex w-full items-center justify-between rounded border px-3 py-2 text-left text-xs ${
                        p.id === selectedPerson.id
                          ? 'border-accent/60 bg-ink-900 text-fg'
                          : 'border-ink-800 text-muted hover:text-fg'
                      }`}
                    >
                      <span className="font-medium">{p.name}</span>
                      <span className="text-[11px]">{p.squad}</span>
                    </button>
                  ))}
              </div>
            </div>

            <div className="rounded-lg border border-ink-700 bg-ink-950/70 p-4 lg:col-span-5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold text-fg">{selectedPerson.name} · 六维能力雷达</div>
                  <div className="text-xs text-muted">{selectedPerson.role}</div>
                </div>
                <button
                  type="button"
                  onClick={generateAiProfile}
                  className="rounded border border-accent/50 bg-accent/15 px-2.5 py-1 text-xs text-accent hover:bg-accent/25"
                >
                  生成评估报告
                </button>
              </div>

              <div className="mt-2 grid place-items-center">
                <svg viewBox="0 0 220 210" className="h-52 w-52">
                  {[26, 52, 76].map((r) => (
                    <circle key={r} cx="110" cy="105" r={r} fill="none" stroke="#242c37" strokeDasharray="2 2" />
                  ))}
                  {radarLabels.map((lb, i) => {
                    const angle = -Math.PI / 2 + (i * Math.PI * 2) / 6;
                    const x2 = 110 + Math.cos(angle) * 78;
                    const y2 = 105 + Math.sin(angle) * 78;
                    const lx = 110 + Math.cos(angle) * 95;
                    const ly = 105 + Math.sin(angle) * 95;
                    return (
                      <g key={lb}>
                        <line x1="110" y1="105" x2={x2} y2={y2} stroke="#242c37" />
                        <text x={lx} y={ly + 3} textAnchor="middle" fill="#949ca8" fontSize="9.5">
                          {lb} {selectedPerson.radar[i]}
                        </text>
                      </g>
                    );
                  })}
                  <polygon
                    points={radarPoints}
                    fill="#4cc3a6"
                    fillOpacity="0.22"
                    stroke="#4cc3a6"
                    strokeWidth="1.8"
                  />
                </svg>
              </div>

              {aiEvalText && (
                <div className="rounded border border-ink-700 bg-ink-900 p-3 text-xs leading-relaxed text-zinc-300">
                  {aiEvalText}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-ink-700 bg-ink-950/70 p-4 lg:col-span-4">
              <div className="text-xs font-semibold text-fg">实战出勤履历（点击展开详情）</div>
              <div className="mt-3 space-y-2">
                {selectedPerson.missions.map((m, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setOpenMissionIdx(idx)}
                    className="w-full rounded border border-ink-800 bg-ink-900 p-3 text-left text-xs hover:border-ink-600"
                  >
                    <div className="flex justify-between font-mono text-[11px] text-muted">
                      <span>{m.date}</span>
                      <span className="text-accent">{m.role}</span>
                    </div>
                    <div className="mt-1 font-medium text-fg">{m.title}</div>
                    {openMissionIdx === idx && <p className="mt-2 leading-relaxed text-muted">{m.detail}</p>}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ==================== 模块 4：战备物资与执勤车辆 ==================== */}
        {tab === 'logistics' && (
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="rounded-lg border border-ink-700 bg-ink-950/70 p-4 lg:col-span-7">
              <div className="flex items-center justify-between pb-3">
                <span className="text-xs font-semibold text-fg">站级战备器材库存监测</span>
                <button
                  type="button"
                  onClick={() => setShortageOnly((v) => !v)}
                  className={`rounded border px-2.5 py-1 text-xs ${
                    shortageOnly ? 'border-warn/60 bg-warn/15 text-warn' : 'border-ink-700 text-muted hover:text-fg'
                  }`}
                >
                  {shortageOnly ? '显示全部物资' : '仅看紧缺物资'}
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-ink-700 text-muted">
                    <tr>
                      <th className="py-2">器材名称</th>
                      <th className="py-2">分类</th>
                      <th className="py-2 font-mono">库存 / 阈值</th>
                      <th className="py-2">状态</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-800">
                    {INVENTORY.filter((item) => !shortageOnly || item.stock < item.min).map((item) => {
                      const short = item.stock < item.min;
                      return (
                        <tr key={item.name}>
                          <td className="py-2 pr-2 text-fg">{item.name}</td>
                          <td className="py-2 pr-2 text-muted">{item.cat}</td>
                          <td className="py-2 pr-2 font-mono text-zinc-300">
                            {item.stock} / {item.min}
                          </td>
                          <td className="py-2">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] ${
                                short ? 'bg-warn/20 text-warn' : 'bg-accent/15 text-accent'
                              }`}
                            >
                              {short ? `缺口 ${item.min - item.stock}` : '充足'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-lg border border-ink-700 bg-ink-950/70 p-4 lg:col-span-5">
              <div className="text-xs font-semibold text-fg">执勤车辆参数与随车器材</div>
              <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                {VEHICLES.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setVehicleId(v.id)}
                    className={`rounded border p-2 text-left text-xs ${
                      v.id === currentVehicle.id
                        ? 'border-accent/60 bg-ink-900 text-fg'
                        : 'border-ink-800 text-muted hover:text-fg'
                    }`}
                  >
                    <div className="font-mono font-semibold text-accent">{v.callSign}</div>
                    <div className="mt-0.5 truncate text-[11px]">{v.type}</div>
                  </button>
                ))}
              </div>

              <div className="mt-3 rounded border border-ink-800 bg-ink-900 p-3 text-xs">
                <div className="flex justify-between">
                  <span className="font-medium text-fg">{currentVehicle.type}</span>
                  <span className="font-mono text-muted">{currentVehicle.plate}</span>
                </div>
                <div className="mt-1.5 text-muted">核心工况：{currentVehicle.pumpMpa}</div>
                {currentVehicle.waterMax > 0 && (
                  <div className="mt-2">
                    <div className="flex justify-between text-[11px] text-muted">
                      <span>当前载水量</span>
                      <span className="font-mono text-fg">
                        {currentVehicle.waterCur}t / {currentVehicle.waterMax}t
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-ink-800">
                      <div
                        className="h-full bg-accent"
                        style={{ width: `${(currentVehicle.waterCur / currentVehicle.waterMax) * 100}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="mt-3 flex gap-1 border-t border-ink-800 pt-2.5">
                  {(['灭火类', '破拆类', '防护类', '侦检类'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setGearCat(c)}
                      className={`rounded px-2 py-0.5 text-[11px] ${
                        gearCat === c ? 'bg-accent/20 text-accent' : 'bg-ink-950 text-muted'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <ul className="mt-2 space-y-1 text-zinc-300">
                  {currentVehicle.gear[gearCat].map((g) => (
                    <li key={g}>· {g}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
