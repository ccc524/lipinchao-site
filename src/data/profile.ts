// 个人信息集中管理：后续补充资料只改此文件即可同步全站。
export const TODO = '【待补充】';

export const profile = {
  name: '李品超',
  title: '具身智能与机器人平台工程师',
  tagline: '让机器人走出实验室',
  subTagline: '真机联调 · 实时平台 · 商业交付',
  intro:
    '桂林电子科技大学人工智能专业本科，两年上市公司具身智能方向一线研发与政企解决方案交付实战。具备“双足人形机器人真机联调（ROS2 / 3D 激光 SLAM / 双端远控软件）+ 异构硬件实时管控平台全栈上线（WebSocket / WebRTC / GIS 纠偏 / 云端 Nginx 多路 WSS 网关）+ 百万级多品牌机器人总集成架构与成本风控”复合闭环能力；曾担任团队 AI 与具身研发岗技术面试官，擅长在缺乏现成文档条件下通过源码级排障打通异构硬件链路。',
  location: '广东 · 广州',
  status: TODO,
  education: {
    school: '桂林电子科技大学',
    major: '人工智能',
    degree: '本科',
    period: '2021.09 – 2025.06',
    thesis: '基于深度学习的印制电路板（PCB）微小缺陷检测与 YOLO11 小目标特征增强改进',
    courses: '机器学习、深度学习、机器人学导论、操作系统、计算机网络、信息论、数字图像处理',
  },
  awards: [
    { name: '“钉钉杯”全国大学生大数据挑战赛 全国三等奖', year: '2023' },
    { name: '“桂林银行杯”数据建模竞赛 第六名', year: '2023' },
  ],
  contact: {
    email: TODO,
    github: TODO,
    wechat: TODO,
    phone: '',
  },
  avatar: '',
  resumePdf: '',
};

/** 面向 HR 与技术主管的四维核心竞争力总结（在二级页 /about 完整展开） */
export const coreStrengths = [
  {
    title: '从 0 到 1 独立开荒与真机落地能力',
    detail:
      '作为团队具身智能方向首发研发人员，在零历史技术沉淀下独立打通宇树 G1 EDU 双足人形机器人 CMake 底层 SDK、Livox Mid-360 三维激光 SLAM、多外设供电拓扑，并自研 Windows 桌面端（.exe）与 Android 移动端（Kotlin）双平台 SSH/HTTP 远程控制面板，保障大型国际展会零失误现场演示。',
  },
  {
    title: '无文档黑盒 SDK 源码级排障能力',
    detail:
      '面对第三方商业音视频调度库官方文档缺失关键参数、后台静默不建连的阻塞难题，通过逆向审计底层源码定位 SharedWorker 双层路由机制与隐藏初始化参数（pagename="main"）及同步渲染时序，编写自动化单元测试并沉淀团队内部实战接口规范。',
  },
  {
    title: '端到端生产上线与高可靠工程意识',
    detail:
      '不止步于本地 localhost 原型验证：独立设计云服务器 Nginx 纯静态托管 + SSL 证书终止 + 多路 WebSocket Upgrade 反向代理架构突破浏览器 WebRTC HTTPS 混合内容沙箱；前端实现纯数学 WGS84→GCJ-02 零配额纠偏；对接政企大模型流式网关实现非标心跳帧清洗与端侧可打断语音交互。',
  },
  {
    title: '商业总集成架构、成本核算与团队把关视野',
    detail:
      '主导百万级市政多品牌异构机器人（防腐巡检、工业清扫、自动机场无人机、四类工业安全 CV）统一管控平台分层解耦设计与十余模块内部研发成本核算，重构稳健的工程可验收条款；同时担任团队 AI/Agent 与机器人研发岗技术面试官，制定 5 大方向 60 分钟结构化代码级核验标准。',
  },
];

