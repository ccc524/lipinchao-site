// 个人信息集中管理：后续补充联系方式或简历 PDF 只改此文件即可同步全站。
export const TODO = '【待补充】';

export const profile = {
  name: '李品超',
  title: '具身智能与机器人平台工程师',
  tagline: '让机器人走出实验室',
  subTagline: '真机联调 · 软硬一体终端 · 实时管控平台 · 政企架构交付',
  intro:
    '桂林电子科技大学人工智能专业本科，两年某上市公司具身智能方向一线研发、软硬一体 AI 终端全栈交付与政企解决方案实战。具备“具身机器人真机与灵巧手底层联调（宇树 G1 EDU / ROS2 / FAST-LIO2 三维建图 / navigation_supervisor 监督控制链源码核验 / 双臂因时 RH56 灵巧手视觉遥操作）+ 软硬一体 AI 终端与实时平台生产交付（15 套 ESP32-S3 桌面机器人定制集成 / MCP 独立接入点 / AES-256-GCM 透明落库加密 / 32 项政企内网安全评估 / SharedWorker 音视频 SDK 源码排障与云端多路 WSS 网关）+ 百万级异构多机器人总集成架构与验收风控”复合闭环能力；曾担任团队 AI/Agent 研发岗技术面试官，并沉淀出受控、分层验证的 AI Coding 工程研发工作流。',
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
    email: '1572604759@qq.com',
    github: 'https://github.com/ccc524',
    githubHandle: 'ccc524',
    wechat: '扫码添加微信',
    wechatQr: '/wechat-qr.png',
    phone: '',
  },
  avatar: '',
  resumePdf: '',
};

/** 面向 HR 与技术主管的五维核心竞争力总结（源自技术面试官反推选人矩阵，在二级页 /about 完整展开） */
export const coreStrengths = [
  {
    title: '真机底层联调与末端灵巧控制体感',
    detail:
      '作为团队具身智能首发研发，亲手打通宇树 G1 EDU（Livox Mid-360 + FAST-LIO2 + Nav2）与 Windows/Android 双端远控软件，具备源码级核验 navigation_supervisor 监督隔离链路能力；独立研发基于单目 MediaPipe 6 轴映射与双路 USB-RS485（115200bps）的双臂因时 RH56 灵巧手实时视觉遥操作系统，并掌握 Jetson Orin 双栈容器（ROS2 Humble + ROS1 Noetic）标准化交付。',
  },
  {
    title: '无文档黑盒 SDK 源码逆向与异构协议攻坚',
    detail:
      '面对第三方商业音视频调度库文档缺失导致静默不建连的死局，直接逆向审计底层源码定位 SharedWorker 路由机制与未公开参数（pagename="main"）及同步 CallID 渲染时序；实战对接多品牌特种巡检、工业清扫、自动机场无人机、消防单兵终端与升压站 GIS 局放 Modbus TCP 寄存器协议。',
  },
  {
    title: '软硬一体 AI 终端批量交付与政企安全合规',
    detail:
      '主导某省级通信运营商 15 套 ESP32-S3 桌面机器人端云定制与 7 大模块交付体系：重构“确定性程序分段合并 + 人工预览入库”多格式 RAG 流水线；通过自定义 MyBatis TypeHandler 落地聊天文本与音频 AES-256-GCM 零侵入透明落库加密，完成 32 项政企内网安全合规评估与云端 Nginx SSL + 多路 WSS 生产网关上线。',
  },
  {
    title: '百万级总集成架构、MVP 收敛与验收风控',
    detail:
      '主导百万级市政多品牌异构机器人综合管控平台 14 模块分层解耦架构与约 60 万级内部软件成本拆解；擅长将宏大模糊诉求收敛为单层内网可验收 MVP 样机闭环，并以“约定样本集可检出 + 分级告警 + 自动抓拍留痕 + 人工复核闭环”锁定 100% 可工程验收的商业合同边界。',
  },
  {
    title: '受控 AI Coding 分层验证与技术面试官把关视野',
    detail:
      '曾任团队具身与 AI/Agent 研发岗技术面试官（制定 5 大方向 60 分钟代码级防包装核验方案）；在近四百次人机协同实战会话中沉淀“源码实查防旧文档失真 → 确定性程序补齐模型不可靠性 → 静态/模拟/实机分层验证 → 保留回退基线”的高可靠工程工作流。',
  },
];

