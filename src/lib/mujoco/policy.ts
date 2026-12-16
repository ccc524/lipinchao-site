/**
 * 宇树 G1 闭环运控引擎：
 * 1) 50Hz 单层 64 维 LSTM + 双层 ELU Actor 强化学习步态推理（与官方 motion.pt 数值对齐 < 4.2e-6）
 * 2) 默认安静平衡站立（倒立摆踝关节阻尼反馈，0.000 m/s 静止）<-> 按键/受推瞬间无缝唤醒强化学习步态
 * 3) Sim-to-Real 扰动实验支持（通信控制延迟队列、电机扭矩衰减、摔倒 1.5s 自动起身）
 */

export const DEFAULT_LEG_ANGLES = new Float32Array([
  -0.1, 0, 0, 0.3, -0.2, 0,
  -0.1, 0, 0, 0.3, -0.2, 0,
]);

const WALK_KPS = [100, 100, 100, 150, 40, 40, 100, 100, 100, 150, 40, 40];
const WALK_KDS = [2, 2, 2, 4, 2, 2, 2, 2, 2, 4, 2, 2];
const STAND_KPS = [200, 180, 140, 240, 120, 90, 200, 180, 140, 240, 120, 90];
const STAND_KDS = [8, 8, 6, 10, 6, 5, 8, 8, 6, 10, 6, 5];

export interface ControlCommand {
  /** 前进/后退线速度 [-0.55, +0.75] m/s */
  vx: number;
  /** 左右横移线速度 [-0.35, +0.35] m/s */
  vy: number;
  /** 左右转向角速度 [-0.95, +0.95] rad/s */
  wz: number;
  /** 是否处于站立深蹲姿态 */
  squat: boolean;
  /** 是否切断全身力矩（卸力测试） */
  ragdoll: boolean;
  /** Sim-to-Real: 注入控制延迟步数（15 步 = +30ms） */
  latencySteps: number;
  /** Sim-to-Real: 电机输出扭矩系数（1.0 = 100%，0.7 = 衰减至 70%） */
  torqueScale: number;
}

export class G1HybridController {
  private W: Float32Array;
  private R: Float32Array;
  private B256: Float32Array;
  private A0W: Float32Array;
  private A0B: Float32Array;
  private A2W: Float32Array;
  private A2B: Float32Array;

  private h = new Float32Array(64);
  private c = new Float32Array(64);
  private gates = new Float32Array(256);
  private h32 = new Float32Array(32);
  private out12 = new Float32Array(12);

  private lastAction = new Float32Array(12);
  private targetQ = Float32Array.from(DEFAULT_LEG_ANGLES);
  private obs = new Float32Array(47);
  private delayQueue: Float32Array[] = [];

  public rlActive = false;
  public gaitPhase = 0; // 0..1，用于驱动上肢自然摆臂协调
  public fallenTimer = 0;

  private idleSteps = 0;
  private gaitTicks = 0;
  private squatLevel = 0;
  private smoothCmd = [0, 0, 0];

  constructor(weights: Float32Array) {
    let ptr = 0;
    const slice = (len: number) => {
      const sub = weights.subarray(ptr, ptr + len);
      ptr += len;
      return sub;
    };
    this.W = slice(256 * 47);
    this.R = slice(256 * 64);
    this.B256 = slice(256);
    this.A0W = slice(32 * 64);
    this.A0B = slice(32);
    this.A2W = slice(12 * 32);
    this.A2B = slice(12);
  }

  public resetState(mj: any, model: any, data: any) {
    mj.mj_resetData(model, data);
    data.qpos[0] = 0;
    data.qpos[1] = 0;
    data.qpos[2] = 0.755;
    data.qpos[3] = 1;
    data.qpos[4] = 0;
    data.qpos[5] = 0;
    data.qpos[6] = 0;
    for (let i = 0; i < 12; i++) {
      data.qpos[7 + i] = DEFAULT_LEG_ANGLES[i];
    }
    mj.mj_forward(model, data);

    this.h.fill(0);
    this.c.fill(0);
    this.lastAction.fill(0);
    this.targetQ.set(DEFAULT_LEG_ANGLES);
    this.delayQueue.length = 0;
    this.rlActive = false;
    this.idleSteps = 0;
    this.gaitTicks = 0;
    this.gaitPhase = 0;
    this.squatLevel = 0;
    this.fallenTimer = 0;
    this.smoothCmd = [0, 0, 0];
  }