export const skills = [
  {
    group: '具身智能与机器人系统',
    items: [
      'ROS / ROS2 (Foxy · Humble)',
      'TF 坐标变换树与 URDF 建模',
      'Livox Mid-360 3D 激光雷达驱动',
      'FAST-LIO 三维激光惯性里程计',
      'CloudCompare 点云裁剪去噪分割',
      'slam_toolbox / Navigation2 路径规划',
      '宇树 G1 EDU / Go2 / A2-w (unitree_sdk2)',
      'RealSense D435i / Inspire 灵巧手 (RS485)',
      'MuJoCo / Isaac Gym / ORCA 多物理场仿真',
      'MediaPipe Holistic 3D 动作重定向评估',
    ],
  },
  {
    group: '实时管控平台与跨端开发',
    items: [
      'Python (Paramiko / FastAPI / Flask / Tkinter)',
      'Vue3 / Vite / TypeScript / React',
      'Android 移动端远控 (Kotlin / JSch / OkHttp3 / 协程)',
      'WebSocket / WSS 双工长连接与断线重连',
      '浏览器 SharedWorker 多线程音视频 SDK 集成',
      'WebRTC 单兵实时图传与集群语音对讲 (PTT)',
      'WGS84 → GCJ-02 本地零延迟坐标纠偏',
      '云服务器 Nginx SSL 终止与多路 WSS 反向代理',
      'HTTPS SSO 单点免登录验签集成',
    ],
  },
  {
    group: '计算机视觉与大模型智能体',
    items: [
      'YOLO (v5 / v10 / v11) 小目标检测改进',
      'Faster R-CNN / RT-DETR 范式评测与消融分析',
      'ONNX / TorchScript 跨后端导出验证',
      'NVIDIA Jetson (Nano / Orin) 边缘端侧部署',
      '工业 NVR 视频流多帧 ROI 防误报规则设计',
      '大模型 SSE (text/event-stream) 流式清洗代理',
      '端侧实时语音唤醒与中途打断交互 (py-xiaozhi)',
      'LangGraph StateGraph / Human-in-the-Loop 状态机设计',
      'AI Coding 工程提效 (Antigravity / Claude Code / Cursor)',
    ],
  },
  {
    group: '方案架构、硬件选型与交付管理',
    items: [
      '异构机器人南向 Vendor Adapter 分层解耦架构',
      '人形/四足/轮足/清扫/配送/无人机机场选型报价矩阵',
      '百万级政企技术标书拆解与十余模块软件成本核算',
      '现场踏勘 8 项物理/网络/电磁环境核查标准',
      '视觉算法“告警+截图留痕+人工复核”可验收口径设计',
      '具身与 AI/Agent 研发团队招聘画像与结构化技术面试',
    ],
  },
];

export const timeline = [
  {
    time: '2026.05 – 2026.10',
    title: '主导百万级市政环能多品牌智能巡检、清扫与无人机综合管控平台架构设计、软件成本核算与交付边界澄清',
    kind: 'work',
  },
  {
    time: '2026.06 – 2026.09',
    title: '担任具身智能与 AI/Agent 研发岗技术面试官（编写 5 类方向结构化面试方案）；设计全链路科创研学 AI 机器人产品方案',
    kind: 'work',
  },
  {
    time: '2026.08',
    title: '负责电网具身智能大赛（ORCA 20Hz gRPC 自动判分）仿真攻关资源评估，以及国际枢纽机场 5 款商用机器人量化选型与踏勘标准制定',
    kind: 'work',
  },
  {
    time: '2026.02 – 2026.08',
    title: '负责某市消防救援支队可视化作战态势感知平台五大业务域设计、真实单兵终端与音视频 SDK 源码排障及云端 HTTPS/WSS 生产上线',
    kind: 'work',
  },
  {
    time: '2025.10 – 2026.05',
    title: '研发省级文旅问答大模型 SSE 流式网关清洗代理并打通端侧语音交互；交付酒店、政务大厅服务机器人方案与六轴协作机械臂选型评估',
    kind: 'work',
  },
  {
    time: '2025.05 – 2025.12',
    title: '加入某上市公司具身智能方向任首发研发，从 0 到 1 搭建宇树 G1 EDU 人形机器人 SLAM 导航体系与 Windows/Android 双端远程控制软件，支撑国际光伏展现场协同演示',
    kind: 'work',
  },
  {
    time: '2024.11 – 2025.06',
    title: '桂林电子科技大学人工智能专业本科毕业；完成基于 YOLO11 小目标增强改进的 PCB 微小缺陷检测毕业设计（横向评测 Faster R-CNN / YOLOv10·11 / RT-DETR）',
    kind: 'edu',
  },
  {
    time: '2024.07 – 2024.12',
    title: '完成 YOLOv5 模型 ONNX / TorchScript 跨框架导出与 NVIDIA Jetson Nano ARM64 端侧环境固化及 RAF-DB 实时人脸表情识别边缘部署',
    kind: 'edu',
  },
  {
    time: '2023.06 – 2023.09',
    title: '开展 340~1000nm 高光谱无损检测算法研究（SG 平滑 / SNV / MSC / PLSR）；获“钉钉杯”全国大学生大数据挑战赛三等奖、“桂林银行杯”第六名',
    kind: 'edu',
  },
];

export const nav = [
  { href: '/', label: '首页' },
  { href: '/projects', label: '项目' },
  { href: '/about', label: '个人简介' },
  { href: '/notes', label: '实战笔记' },
];