/** 三类目标技术岗位的代表作快速导览（辅助不同背景面试官 10 秒定位最关注的项目） */
export const roleFitMatrix = [
  {
    role: '具身智能 / 机器人系统研发方向',
    focus: 'ROS2 导航控制链、3D 激光 SLAM、灵巧手遥操作与多物理场仿真',
    highlights:
      '宇树 G1 3D 激光 SLAM 与化工实训室监督导航集成 · 双臂因时 RH56 灵巧手视觉遥操作 · 电网 ORCA 20Hz gRPC 仿真评估',
  },
  {
    role: 'AI Agent / 软硬一体与实时全栈平台方向',
    focus: 'ESP32-S3 端云联动、MCP 独立部署、AES-256-GCM 加密、WSS 与源码排障',
    highlights:
      '省级运营商 15 套桌面机器人全栈与端云加密交付 · 消防单兵态势平台（SharedWorker 源码逆向 + 多路 WSS） · Dify 编排解耦与 SSE 网关',
  },
  {
    role: '具身智能行业解决方案 / 总集成架构方向',
    focus: '多品牌 Adapter 底座、软件工期成本核算、32 项安全合规与交付风控',
    highlights:
      '百万级市政异构多机器人与无人机统一管控平台 · 园区巡检机器狗 MVP 规划与 10+ 生态伙伴选型体系 · 现场踏勘 8 项红线',
  },
];

export const skills = [
  {
    group: '具身智能与机器人底层',
    items: [
      'ROS2 (Foxy · Humble) / ROS1 双栈容器 (Orin)',
      'TF 坐标树与 URDF 建模',
      'Livox Mid-360 + FAST-LIO / FAST-LIO2 三维建图',
      'move_base_raw + navigation_supervisor 监督隔离核验',
      'slam_toolbox / Navigation2 / CloudCompare 点云精修',
      '宇树 G1 EDU / Go2 / A2-w (unitree_sdk2)',
      '因时 RH56DFTP-2L 六轴灵巧手 (MediaPipe + 双路 USB-RS485)',
      'MuJoCo (WASM + RL 策略推理) / ORCA 仿真评估',
      'MOZI 开源双足人形硬件与 PPO/DAgger 强化学习方案',
    ],
  },
  {
    group: '软硬一体终端与实时全栈平台',
    items: [
      'ESP32-S3 (ESP-IDF 固件) + 小智语音平台 (Python/Java/Vue)',
      '外部 MCP 接入点独立部署与 Blockly 多机齐舞控制',
      'AES-256-GCM 透明落库加密 (MyBatis TypeHandler)',
      '32 项政企内网安全合规评估与日志脱敏审计',
      'WebSocket / WSS 双工长连接与 Nginx 多路反代网关',
      'SharedWorker 多线程音视频调度 SDK 源码级排障',
      'WGS84 → GCJ-02 本地零配额纠偏 / Modbus TCP 局放采集',
      'Windows (.exe) + Android (Kotlin) 双端机器人远控面板',
      'Rust → WebAssembly 高性能点云算子 (rust-anything 门禁)',
    ],
  },
  {
    group: 'AI Agent、视觉与受控 AI Coding',
    items: [
      '多格式文档 RAG（确定性程序分段合并 + 人工预览确认）',
      'Dify / LangGraph 任务编排与独立设备执行层解耦',
      '物理写操作 Human-in-the-Loop 二次确认安全护栏',
      '政企大模型 SSE (text/event-stream) 脏帧清洗网关',
      'YOLO (v5 / v10 / v11) / RT-DETR 小目标检测与 Jetson 部署',
      '工业 NVR 视频流 ROI + 多帧持续命中防误报机制',
      '受控 AI Coding 分层验证与回退基线工作流',
    ],
  },
  {
    group: '总集成架构、生态选型与交付风控',
    items: [
      '异构机器人南向 Vendor Adapter 分层解耦底座',
      '10+ 具身/特种机器人与自动无人机机场选型报价矩阵',
      '百万级招投标技术规范书拆解与 60 万级软件成本核算',
      '园区巡检机器狗 MVP 收敛与 VMware 机库虚拟化部署',
      '空地协同（GNSS/RTK 与室内激光 SLAM）刚体坐标变换路线',
      '现场踏勘 8 项硬指标与 4 条算法可验收合同红线',
      '具身与 AI/Agent 研发团队招聘画像与 60 分钟结构化面试',
    ],
  },
];

