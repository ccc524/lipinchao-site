import React, { useState } from 'react';

type SourceKey = 'patrol' | 'cleaner' | 'drone' | 'cv';
type CvRuleKey = 'ppe' | 'leak' | 'chain' | 'plume';

interface SourceSpec {
  key: SourceKey;
  name: string;
  env: string;
  protocol: string;
  adapterName: string;
  rawNormal: string;
  rawFault: string;
  unifiedNormal: {
    deviceId: string;
    zone: string;
    taskState: string;
    keyMetric: string;
    alarmLevel: string;
  };
  unifiedFault: {
    deviceId: string;
    zone: string;
    taskState: string;
    keyMetric: string;
    alarmLevel: string;
    evidence: string;
  };
}

const SOURCES: Record<SourceKey, SourceSpec> = {
  patrol: {
    key: 'patrol',
    name: '防腐防爆巡检机器人',
    env: '危废暂存库 / 升压站 GIS 室 (≥IP66)',
    protocol: '厂商私有 TCP/JSON + HTTP 报表接口',
    adapterName: 'PatrolRobotAdapter (独立鉴权 + 升降杆/气体字段映射)',
    rawNormal: `{
  "dev_sn": "PT-02",
  "rod_h_mm": 2000,
  "h2s_ppm": 0.4,
  "voc_mg": 1.1,
  "bat_ah": 21.5,
  "job_code": 201
}`,
    rawFault: `{
  "dev_sn": "PT-02",
  "rod_h_mm": 2000,
  "h2s_ppm": 14.8,
  "voc_mg": 38.2,
  "err_flag": "GAS_OVER_LIMIT",
  "snap_uri": "/snap/gis_09.jpg"
}`,
    unifiedNormal: {
      deviceId: 'UNIFIED-PATROL-02',
      zone: '危废暂存库 B 区 04 点位',
      taskState: 'RUNNING (2h/次周期巡检中)',
      keyMetric: '升降杆 2.0m · H2S 0.4ppm · 电量 92%',
      alarmLevel: 'NORMAL (正常)',
    },
    unifiedFault: {
      deviceId: 'UNIFIED-PATROL-02',
      zone: '危废暂存库 B 区 04 点位',
      taskState: 'PAUSED_ON_ALARM (悬停复测)',
      keyMetric: 'H2S 14.8ppm (超阈值) · 双光谱截图已归档',
      alarmLevel: 'LEVEL_1 (一级气体预警)',
      evidence: '自动抓拍红外+可见光双图并锁定现场点位坐标，等待值班长复核联动排风。',
    },
  },
  cleaner: {
    key: 'cleaner',
    name: '工业洗地清扫机器人',
    env: '二期卸料平台作业区',
    protocol: '厂商云开放 Webhook + REST 排班 API',
    adapterName: 'CleaningRobotAdapter (清扫热力图 + 给排水基站状态归一化)',
    rawNormal: `{
  "robotId": "CLN-55A",
  "mode": "SCRUB_WASH",
  "cleanAreaM2": 1420,
  "cleanWaterPct": 68,
  "sewageFull": 0
}`,
    rawFault: `{
  "robotId": "CLN-55A",
  "mode": "DOCK_RETURNING",
  "cleanWaterPct": 6,
  "sewageFull": 1,
  "stationDrainStatus": "BLOCKED_WARN"
}`,
    unifiedNormal: {
      deviceId: 'UNIFIED-CLEAN-01',
      zone: '二期卸料平台北侧通道',
      taskState: 'RUNNING (定时洗地排班)',
      keyMetric: '本班已清扫 1,420㎡ · 清水箱 68%',
      alarmLevel: 'NORMAL (正常)',
    },
    unifiedFault: {
      deviceId: 'UNIFIED-CLEAN-01',
      zone: '自动补排水工作站 01',
      taskState: 'RETURNING_TO_DOCK (回桩中断)',
      keyMetric: '污水箱满 + 工作站排水缓慢告警',
      alarmLevel: 'LEVEL_3 (运维提示)',
      evidence: '已自动挂起下一班次排班并推送后勤工单检查地漏管路，防止溢水。',
    },
  },
  drone: {
    key: 'drone',
    name: '无人值守自动机场无人机',
    env: '全厂区屋顶 / 管廊高空巡检 (IP56)',
    protocol: '机场云 API + RTK 航迹流 + O4/4G 双链路图传',
    adapterName: 'DroneDockAdapter (航迹坐标投影 + 气象风速安全联锁)',
    rawNormal: `{
  "dock_id": "DOCK3-ROOF",
  "rtk_fixed": true,
  "wind_speed_mps": 6.2,
  "wp_progress": "16/24",
  "link_rssi_dbm": -74
}`,
    rawFault: `{
  "dock_id": "DOCK3-ROOF",
  "rtk_fixed": true,
  "wind_speed_mps": 12.6,
  "rain_sensor": "WET",
  "action": "AUTO_RTH_TRIGGERED"
}`,
    unifiedNormal: {
      deviceId: 'UNIFIED-UAV-01',
      zone: '厂区管廊 3 号高空航线',
      taskState: 'RUNNING (航点 16/24 · RTK 厘米级固定解)',
      keyMetric: '风速 6.2m/s · 4G/图传信号 -74dBm',
      alarmLevel: 'NORMAL (正常)',
    },
    unifiedFault: {
      deviceId: 'UNIFIED-UAV-01',
      zone: '楼顶起降坪 (非导磁塑钢围栏区)',
      taskState: 'AUTO_RETURN (抗风阈值保护返航)',
      keyMetric: '瞬时风速 12.6m/s (>12m/s 安全红线)',
      alarmLevel: 'LEVEL_2 (气象安全联锁)',
      evidence: '触发机场气象保护规则自动返航归舱，未完成航点已记入补飞队列。',
    },
  },
  cv: {
    key: 'cv',
    name: '厂区 NVR 工业视觉识别',
    env: '既有监控 RTSP / GB28181 视频流',
    protocol: '多帧 ROI 规则过滤推理服务 → HTTP 告警总线',
    adapterName: 'IndustrialCvGuard (连续帧防抖 + 截图留痕 + 人工复核闭环)',
    rawNormal: `{
  "cam_id": "NVR-CH12",
  "roi": "COFFERDAM_EAST",
  "active_models": ["ppe","leak","chain","plume"],
  "consecutive_hits": 0
}`,
    rawFault: `{
  "cam_id": "NVR-CH12",
  "task": "PLUME_COLOR_CLS",
  "pred_class": "ABNORMAL_YELLOW_GRAY",
  "consecutive_sec": 6.0,
  "evidence_img": "ev_20261012_ch12.jpg"
}`,
    unifiedNormal: {
      deviceId: 'UNIFIED-NVR-CH12',
      zone: '卸料区与烟囱监测机位组',
      taskState: 'MONITORING (7×24h 轮巡抽帧)',
      keyMetric: '4 类专项视觉在线 · 连续帧防误报已开启',
      alarmLevel: 'NORMAL (正常)',
    },
    unifiedFault: {
      deviceId: 'UNIFIED-NVR-CH12',
      zone: '二期排口监测机位 CH12',
      taskState: 'PENDING_REVIEW (待值班员人工复核)',
      keyMetric: '检出异常色烟羽 (连续 6 秒命中，已排除水蒸气白烟)',
      alarmLevel: 'LEVEL_2 (视觉告警待复核)',
      evidence: '遵循“可检出、可截图留痕、可人工复核闭环”验收口径，等待人工确认归档。',
    },
  },
};

