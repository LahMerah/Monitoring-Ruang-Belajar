import { Redis } from '@upstash/redis';

const STATE_KEY = 'monitor:ruang_belajar:state';
const DEVICE_OFFLINE_TIMEOUT_MS = 15000; // 15 detik tanpa kiriman ESP32 = OFFLINE

const DEFAULT_STATE = {
  sensor: {
    lux: 185.0,
    suhu: 28.5,
    tekanan: 1008.4,
    sdOk: true,
    lastSeen: null,
  },
  control: {
    mode: 'AUTO', // 'AUTO' | 'MANUAL'
    manualPwm: 180, // 0 - 255
    luxThreshold: 100, // lux
    suhuThreshold: 32.0, // Celsius
  },
  updatedAt: null,
};

function getRedisClient() {
  const url =
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.KV_REST_API_URL ||
    '';
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    '';

  if (!url || !token) {
    return null;
  }

  if (!globalThis.__upstashRedisClient) {
    globalThis.__upstashRedisClient = new Redis({ url, token });
  }
  return globalThis.__upstashRedisClient;
}

function getMemoryState() {
  if (!globalThis.__monitorFallbackState) {
    globalThis.__monitorFallbackState = structuredClone(DEFAULT_STATE);
  }
  return globalThis.__monitorFallbackState;
}

export function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function computeMetrics(state) {
  const lux = Number(state.sensor?.lux ?? 0);
  const suhu = Number(state.sensor?.suhu ?? 0);
  const luxThreshold = Number(state.control?.luxThreshold ?? 100);
  const suhuThreshold = Number(state.control?.suhuThreshold ?? 32.0);
  const mode = state.control?.mode === 'MANUAL' ? 'MANUAL' : 'AUTO';
  const manualPwm = clampNumber(state.control?.manualPwm, 0, 255, 0);

  const isGelap = lux < luxThreshold;
  const isPanas = suhu > suhuThreshold;

  let status = 'AMAN';
  if (isGelap && isPanas) {
    status = 'GELAP+PANAS!';
  } else if (isGelap) {
    status = 'GELAP!';
  } else if (isPanas) {
    status = 'PANAS!';
  }

  let ledPwm = 0;
  if (mode === 'MANUAL') {
    ledPwm = Math.round(manualPwm);
  } else {
    // Mode AUTO: makin gelap di bawah threshold, LED 12V makin terang proporsional
    if (isGelap && luxThreshold > 0) {
      const ratio = (luxThreshold - Math.max(0, lux)) / luxThreshold;
      ledPwm = Math.round(clampNumber(ratio * 255, 25, 255, 0));
    } else {
      ledPwm = 0;
    }
  }

  const ledPercent = Math.round((ledPwm / 255) * 100);

  const lastSeenMs = state.sensor?.lastSeen
    ? Date.parse(state.sensor.lastSeen)
    : NaN;
  const deviceOnline =
    Number.isFinite(lastSeenMs) &&
    Date.now() - lastSeenMs <= DEVICE_OFFLINE_TIMEOUT_MS;

  return {
    status,
    isGelap,
    isPanas,
    ledPwm,
    ledPercent,
    deviceOnline,
  };
}

export async function readMonitorState() {
  const redis = getRedisClient();

  if (redis) {
    try {
      const stored = await redis.get(STATE_KEY);
      if (stored && typeof stored === 'object') {
        const merged = {
          sensor: { ...DEFAULT_STATE.sensor, ...(stored.sensor || {}) },
          control: { ...DEFAULT_STATE.control, ...(stored.control || {}) },
          updatedAt: stored.updatedAt || null,
        };
        return { state: merged, storageMode: 'upstash-redis' };
      }
      return { state: structuredClone(DEFAULT_STATE), storageMode: 'upstash-redis' };
    } catch (error) {
      console.error('[Redis Read Error] Fallback ke memory:', error);
    }
  }

  return {
    state: structuredClone(getMemoryState()),
    storageMode: 'memory-fallback',
  };
}

export async function writeMonitorState(nextState) {
  const redis = getRedisClient();
  globalThis.__monitorFallbackState = structuredClone(nextState);

  if (redis) {
    try {
      await redis.set(STATE_KEY, nextState);
      return { state: nextState, storageMode: 'upstash-redis' };
    } catch (error) {
      console.error('[Redis Write Error] Fallback ke memory:', error);
    }
  }

  return { state: nextState, storageMode: 'memory-fallback' };
}
