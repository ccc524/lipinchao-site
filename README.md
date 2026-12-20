# 李品超 · 个人技术作品集与实时仿真平台

> 面向具身智能与机器人平台研发方向的全栈技术作品集。线上访问地址：**https://soulmaker.cc/me/**

## 核心工程架构

1. **静态群岛架构（Astro 7 + React 19 + Tailwind CSS v4）**：全站正文构建期 100% 静态预渲染（SSG），重度 3D 与平台交互组件按视口（`client:visible`）按需激活，离屏自动降至 `0%` CPU/GPU 功耗。
2. **浏览器端宇树 G1 闭环强化学习物理仿真（`@mujoco/mujoco` 4.1.0 WASM + Three.js）**：500Hz 刚体接触动力学 + 121.7 KB 纯 `Float32Array` 同步 50Hz LSTM 步态策略推理 + 倒立摆静立/行走平滑切换 + 3D 地面反作用力矢量可视化。
3. **Rust → WebAssembly 点云体素下采样算子（`rust/lidar-voxel-rs`）**：基于 `#![forbid(unsafe_code)]` 开放寻址空间哈希表实现室内走廊激光雷达天花板裁剪与体素重心滤波，通过 `rust-anything` 19 项门禁校验（`251/251 exact`），12 万点批处理较 TypeScript 提速 `5.13×`。
4. **业务平台交互沙盘**：消防作战态势四模块联动指挥台 + 异构多机器人南向 Vendor Adapter 与工业 CV 人工复核工作台。
5. **多模态 HR/面试官专属助手（`server/chat-server.mjs`）**：基于 Orama BM25 + 百炼 Embedding RRF 混合检索，支持直接拖入 PDF / Word (`.docx`) / TXT / 截图格式岗位 JD 进行逐条匹配度核验。

详细研发踩坑与架构演进复盘见 [`docs/网站研发全记录与架构演进复盘.md`](docs/网站研发全记录与架构演进复盘.md)。

---

## 本地开发

```bash
npm install

# 启动前端开发服 (http://localhost:4321)
npm run dev

# 启动多模态面试助手后端 (需先复制 .env.example 为 .env 并填入 DASHSCOPE_API_KEY)
npm run chat:dev

# 重建混合检索知识库索引
npm run kb:index

# 生产静态构建（自动执行 Brotli / Gzip 预压缩）
npm run build
```

---

## GitHub 与云服务器自动化发布工作流

生产服务器采用 **`/opt/lipinchao-site` 源码与发布产物分离 + 时间戳原子软链接（`releases/` → `current`）+ 资源隔离守护进程** 架构，挂载于 `https://soulmaker.cc/me/`，与同机其他业务平台完全隔离、零端口与资源干扰：

- **日常更新上线（本地一条命令完成 Git 推送 + 云端拉取原子发布）**：
  ```bash
  git add -A
  git commit -m "docs: 更新项目或个人简历"
  npm run deploy
  ```
- **仅在云端服务器手动拉取更新或一键秒级回滚**：
  ```bash
  # 拉取 GitHub 最新提交并原子切换上线
  /opt/lipinchao-site/deploy.sh

  # 1 秒回滚至上一历史版本
  /opt/lipinchao-site/deploy.sh --rollback
  ```