export const timeline = [
  {
    time: '2026.10 – 2026.12',
    title: '主导某省级通信运营商 15 套 ESP32-S3 桌面机器人软硬一体定制集成、确定性 RAG、AES-256-GCM 透明落库加密、32 项内网安全评估与 7 大模块终验交付，并输出二期 MOZI 双足人形强化学习方案',
    kind: 'work',
  },
  {
    time: '2026.08 – 2026.11',
    title: '负责高职院校化工实训室宇树 G1 + 灵巧手项目需求拆解（59 项软硬件风险基线台账与独立离线部署方案）及 navigation_supervisor 导航监督链路源码级核验；参与多地政企具身标包技术规范书编制',
    kind: 'work',
  },
  {
    time: '2026.08 – 2026.10',
    title: '建立 10+ 家主流具身/特种机器人生态伙伴评测与报价矩阵，担任 2026 光伏展与生态展现场技术统筹；完成自有园区巡检机器狗首期 MVP 收敛规划、机库服务端 VMware 虚拟化验证及国际机场/电网 ORCA 仿真评估',
    kind: 'work',
  },
  {
    time: '2026.05 – 2026.12',
    title: '主导百万级市政环能多品牌智能巡检、工业清扫与无人机综合管控平台架构设计、升压站 GIS 局放 Modbus TCP 采集规范、约 60 万级内部软件成本核算与商业验收边界锁定',
    kind: 'work',
  },
  {
    time: '2026.05 – 2026.09',
    title: '独立研发单目 MediaPipe + 双路 USB-RS485 双臂因时 RH56 六轴灵巧手实时视觉遥操作系统；完成 Dify 导览机器人编排边界评估，并担任团队具身与 AI/Agent 研发岗技术面试官',
    kind: 'work',
  },
  {
    time: '2026.02 – 2026.08',
    title: '负责某市消防救援支队可视化作战态势感知平台五大业务域设计、真实单兵终端与 SharedWorker 音视频 SDK 源码逆向排障及云服务器 HTTPS + 多路 WSS 生产上线',
    kind: 'work',
  },
  {
    time: '2025.10 – 2026.05',
    title: '参与通用具身人形机器人（Jetson Orin 双栈 Docker 容器）现场部署验收、生活场景 Demo 交付与分公司具身培训；研发省级文旅大模型 SSE 流式清洗代理并交付政务/酒店服务机器人方案',
    kind: 'work',
  },
  {
    time: '2025.05 – 2025.12',
    title: '加入某上市公司具身智能方向任首发研发，从 0 到 1 搭建宇树 G1 EDU 人形机器人 3D 激光 SLAM 导航体系与 Windows/Android 双端远程控制软件，支撑国际级展会人机协同演示',
    kind: 'work',
  },
  {
    time: '2024.11 – 2025.06',
    title: '桂林电子科技大学人工智能专业本科毕业；完成基于 YOLO11 小目标特征增强改进的 PCB 微小缺陷检测毕业设计（横向评测 Faster R-CNN / YOLOv10·11 / RT-DETR）',
    kind: 'edu',
  },
  {
    time: '2023.06 – 2024.12',
    title: '完成 YOLOv5 跨后端导出（ONNX / TorchScript）与 NVIDIA Jetson Nano ARM64 端侧环境固化及实时表情识别部署；开展高光谱无损检测研究，获“钉钉杯”全国三等奖、“桂林银行杯”第六名',
    kind: 'edu',
  },
];

export const nav = [
  { href: '/', label: '首页' },
  { href: '/projects', label: '项目' },
  { href: '/about', label: '个人简介' },
  { href: '/notes', label: '实战笔记' },
];
