---
title: "人形机器人机载双网卡路由冲突、NoMachine 黑屏与 FAST-LIO 建图现场核验手册"
summary: "汇总宇树 G1 等双足机器人在机载 Ubuntu / Jetson 系统联调中的网络分流、远程图形会话冲突、SDK2 编译网卡绑定及 RViz2 三维激光里程计现场三步生死核验。"
date: "2026-01-15"
tags: ["ROS2", "FAST-LIO", "宇树G1", "Linux网络", "激光SLAM"]
---

## 一、机载系统两大高频连接故障秒修

### 故障 1：连上外部调试 Wi-Fi，却 `ping` 不通公网、无法 `apt/pip` 装包
- **根因分析**：人形机器人机载主机通常使用有线以太网口（`eth0`）连接内部激光雷达与电机主控总线，同时使用无线网卡（`wlan0`）连接外部路由器。NetworkManager 默认赋予有线连接更低的路由跃点数（`metric = 100`），导致访问公网的数据包全部被劫持发往封闭的机器人内部总线。
- **永久根治命令**（调高内部总线连接 `metric`，外网流量自动切回 `wlan0`）：

```bash
# 1. 查看活跃连接名称与当前默认路由排序
nmcli connection show
ip route show

# 2. 将内部总线连接（示例名 Wired-Internal）的 metric 调至 41000 并禁止接管默认网关
sudo nmcli connection modify "Wired-Internal" ipv4.route-metric 41000
sudo nmcli connection modify "Wired-Internal" ipv4.never-default yes

# 3. 重新激活内部连接，验证内外网已同时互通
sudo nmcli connection up "Wired-Internal"
ip route | grep default
```

### 故障 2：NoMachine 远程连接机载图形桌面成功，但画面全黑
- **根因分析**：机载 Ubuntu 默认启动的 `gdm3` 显示管理器占用了物理 X-Server 会话，与 NoMachine 虚拟显示服务发生冲突。
- **秒修命令**（先通过 SSH 登录机载系统执行，随后重连 NoMachine 即可恢复桌面）：

```bash
sudo systemctl stop gdm3
sudo /etc/NX/nxserver --restart
```

---

## 二、`unitree_sdk2` 编译与多外设选型避坑要点

1. **CMake 编译与显式网卡绑定**：运行底层关节运动例程时，必须显式传入机载内部通信网卡名称（如 `eth0`），否则 DDS 组播报文可能误走无线网卡导致握手超时：
   ```bash
   mkdir -p build && cd build
   cmake .. && make -j$(nproc)
   ./g1_ankle_swing_example eth0
   ```
2. **二开版本与视野几何铁律**：
   - 凡涉及 ROS2、`unitree_sdk2`、3D 激光 SLAM 或 RS485 灵巧手接入，必须锁定 **EDU 开发版**（基础版不开放底层二次开发接口）；
   - G1 头部标配深度相机默认安装俯角偏下，站立态近距离无法拍全正前方交互者上半身；若开发全身动作模仿（Retargeting），切勿用纯 2D 姿态点硬解 20+ 自由度逆运动学（IK 多解抖动严重），应采用 **外置正视广角/双目相机 + MediaPipe Holistic（540 个 3D 世界坐标关键点）** 或成熟的 VR 遥操作方案。

---

## 三、FAST-LIO 三维激光建图“三步生死核验”与导航选型

现场扫图或联调 `Navigation2` 参数前，按顺序拉起 `robot_state_publisher` → `livox_ros2_driver` → `fast_lio`，在 `rviz2` 中将 **Fixed Frame** 设为 `odom`，用 2 分钟完成以下三步核验（未通过前严禁直接调导航参数）：

1. **点云空间冻结校验**：遥控机器人缓慢步行或原地转向，观察远处墙面与立柱点云是否**牢牢钉在世界坐标系原地不动**、仅有机器人 URDF 模型移动。若墙面跟着机头旋转，立即回头修正 URDF 中 `base_link -> livox_frame` 的静态外参旋转矩阵。
2. **TF 树全链路连续性检查**：展开 RViz2 TF 树，确认 `odom -> base_link -> livox_frame` 连续在线、无高频闪烁或系统时钟/传感器硬件时钟未对齐导致的跳变警告。
3. **5 米无回环直线往返归零**：沿走廊向前直行 5 米后倒退回起点，检查 `base_link` 是否收敛回原点厘米级误差范围内，且 Z 轴无明显抬头或下沉漂移。

### 点云后处理与 ROS2 2D 栅格建图选型结论
- 离线三维点云导出后，使用 **CloudCompare** 裁剪天花板、滤除动态行人噪点并分割静态障碍物；
- 在 ROS2 Foxy / Humble 环境下构建二维占据栅格地图并与 `Navigation2` 联动时，优先选用官方原生搭档 **`slam_toolbox`**（支持在线回环与大规模序列化地图加载，工程配置稳定性显著优于同环境下的 `Cartographer`）。
