---
title: "人形机器人机载双网卡路由冲突与 FAST-LIO 建图现场核验清单"
summary: "记录双足机器人在连接内部以太网总线与外部调试 Wi-Fi 时的默认网关抢占解法，以及 RViz2 现场三维激光建图的标准化三步质量核验。"
date: "2026-01-15"
tags: ["ROS2", "FAST-LIO", "Linux网络", "激光SLAM"]
---

## 一、问题背景：连上 Wi-Fi 却上不了外网？

在人形机器人机载 Ubuntu 主机上，内部运动控制与激光雷达通常通过有线以太网口（`eth0`）组成局域网，而开发调试与拉取依赖则需要通过无线网卡（`wlan0`）连接外部路由器。

常见坑点是：**有线连接默认分配了更低（优先级更高）的路由 `metric`（通常为 100），导致所有访问公网的数据包都被错误发往机器人内部封闭总线。**

### 根治方案：固定内部总线网卡的 Route Metric

无需每次手动删路由，直接用 `nmcli` 将内部有线连接的路由优先级调低（数值调大），永久生效：

```bash
# 1. 查看当前活跃连接名称与路由 metric
nmcli connection show
ip route show

# 2. 将内部总线连接（示例名 Wired-Internal）的 metric 调至 41000，并禁止其成为默认网关
sudo nmcli connection modify "Wired-Internal" ipv4.route-metric 41000
sudo nmcli connection modify "Wired-Internal" ipv4.never-default yes

# 3. 重新激活连接并验证默认路由已切回 wlan0
sudo nmcli connection up "Wired-Internal"
ip route | grep default
```

---

## 二、FAST-LIO 三维激光建图现场核验三步法

现场采集点云最怕“回到办公室才发现 TF 断了或者尺度飘了”。每次正式扫图前，用 2 分钟在 RViz2 执行以下三步核验：

1. **点云空间冻结测试**：将 RViz2 的 `Fixed Frame` 设为 `odom`，原地缓慢旋转机器人躯干。观察远处墙面与立柱点云是否**死死钉在世界坐标系原地**；若墙面跟着机头一起转，说明雷达外参或 IMU 轴向配置有误。
2. **TF 树连续性检查**：确认 `odom -> base_link -> lidar_frame` 无跳变、无时间戳超时报警（避免机载系统时钟与传感器硬件时钟未对齐）。
3. **5 米无回环往返归零**：沿走廊直线行进约 5 米后原路退回起点，检查里程计坐标是否收敛在起点厘米级误差范围内，确认无明显 Z 轴抬头/低头漂移后再开始全图采集。
