// 个人信息集中管理：以后补资料只改这个文件。
// 标记为 TODO 的字段会在页面上显示为「待补充」。
export const TODO = '【待补充】';

export const profile = {
  name: '李品超',
  title: '具身智能工程师',
  tagline: '让机器人走出实验室',
  subTagline: '真机 · 平台 · 交付',
  intro:
    '人工智能本科，两年具身智能一线经验，工作横跨三类事情：调人形机器人真机、做实时管控平台全栈开发并上线、给百万级项目做方案架构和交付把控。习惯在没有现成文档的情况下读源码定位问题，也会用 AI Coding 工具把需求一路推到上线。',
  location: '广东 · 广州', // TODO: 确认常驻城市
  status: TODO, // 例如「在职 · 看机会」
  education: {
    school: '桂林电子科技大学',
    major: '人工智能',
    degree: '本科',
    period: '2021.09 – 2025.06',
    thesis: '基于 YOLO11 改进的 PCB 微小缺陷检测',
  },
  awards: [
    { name: '“钉钉杯”全国大学生大数据挑战赛 三等奖', year: '2023' },
    { name: '“桂林银行杯”数据竞赛 第六名', year: '2023' },
  ],
  contact: {
    email: TODO,
    github: TODO,
    wechat: TODO,
    phone: '', // 不建议公开
  },
  avatar: '', // TODO: 放到 public/images/avatar.jpg 后填写路径
  resumePdf: '', // TODO: 放到 public/resume.pdf 后填写 '/resume.pdf'
};

export const pillars = [
  {
    key: 'robot',
    icon: '🤖',
    title: '真机',
    subtitle: '机器人本体与感知',
    desc: '人形机器人 3D 激光 SLAM、多外设集成、底层网络排障，从零搭建团队的人形机器人开发体系。',
    tags: ['ROS2', 'FAST-LIO', 'Livox Mid-360', 'unitree_sdk2', 'MuJoCo'],
    link: '/projects/humanoid-g1-slam',
  },
  {
    key: 'platform',
    icon: '📡',
    title: '平台',
    subtitle: '实时系统全栈',
    desc: '接入真实单兵终端，做实时定位、图传对讲和风险预警，读 SDK 源码打通连接，HTTPS + WSS 生产上线。',
    tags: ['WebSocket', 'SharedWorker', 'Vue3', 'Nginx', 'GIS 纠偏'],
    link: '/projects/fire-command-platform',
  },
  {
    key: 'solution',
    icon: '🏗️',
    title: '方案',
    subtitle: '异构集成与交付',
    desc: '多品牌机器人和无人机统一接入的平台架构，覆盖软件成本核算、算法验收口径和交付边界风控。',
    tags: ['Adapter 架构', '工业 CV', '成本核算', '交付风控'],
    link: '/projects/multi-robot-platform',
  },
];

export const skills = [
  {
    group: '具身智能与机器人',
    items: ['ROS2 Foxy / Humble', 'FAST-LIO 三维建图', 'Livox Mid-360', 'Nav2 / slam_toolbox', 'unitree_sdk2', 'RealSense D435i', 'CloudCompare', 'MuJoCo / Isaac Gym / ORCA'],
  },
  {
    group: '实时平台与全栈',
    items: ['Python', 'Vue3 / Vite', 'WebSocket / WSS', 'SharedWorker', 'WebRTC', 'WGS84 → GCJ-02', 'Nginx SSL / 反向代理', '阿里云 ECS'],
  },
  {
    group: '视觉与大模型应用',
    items: ['YOLO v5 / v11', 'RT-DETR', 'ONNX / TorchScript', 'Jetson 端侧部署', 'SSE 流式网关', 'LangGraph / Function Calling', '语音交互终端'],
  },
  {
    group: '方案与交付',
    items: ['多品牌硬件选型', '软件模块成本核算', '招投标技术拆解', '算法验收口径设计', '技术面试官'],
  },
];

export const timeline = [
  { time: '2021.09', title: '进入桂林电子科技大学 · 人工智能专业', kind: 'edu' },
  { time: '2023', title: '高光谱无损检测研究；钉钉杯三等奖、桂林银行杯第六名', kind: 'edu' },
  { time: '2024', title: 'YOLOv5 训练与 Jetson Nano 边缘部署；人脸表情识别实训', kind: 'edu' },
  { time: '2025.06', title: '本科毕业，毕设：PCB 微小缺陷检测（YOLO11 改进）', kind: 'edu' },
  { time: '2025.05', title: '加入某上市公司具身智能方向，从零搭建人形机器人开发体系', kind: 'work' },
  { time: '2025.10', title: '文旅、政务、酒店机器人多场景落地；大模型流式网关对接', kind: 'work' },
  { time: '2026.02', title: '某市消防救援支队作战态势感知平台：设计 → 全栈研发 → 上线', kind: 'work' },
  { time: '2026.05', title: '百万级市政异构多机器人管控平台：架构、成本与交付', kind: 'work' },
  { time: '2026.06', title: '担任团队 AI / 具身研发岗技术面试官', kind: 'work' },
  { time: TODO, title: '工作电脑上的更多经历待整理', kind: 'todo' },
];

export const nav = [
  { href: '/', label: '首页' },
  { href: '/projects', label: '项目' },
  { href: '/about', label: '个人简介' },
  { href: '/notes', label: '实战笔记' },
];
