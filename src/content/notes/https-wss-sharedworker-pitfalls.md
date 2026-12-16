---
title: "实时平台生产上线手册：Nginx 多路 WSS 网关、本地 GCJ-02 纠偏、SharedWorker 与 SSE 防崩"
summary: "沉淀硬件态势与大模型流式应用从 localhost 走向云端生产环境的四大实战模板：零常驻进程 HTTPS/WSS 反代、零配额 GPS 偏转函数、SharedWorker 调试三铁律及非标 SSE 流清洗器。"
date: "2026-08-20"
tags: ["Nginx", "WebSocket/WSS", "WebRTC", "GIS纠偏", "SSE流式接口"]
---

## 一、Nginx 纯静态托管 + 多路 WSS 升级反向代理模板

### 核心矛盾
浏览器调用麦克风进行 WebRTC 实时语音对讲时，强制要求页面运行在 **HTTPS** 安全上下文；而一旦页面升级为 HTTPS，浏览器的 Mixed Content 安全策略会直接阻断前端向外部硬件定位服务或音视频调度服务发起的所有明文 `ws://` 连接。

采用以下 **零常驻 Node 进程** 的 Nginx 网关配置，可一次性完成静态资源托管、SSL 证书终止与多路径 WebSocket 安全隧道转发：

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 443 ssl http2;
    server_name command.example.com;

    ssl_certificate     /etc/nginx/ssl/fullchain.pem;
    ssl_certificate_key /etc/nginx/ssl/privkey.pem;

    # 1. 纯静态托管前端构建产物（注意非模块化全局外部 SDK 需与 index.html 同级发布）
    root /var/www/platform/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    # 2. 硬件实时定位通道 (wss://域名/location-ws -> 后端定位服务)
    location /location-ws {
        proxy_pass http://127.0.0.1:16050/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }

    # 3. 集群音视频调度通道 (wss://域名/ws -> 后端调度服务)
    location /ws {
        proxy_pass http://127.0.0.1:13002/ws;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }
}
```

---

## 二、硬件原始 GPS (`WGS84`) 转国内地图 (`GCJ-02`) 零依赖算法

单兵终端、机器狗或无人机上报的原始经纬度均为 `WGS84` 坐标系，直接落图会产生 300~500 米偏移。前端落图前调用以下纯数学函数即可本地毫秒级纠偏，零第三方 API 配额消耗：

```javascript
export function wgs84ToGcj02(lng, lat) {
  const PI = Math.PI;
  const a = 6378245.0;
  const ee = 0.00669342162296594323;

  function transformLat(x, y) {
    let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
    ret += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0;
    ret += ((160.0 * Math.sin((y / 12.0) * PI) + 320 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0;
    return ret;
  }

  function transformLng(x, y) {
    let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
    ret += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0;
    ret += ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0;
    return ret;
  }

  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLng = transformLng(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((a * (1 - ee)) / (magic * sqrtMagic)) * PI);
  dLng = (dLng * 180.0) / ((a / sqrtMagic) * Math.cos(radLat) * PI);
  return { lng: lng + dLng, lat: lat + dLat };
}
```

---

## 三、`SharedWorker` 实时音视频 SDK 联调三铁律

1. **禁止双击 `file://` 打开页面**：浏览器安全策略在本地文件协议下直接禁用 `SharedWorker`，必须通过 HTTP/HTTPS 服务访问。
2. **普通 `F5` 刷新不会销毁旧 Worker 实例**：修改初始化参数或升级脚本后，只要仍有任一同源标签页存活，旧 `SharedWorker` 进程就会一直驻留内存。排障时务必打开 `chrome://inspect/#workers` 点击 **terminate** 并配合 `Ctrl + Shift + R` 硬刷新。
3. **后台异常需进独立控制台捕获**：`SharedWorker` 线程内的网络握手失败与语法异常不会输出到主页面 Console，需在 `chrome://inspect/#workers` 点击 **inspect** 打开专属调试面板排查。

---

## 四、政企大模型网关 SSE (`text/event-stream`) 防崩解析模板

针对私有化大模型网关常在 SSE 流中夹杂空行、`ping-pong` 文本保活帧导致标准 JSON 解析器中断的问题，中间代理层采用如下防崩读取模式：

```python
import json
import requests

def stream_clean_sse(url: str, token: str, payload: dict):
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "text/event-stream",
        "Connection": "keep-alive",
    }
    with requests.post(url, headers=headers, json=payload, stream=True, timeout=60) as resp:
        resp.raise_for_status()
        for raw_line in resp.iter_lines(decode_unicode=True):
            # 过滤空行与非标准 ping-pong 保活心跳帧
            if not raw_line or not raw_line.startswith("data:"):
                continue
            chunk = raw_line[len("data:"):].strip()
            if chunk == "[DONE]":
                break
            try:
                yield json.loads(chunk)
            except json.JSONDecodeError:
                continue
```
