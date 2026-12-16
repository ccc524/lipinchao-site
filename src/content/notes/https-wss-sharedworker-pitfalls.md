---
title: "WebRTC 实时平台上线避坑：HTTPS 混合内容、Nginx 多路 WSS 与 SharedWorker 调试"
summary: "复盘实时音视频与硬件态势平台从本地联调走向云服务器生产部署时，如何用零常驻进程的 Nginx 网关打通 HTTPS 麦克风权限与多路 WebSocket 硬件流。"
date: "2026-08-20"
tags: ["Nginx", "WebSocket/WSS", "WebRTC", "SharedWorker"]
---

## 一、为什么本地能跑，上云就断？

在本地 `http://localhost` 开发时，浏览器对 `getUserMedia`（麦克风对讲）和明文 `ws://` 连接网开一面。但一旦部署到公网 IP 或域名：

1. **非 HTTPS 页面直接禁用麦克风**：浏览器拒绝在非安全上下文启用 WebRTC 音频采集。
2. **升到 HTTPS 后明文 `ws://` 全部被拦**：浏览器 Mixed Content 安全策略禁止在 `https://` 页面内发起未加密的 `ws://` 连接，而底层硬件定位服务或第三方调度服务往往只暴露了普通 TCP/WS 端口。

## 二、Nginx SSL 终止 + 多路径 WSS 升级反向代理

最稳健的解法不是去改造每一个底层硬件服务端，而是在前端静态服务器同一域名下，用 **Nginx 统一终止 SSL 并按路径转发 WebSocket Upgrade 请求**：

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 443 ssl http2;
    server_name your-command-domain.example.com;

    ssl_certificate     /etc/nginx/ssl/fullchain.pem;
    ssl_certificate_key /etc/nginx/ssl/privkey.pem;

    # 1. 纯静态托管构建产物（零 Node 常驻进程）
    root /var/www/platform/dist;
    index index.html;

    # 2. 终端实时定位通道 WSS -> 后端 WS
    location /location-ws {
        proxy_pass http://127.0.0.1:16050/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_read_timeout 3600s;
    }

    # 3. 音视频调度通道 WSS -> 后端 WS
    location /dispatch-ws {
        proxy_pass http://127.0.0.1:13002/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_read_timeout 3600s;
    }
}
```

前端只需根据 `window.location.protocol === 'https:' ? 'wss://' : 'ws://'` 同源拼接路径，即可彻底规避跨域与混合内容拦截。

## 三、`SharedWorker` 联调的三条铁律

如果集成了基于 `SharedWorker` 的多标签页实时通信 SDK，务必注意：
- **禁止使用 `file://` 直接双击打开 HTML**：`SharedWorker` 必须在 HTTP/HTTPS 同源服务下运行。
- **普通刷新杀不死旧 Worker**：修改 Worker 脚本参数后，普通 `F5` 只要还有同源页面存活，旧实例就不会销毁。排查时请打开 `chrome://inspect/#workers` 手动点击 **terminate** 并配合 `Ctrl + Shift + R` 强刷。
- **控制台报错看不见**：`SharedWorker` 内部的异常不会打印在主页面 DevTools Console 里，必须在 `chrome://inspect/#workers` 中点击对应 Worker 的 **inspect** 打开独立调试面板才能看到真实堆栈与网络握手帧。