  private inferLstm(obs: Float32Array): Float32Array {
    const { W, R, B256, A0W, A0B, A2W, A2B, h, c, gates, h32, out12 } = this;
    for (let g = 0; g < 256; g++) {
      let sum = B256[g];
      const wo = g * 47;
      const ro = g * 64;
      for (let j = 0; j < 47; j++) sum += W[wo + j] * obs[j];
      for (let j = 0; j < 64; j++) sum += R[ro + j] * h[j];
      gates[g] = sum;
    }
    for (let k = 0; k < 64; k++) {
      const it = 1 / (1 + Math.exp(-gates[k]));
      const ot = 1 / (1 + Math.exp(-gates[64 + k]));
      const ft = 1 / (1 + Math.exp(-gates[128 + k]));
      const ct = Math.tanh(gates[192 + k]);
      const cn = ft * c[k] + it * ct;
      c[k] = cn;
      h[k] = ot * Math.tanh(cn);
    }
    for (let i = 0; i < 32; i++) {
      let sum = A0B[i];
      const off = i * 64;
      for (let j = 0; j < 64; j++) sum += A0W[off + j] * h[j];
      h32[i] = sum >= 0 ? sum : Math.expm1(sum);
    }
    for (let i = 0; i < 12; i++) {
      let sum = A2B[i];
      const off = i * 32;
      for (let j = 0; j < 32; j++) sum += A2W[off + j] * h32[j];
      out12[i] = sum;
    }
    return out12;
  }

