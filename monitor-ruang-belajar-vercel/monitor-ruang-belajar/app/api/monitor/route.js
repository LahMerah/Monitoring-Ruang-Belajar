import { NextResponse } from 'next/server';
import {
  clampNumber,
  computeMetrics,
  readMonitorState,
  writeMonitorState,
} from '@/lib/store';

export const dynamic = 'force-dynamic';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store, max-age=0',
};

function buildPayload(state, storageMode) {
  const computed = computeMetrics(state);
  return {
    ok: true,
    storageMode,
    serverTime: new Date().toISOString(),
    sensor: {
      ...state.sensor,
      deviceOnline: computed.deviceOnline,
    },
    control: state.control,
    computed: {
      status: computed.status,
      isGelap: computed.isGelap,
      isPanas: computed.isPanas,
      ledPwm: computed.ledPwm,
      ledPercent: computed.ledPercent,
    },
  };
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  const { state, storageMode } = await readMonitorState();
  return NextResponse.json(buildPayload(state, storageMode), {
    status: 200,
    headers: CORS_HEADERS,
  });
}

export async function POST(request) {
  try {
    const body = await request.json();
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { ok: false, error: 'Payload harus berupa JSON object.' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const { state } = await readMonitorState();
    const nowIso = new Date().toISOString();

    const nextState = {
      sensor: { ...state.sensor },
      control: { ...state.control },
      updatedAt: nowIso,
    };

    // 1. Update data sensor (dikirim oleh ESP32-S3 atau tombol uji simulator)
    const hasSensorFields =
      body.lux !== undefined ||
      body.suhu !== undefined ||
      body.tekanan !== undefined ||
      body.sdOk !== undefined ||
      body.source === 'esp32';

    if (hasSensorFields) {
      if (body.lux !== undefined) {
        nextState.sensor.lux = Number(
          clampNumber(body.lux, 0, 65535, nextState.sensor.lux).toFixed(1)
        );
      }
      if (body.suhu !== undefined) {
        nextState.sensor.suhu = Number(
          clampNumber(body.suhu, -40, 125, nextState.sensor.suhu).toFixed(1)
        );
      }
      if (body.tekanan !== undefined) {
        nextState.sensor.tekanan = Number(
          clampNumber(body.tekanan, 300, 1200, nextState.sensor.tekanan).toFixed(1)
        );
      }
      if (body.sdOk !== undefined) {
        nextState.sensor.sdOk = Boolean(body.sdOk);
      }
      nextState.sensor.lastSeen = nowIso;
    }

    // 2. Update kontrol aktuator & threshold (dikirim oleh Dashboard)
    if (body.mode !== undefined) {
      const normalizedMode = String(body.mode).toUpperCase();
      if (normalizedMode === 'AUTO' || normalizedMode === 'MANUAL') {
        nextState.control.mode = normalizedMode;
      }
    }

    if (body.manualPwm !== undefined) {
      nextState.control.manualPwm = Math.round(
        clampNumber(body.manualPwm, 0, 255, nextState.control.manualPwm)
      );
    } else if (body.manualPercent !== undefined) {
      const pct = clampNumber(body.manualPercent, 0, 100, 0);
      nextState.control.manualPwm = Math.round((pct / 100) * 255);
    }

    if (body.luxThreshold !== undefined) {
      nextState.control.luxThreshold = Math.round(
        clampNumber(body.luxThreshold, 10, 1000, nextState.control.luxThreshold)
      );
    }

    if (body.suhuThreshold !== undefined) {
      nextState.control.suhuThreshold = Number(
        clampNumber(body.suhuThreshold, 15, 60, nextState.control.suhuThreshold).toFixed(1)
      );
    }

    const { state: savedState, storageMode } = await writeMonitorState(nextState);

    return NextResponse.json(buildPayload(savedState, storageMode), {
      status: 200,
      headers: CORS_HEADERS,
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Gagal membaca JSON request.',
        detail: error?.message || 'Unknown error',
      },
      { status: 400, headers: CORS_HEADERS }
    );
  }
}