const CV_RULES: Array<{ key: CvRuleKey; label: string; logic: string }> = [
  { key: 'ppe', label: '防护穿戴识别', logic: '安全帽/反光背心/防护服缺失且在作业电子围栏内停留 ≥3 秒触发抓拍。' },
  { key: 'leak', label: '倾倒与围堰泄漏', logic: '围堰 ROI 区域内液面纹理异常扩散，结合阴雨天反光负样本抑制误报。' },
  { key: 'chain', label: '防倾覆地链挂接', logic: '作业车辆停靠到位后检测地链/地锚挂接状态，未挂接联动现场声光提示。' },
  { key: 'plume', label: '异常烟羽颜色分类', logic: '区分正常水蒸气白烟与黑/灰/黄/紫异常烟羽，连续多帧确认后截图推流。' },
];

export default function MultiRobotAdapterDemo() {
  const [source, setSource] = useState<SourceKey>('patrol');
  const [faultInjected, setFaultInjected] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [cvRule, setCvRule] = useState<CvRuleKey>('plume');

  const spec = SOURCES[source];
  const unified = faultInjected ? spec.unifiedFault : spec.unifiedNormal;

  const selectSource = (next: SourceKey) => {
    setSource(next);
    setReviewed(false);
  };

  return (
    <section className="not-prose my-10 overflow-hidden rounded-xl border border-ink-700 bg-[#11151a] text-fg">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-700 bg-ink-950 px-4 py-2.5 text-xs">
        <span className="font-medium text-fg">异构多机器人 / 无人机 / 工业视觉 南向解耦架构沙盘</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setFaultInjected((v) => !v);
              setReviewed(false);
            }}
            className={`rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
              faultInjected
                ? 'border-ink-600 bg-ink-800 text-fg'
                : 'border-warn/60 bg-warn/15 text-warn hover:bg-warn/25'
            }`}
          >
            {faultInjected ? '恢复常态报文' : '注入现场异常事件'}
          </button>
        </div>
      </div>

      <div className="p-4">
        {/* 第一步：点击选择南向异构硬件/视觉源 */}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {(Object.keys(SOURCES) as SourceKey[]).map((k) => {
            const item = SOURCES[k];
            const active = k === source;
            return (
              <button
                key={k}
                type="button"
                onClick={() => selectSource(k)}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  active
                    ? 'border-accent/70 bg-ink-900'
                    : 'border-ink-800 bg-ink-950/60 hover:border-ink-600'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className={`font-semibold ${active ? 'text-accent' : 'text-fg'}`}>{item.name}</span>
                  {active && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}
                </div>
                <div className="mt-1 text-[11px] text-muted">{item.env}</div>
              </button>
            );
          })}
        </div>

        {/* 若切到工业视觉，可进一步点击查看 4 类收敛算法边界 */}
        {source === 'cv' && (
          <div className="mt-3 rounded-lg border border-ink-800 bg-ink-950/70 p-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-muted">四类工业安全 CV 专项：</span>
              {CV_RULES.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => setCvRule(r.key)}
                  className={`rounded px-2.5 py-1 text-[11px] ${
                    cvRule === r.key ? 'bg-accent/20 text-accent' : 'bg-ink-900 text-muted hover:text-fg'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-muted">
              判定与防误报策略：{CV_RULES.find((r) => r.key === cvRule)?.logic}
            </p>
          </div>
        )}

        {/* 第二步：南向原始私有报文 -> Adapter 协议归一化 -> 北向统一态势与人工复核闭环 */}
        <div className="mt-4 grid gap-4 lg:grid-cols-12">
          {/* 左：厂商异构原始负载 */}
          <div className="rounded-lg border border-ink-700 bg-ink-950/80 p-3.5 lg:col-span-5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-fg">1. 南向厂商私有报文</span>
              <span className="text-[11px] text-muted">{spec.protocol}</span>
            </div>
            <pre className="mt-2.5 overflow-x-auto rounded bg-[#0b0e12] p-3 font-mono text-[11px] leading-relaxed text-zinc-300">
              {faultInjected ? spec.rawFault : spec.rawNormal}
            </pre>
            <div className="mt-2.5 rounded border border-ink-800 bg-ink-900/70 px-3 py-2 text-[11px] text-muted">
              解耦层：<span className="font-mono text-accent">{spec.adapterName}</span>
            </div>
          </div>

          {/* 右：统一设备模型与北向告警闭环 */}
          <div className="flex flex-col justify-between rounded-lg border border-ink-700 bg-ink-950/80 p-3.5 lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-fg">2. 平台标准设备模型与统一任务状态机</span>
                <span className="text-[11px] text-muted">北向 SSO 大屏 / 报表中心零 if-else 耦合</span>
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded bg-ink-900 p-2.5">
                  <dt className="text-muted">统一设备标识</dt>
                  <dd className="mt-0.5 font-mono text-fg">{unified.deviceId}</dd>
                </div>
                <div className="rounded bg-ink-900 p-2.5">
                  <dt className="text-muted">厂区二维图层点位</dt>
                  <dd className="mt-0.5 text-fg">{unified.zone}</dd>
                </div>
                <div className="rounded bg-ink-900 p-2.5">
                  <dt className="text-muted">标准任务生命周期</dt>
                  <dd className="mt-0.5 font-mono text-accent">{unified.taskState}</dd>
                </div>
                <div className="rounded bg-ink-900 p-2.5">
                  <dt className="text-muted">分级告警状态</dt>
                  <dd className={`mt-0.5 font-mono font-semibold ${faultInjected ? 'text-warn' : 'text-accent'}`}>
                    {reviewed ? 'REVIEWED_CLOSED (已人工复核归档)' : unified.alarmLevel}
                  </dd>
                </div>
              </dl>

              <div className="mt-2.5 rounded bg-ink-900 p-2.5 text-xs">
                <span className="text-muted">归一化指标摘要：</span>
                <span className="text-fg">{unified.keyMetric}</span>
              </div>
            </div>

            {faultInjected && 'evidence' in unified && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded border border-warn/40 bg-warn/10 p-3 text-xs">
                <p className="flex-1 leading-relaxed text-zinc-200">{unified.evidence}</p>
                <button
                  type="button"
                  disabled={reviewed}
                  onClick={() => setReviewed(true)}
                  className={`shrink-0 rounded px-3 py-1.5 text-xs font-medium ${
                    reviewed
                      ? 'bg-accent/20 text-accent'
                      : 'bg-warn text-ink-950 hover:brightness-110'
                  }`}
                >
                  {reviewed ? '已完成人工复核留痕' : '值班员确认并生成整改单'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