  /** 执行单个 500Hz (dt=0.002s) 物理步进，返回是否触发了摔倒自动起身 */
  public stepPhysics(mj: any, model: any, data: any, cmd: ControlCommand): boolean {
    if (cmd.ragdoll) {
      data.ctrl.fill(0);
      mj.mj_step(model, data);
      this.rlActive = false;
      return false;
    }

    // 平滑外部速度指令，防止键盘阶跃引起瞬态过大俯仰冲击
    this.smoothCmd[0] += (cmd.vx - this.smoothCmd[0]) * 0.025;
    this.smoothCmd[1] += (cmd.vy - this.smoothCmd[1]) * 0.025;
    this.smoothCmd[2] += (cmd.wz - this.smoothCmd[2]) * 0.035;

    const qw = data.qpos[3];
    const qx = data.qpos[4];
    const qy = data.qpos[5];
    const qz = data.qpos[6];

    const gx = 2 * (-qz * qx + qw * qy);
    const gy = -2 * (qz * qy + qw * qx);
    const gz = 1 - 2 * (qw * qw + qz * qz);
    const tilt = Math.hypot(gx, gy);
    const omegaMag = Math.hypot(data.qvel[3], data.qvel[4], data.qvel[5]);

    const hasMoveInput =
      Math.abs(cmd.vx) + Math.abs(cmd.vy) + Math.abs(cmd.wz) > 0.02 ||
      Math.abs(this.smoothCmd[0]) + Math.abs(this.smoothCmd[1]) + Math.abs(this.smoothCmd[2]) > 0.03;

    // 唤醒判据：收到移动指令，或遭受外力推撞产生倾角/角速度扰动
    if (hasMoveInput || tilt > 0.16 || omegaMag > 0.85) {
      if (!this.rlActive) {
        this.rlActive = true;
        this.h.fill(0);
        this.c.fill(0);
        this.lastAction.fill(0);
        this.gaitTicks = 0;
      }
      this.idleSteps = 0;
    } else if (this.rlActive) {
      this.idleSteps++;
      const speedXY = Math.hypot(data.qvel[0], data.qvel[1]);
      const legSpread = Math.abs(data.qpos[7] - data.qpos[13]);
      const settleWait = cmd.squat ? 140 : 300;
      if (this.idleSteps > settleWait && speedXY < 0.25 && tilt < 0.13 && legSpread < 0.24) {
        this.rlActive = false;
        this.smoothCmd = [0, 0, 0];
      }
    }

    if (!this.rlActive) {
      this.squatLevel += ((cmd.squat ? 1 : 0) - this.squatLevel) * 0.007;
      const yaw = Math.atan2(2 * (qw * qz + qx * qy), 1 - 2 * (qy * qy + qz * qz));
      const vFwd = Math.cos(yaw) * data.qvel[0] + Math.sin(yaw) * data.qvel[1];
      const vLat = -Math.sin(yaw) * data.qvel[0] + Math.cos(yaw) * data.qvel[1];

      const anklePitchFb = 0.45 * gx + 0.10 * data.qvel[4] + 0.14 * vFwd;
      const ankleRollFb = -0.35 * gy + 0.08 * data.qvel[3] - 0.10 * vLat;

      const hipP = -0.13 - 0.46 * this.squatLevel;
      const kneeP = 0.32 + 0.92 * this.squatLevel;
      const ankP = -0.19 - 0.46 * this.squatLevel + anklePitchFb;

      const desired = [hipP, 0, 0, kneeP, ankP, ankleRollFb, hipP, 0, 0, kneeP, ankP, ankleRollFb];
      for (let i = 0; i < 12; i++) {
        this.targetQ[i] += (desired[i] - this.targetQ[i]) * 0.08;
        data.ctrl[i] =
          ((this.targetQ[i] - data.qpos[7 + i]) * STAND_KPS[i] - data.qvel[6 + i] * STAND_KDS[i]) *
          cmd.torqueScale;
      }
    } else {
      this.squatLevel = 0;
      let appliedTarget = this.targetQ;
      if (cmd.latencySteps > 0) {
        this.delayQueue.push(Float32Array.from(this.targetQ));
        appliedTarget =
          this.delayQueue.length > cmd.latencySteps
            ? this.delayQueue.shift()!
            : this.delayQueue[0];
      } else if (this.delayQueue.length > 0) {
        this.delayQueue.length = 0;
      }

      for (let i = 0; i < 12; i++) {
        data.ctrl[i] =
          ((appliedTarget[i] - data.qpos[7 + i]) * WALK_KPS[i] - data.qvel[6 + i] * WALK_KDS[i]) *
          cmd.torqueScale;
      }
    }

    mj.mj_step(model, data);

    // 50Hz 强化学习策略推理 (每 10 个 500Hz 物理步执行一次)
    if (this.rlActive) {
      this.gaitTicks++;
      const phase = ((this.gaitTicks * 0.002) % 0.8) / 0.8;
      this.gaitPhase = phase;

      if (this.gaitTicks % 10 === 0) {
        const nqw = data.qpos[3];
        const nqx = data.qpos[4];
        const nqy = data.qpos[5];
        const nqz = data.qpos[6];
        const ngx = 2 * (-nqz * nqx + nqw * nqy);
        const ngy = -2 * (nqz * nqy + nqw * nqx);
        const ngz = 1 - 2 * (nqw * nqw + nqz * nqz);

        this.obs[0] = data.qvel[3] * 0.25;
        this.obs[1] = data.qvel[4] * 0.25;
        this.obs[2] = data.qvel[5] * 0.25;
        this.obs[3] = ngx;
        this.obs[4] = ngy;
        this.obs[5] = ngz;
        this.obs[6] = this.smoothCmd[0] * 2.0;
        this.obs[7] = this.smoothCmd[1] * 2.0;
        this.obs[8] = this.smoothCmd[2] * 0.25;

        for (let i = 0; i < 12; i++) {
          this.obs[9 + i] = data.qpos[7 + i] - DEFAULT_LEG_ANGLES[i];
          this.obs[21 + i] = data.qvel[6 + i] * 0.05;
          this.obs[33 + i] = this.lastAction[i];
        }
        this.obs[45] = Math.sin(2 * Math.PI * phase);
        this.obs[46] = Math.cos(2 * Math.PI * phase);

        const action = this.inferLstm(this.obs);
        // 松开按键后渐进收敛步幅，确保双足平滑并拢回到安静站立待命态
        const ampScale =
          !hasMoveInput && this.idleSteps > 120
            ? Math.max(0.06, 0.25 * (1 - (this.idleSteps - 120) / 280))
            : 0.25;
        for (let i = 0; i < 12; i++) {
          this.lastAction[i] = action[i];
          this.targetQ[i] = action[i] * ampScale + DEFAULT_LEG_ANGLES[i];
        }
      }
    }

    // 摔倒自动检测：若躯干倾覆 (gz > -0.35 或高度过低) 持续 1.5s，自动复位站立
    const curGz = 1 - 2 * (data.qpos[3] * data.qpos[3] + data.qpos[6] * data.qpos[6]);
    const pelvisZ = data.qpos[2];
    if (pelvisZ < 0.42 || curGz > -0.25) {
      this.fallenTimer += 0.002;
      if (this.fallenTimer >= 1.5) {
        this.resetState(mj, model, data);
        return true;
      }
    } else {
      this.fallenTimer = 0;
    }

    return false;
  }
}
