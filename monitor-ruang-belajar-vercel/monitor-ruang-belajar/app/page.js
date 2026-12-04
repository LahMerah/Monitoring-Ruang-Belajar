'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

const POLL_INTERVAL_MS = 2000;

const INITIAL_DATA = {
  ok: true,
  storageMode: 'loading',
  serverTime: null,
  sensor: {
    lux: 185.0,
    suhu: 28.5,
    tekanan: 1008.4,
    sdOk: true,
    deviceOnline: false,
    lastSeen: null,
  },
  control: {
    mode: 'AUTO',
    manualPwm: 180,
    luxThreshold: 100,
    suhuThreshold: 32.0,
  },
  computed: {
    status: 'AMAN',
    isGelap: false,
    isPanas: false,
    ledPwm: 0,
    ledPercent: 0,
  },
};

function computeLocal(sensor, control) {
  const isGelap = sensor.lux < control.luxThreshold;
  const isPanas = sensor.suhu > control.suhuThreshold;

  let status = 'AMAN';
  if (isGelap && isPanas) status = 'GELAP+PANAS!';
  else if (isGelap) status = 'GELAP!';
  else if (isPanas) status = 'PANAS!';

  let ledPwm = 0;
  if (control.mode === 'MANUAL') {
    ledPwm = Math.round(Math.min(255, Math.max(0, control.manualPwm)));
  } else if (isGelap && control.luxThreshold > 0) {
    const ratio = (control.luxThreshold - Math.max(0, sensor.lux)) / control.luxThreshold;
    ledPwm = Math.round(Math.min(255, Math.max(25, ratio * 255)));
  }

  return {
    status,
    isGelap,
    isPanas,
    ledPwm,
    ledPercent: Math.round((ledPwm / 255) * 100),
  };
}

export default function DashboardPage() {
  const [serverData, setServerData] = useState(INITIAL_DATA);
  const [formControl, setFormControl] = useState(INITIAL_DATA.control);
  const [dirtyControl, setDirtyControl] = useState(false);

  // Simulator tersembunyi secara default (bisa dibuka lewat tombol header)
  const [showSimulator, setShowSimulator] = useState(false);
  const [localSimActive, setLocalSimActive] = useState(false);
  const [simSensor, setSimSensor] = useState({
    lux: 75,
    suhu: 29.5,
    tekanan: 1008.2,
    sdOk: true,
  });

  const [saving, setSaving] = useState(false);
  const [pushingSim, setPushingSim] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [copied, setCopied] = useState(false);
  const [originUrl, setOriginUrl] = useState('https://domain-vercel-kamu.vercel.app');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOriginUrl(window.location.origin);
    }
  }, []);

  const fetchLatest = useCallback(async () => {
    try {
      const res = await fetch('/api/monitor', { cache: 'no-store' });
      if (!res.ok) return;
      const json = await res.json();
      setServerData(json);
      if (!dirtyControl) {
        setFormControl(json.control);
      }
    } catch (err) {
      console.error('Gagal polling /api/monitor:', err);
    }
  }, [dirtyControl]);

  useEffect(() => {
    fetchLatest();
    const timer = setInterval(fetchLatest, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [fetchLatest]);

  const activeSensor = localSimActive ? simSensor : serverData.sensor;
  const activeControl = dirtyControl ? formControl : serverData.control;

  const activeComputed = useMemo(() => {
    if (localSimActive || dirtyControl) {
      return computeLocal(activeSensor, activeControl);
    }
    return serverData.computed;
  }, [localSimActive, dirtyControl, activeSensor, activeControl, serverData.computed]);

  const updateControlField = (patch) => {
    setDirtyControl(true);
    setFormControl((prev) => ({ ...prev, ...patch }));
  };

  const handleSaveControl = async (overridePatch = null) => {
    const payload = {
      source: 'dashboard',
      ...(overridePatch ? { ...formControl, ...overridePatch } : formControl),
    };
    setSaving(true);
    setFeedback('');
    try {
      const res = await fetch('/api/monitor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setServerData(json);
        setFormControl(json.control);
        setDirtyControl(false);
        setFeedback('Pengaturan tersimpan ke server!');
        setTimeout(() => setFeedback(''), 2500);
      } else {
        setFeedback(json.error || 'Gagal menyimpan pengaturan.');
      }
    } catch {
      setFeedback('Koneksi ke API gagal.');
    } finally {
      setSaving(false);
    }
  };

  const handlePushSimToServer = async () => {
    setPushingSim(true);
    setFeedback('');
    try {
      const res = await fetch('/api/monitor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'esp32',
          lux: simSensor.lux,
          suhu: simSensor.suhu,
          tekanan: simSensor.tekanan,
          sdOk: simSensor.sdOk,
        }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setServerData(json);
        setLocalSimActive(false);
        setFeedback('Data dummy berhasil dikirim via POST /api/monitor!');
        setTimeout(() => setFeedback(''), 3000);
      }
    } catch {
      setFeedback('Gagal kirim data dummy ke API.');
    } finally {
      setPushingSim(false);
    }
  };

  const applyPreset = (lux, suhu) => {
    setLocalSimActive(true);
    setSimSensor((prev) => ({ ...prev, lux, suhu }));
  };

  const statusTone =
    activeComputed.status === 'AMAN'
      ? 'ok'
      : activeComputed.status === 'GELAP!'
      ? 'warn'
      : 'danger';

  const luxBarPercent = Math.min(
    100,
    Math.round((activeSensor.lux / Math.max(activeControl.luxThreshold * 2, 1)) * 100)
  );
  const suhuBarPercent = Math.min(100, Math.max(0, Math.round((activeSensor.suhu / 50) * 100)));

  const ledIntensity = activeComputed.ledPwm / 255;

  const sampleEspPost = JSON.stringify(
    {
      source: 'esp32',
      lux: 85.4,
      suhu: 30.2,
      tekanan: 1008.5,
      sdOk: true,
    },
    null,
    2
  );

  const handleCopySample = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(sampleEspPost);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const lastSeenText = serverData.sensor?.lastSeen
    ? new Date(serverData.sensor.lastSeen).toLocaleTimeString('id-ID')
    : 'Belum ada data ESP32';

  return (
    <main className="container">
      {/* HEADER */}
      <header className="header">
        <div className="brand">
          <h1>Monitor Ruang Belajar</h1>
          <p>Dashboard IoT Realtime • ESP32-S3 (BH1750, BMP280, MicroSD) &amp; LED 12V</p>
        </div>

        <div className="header-actions">
          {localSimActive ? (
            <span className="badge sim">
              <span className="dot" />
              SIMULASI LOKAL
            </span>
          ) : serverData.sensor?.deviceOnline ? (
            <span className="badge online">
              <span className="dot" />
              ESP32 ONLINE
            </span>
          ) : (
            <span className="badge offline">
              <span className="dot" />
              ESP32 OFFLINE
            </span>
          )}

          <span className="badge redis" title="Status penyimpanan state di Vercel">
            {serverData.storageMode === 'upstash-redis'
              ? 'Upstash Redis Aktif'
              : serverData.storageMode === 'loading'
              ? 'Menghubungkan...'
              : 'Memory Fallback'}
          </span>

          <button
            type="button"
            className={`btn ${showSimulator ? 'btn-active' : ''}`}
            onClick={() => setShowSimulator((v) => !v)}
          >
            {showSimulator ? 'Tutup Simulator' : 'Simulator'}
          </button>
        </div>
      </header>

      {/* PANEL SIMULATOR (TERSEMBUNYI SECARA DEFAULT) */}
      {showSimulator && (
        <section className="sim-panel">
          <div className="sim-header">
            <div>
              <h2>Mode Simulator ESP32-S3 (Untuk Testing &amp; Backup Demo)</h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Geser slider untuk preview lokal, atau klik &ldquo;Kirim ke API Server&rdquo; untuk
                mengetes jalur HTTP POST + Upstash Redis.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn ${localSimActive ? 'btn-active' : ''}`}
                onClick={() => setLocalSimActive((v) => !v)}
              >
                {localSimActive ? 'Preview Lokal: ON' : 'Preview Lokal: OFF'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={pushingSim}
                onClick={handlePushSimToServer}
              >
                {pushingSim ? 'Mengirim...' : 'Kirim ke API Server (POST)'}
              </button>
            </div>
          </div>

          <div className="sim-grid">
            <div>
              <div className="control-row">
                <label>Simulasi Lux (BH1750)</label>
                <strong>{simSensor.lux} lux</strong>
              </div>
              <input
                type="range"
                min="0"
                max="500"
                step="1"
                value={simSensor.lux}
                onChange={(e) => {
                  setLocalSimActive(true);
                  setSimSensor((p) => ({ ...p, lux: Number(e.target.value) }));
                }}
              />
            </div>

            <div>
              <div className="control-row">
                <label>Simulasi Suhu (BMP280)</label>
                <strong>{simSensor.suhu.toFixed(1)} °C</strong>
              </div>
              <input
                type="range"
                min="18"
                max="45"
                step="0.5"
                value={simSensor.suhu}
                onChange={(e) => {
                  setLocalSimActive(true);
                  setSimSensor((p) => ({ ...p, suhu: Number(e.target.value) }));
                }}
              />
            </div>

            <div>
              <div className="control-row">
                <label>Simulasi Tekanan</label>
                <strong>{simSensor.tekanan.toFixed(1)} hPa</strong>
              </div>
              <input
                type="range"
                min="960"
                max="1040"
                step="0.5"
                value={simSensor.tekanan}
                onChange={(e) => {
                  setLocalSimActive(true);
                  setSimSensor((p) => ({ ...p, tekanan: Number(e.target.value) }));
                }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setLocalSimActive(true);
                  setSimSensor((p) => ({ ...p, sdOk: !p.sdOk }));
                }}
              >
                MicroSD: {simSensor.sdOk ? 'OK (/monitor.csv)' : 'ERROR / DICABUT'}
              </button>
            </div>
          </div>

          <div className="sim-presets">
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Preset Cepat:
            </span>
            <button type="button" className="btn" onClick={() => applyPreset(220, 27.5)}>
              Ruangan Ideal
            </button>
            <button type="button" className="btn" onClick={() => applyPreset(45, 28.0)}>
              Gelap (&lt;100 lux)
            </button>
            <button type="button" className="btn" onClick={() => applyPreset(240, 35.0)}>
              Panas (&gt;32 °C)
            </button>
            <button type="button" className="btn" onClick={() => applyPreset(30, 36.5)}>
              Gelap + Panas
            </button>
          </div>
        </section>
      )}

      {/* KARTU TELEMETRI REALTIME */}
      <section className="sensor-grid">
        {/* BH1750 Lux */}
        <article className="card">
          <div className="card-label">
            <span>Intensitas Cahaya</span>
            <span className="chip">BH1750 • I2C</span>
          </div>
          <div className="metric-value">
            {Number(activeSensor.lux).toFixed(1)}
            <span className="metric-unit">lux</span>
          </div>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{
                width: `${luxBarPercent}%`,
                backgroundColor: activeComputed.isGelap
                  ? 'var(--status-warn)'
                  : 'var(--accent-primary)',
              }}
            />
          </div>
          <p className="metric-sub">
            Batas gelap: &lt; {activeControl.luxThreshold} lux •{' '}
            {activeComputed.isGelap ? 'Perlu tambahan cahaya' : 'Pencahayaan cukup'}
          </p>
        </article>

        {/* BMP280 Suhu */}
        <article className="card">
          <div className="card-label">
            <span>Suhu Ruangan</span>
            <span className="chip">BMP280 • SPI</span>
          </div>
          <div className="metric-value">
            {Number(activeSensor.suhu).toFixed(1)}
            <span className="metric-unit">°C</span>
          </div>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{
                width: `${suhuBarPercent}%`,
                backgroundColor: activeComputed.isPanas
                  ? 'var(--status-danger)'
                  : 'var(--status-ok)',
              }}
            />
          </div>
          <p className="metric-sub">
            Batas panas: &gt; {Number(activeControl.suhuThreshold).toFixed(1)} °C •{' '}
            {activeComputed.isPanas ? 'Ruangan terlalu panas' : 'Suhu nyaman'}
          </p>
        </article>

        {/* BMP280 Tekanan + MicroSD */}
        <article className="card">
          <div className="card-label">
            <span>Tekanan &amp; Log SD</span>
            <span className="chip">SPI Bus</span>
          </div>
          <div className="metric-value">
            {Number(activeSensor.tekanan).toFixed(1)}
            <span className="metric-unit">hPa</span>
          </div>
          <p className="metric-sub" style={{ marginTop: '14px' }}>
            MicroSD:{' '}
            <strong
              style={{
                color: activeSensor.sdOk ? 'var(--status-ok)' : 'var(--status-danger)',
              }}
            >
              {activeSensor.sdOk ? 'AKTIF (/monitor.csv)' : 'TERPUTUS / ERROR'}
            </strong>
          </p>
          <p className="metric-sub" style={{ marginTop: '4px', fontSize: '0.76rem' }}>
            Data terakhir: {lastSeenText}
          </p>
        </article>

        {/* Status Alarm */}
        <article className="card">
          <div className="card-label">
            <span>Status Ruangan</span>
            <span className="chip">LCD 16x2 Sync</span>
          </div>
          <div style={{ marginTop: '6px', marginBottom: '12px' }}>
            <span className={`status-box ${statusTone}`}>{activeComputed.status}</span>
          </div>
          <p className="metric-sub">
            {activeComputed.status === 'AMAN'
              ? 'Kondisi cahaya dan suhu ruangan ideal untuk belajar.'
              : activeComputed.status === 'GELAP!'
              ? 'Cahaya di bawah batas. Lampu LED 12V disarankan menyala.'
              : activeComputed.status === 'PANAS!'
              ? 'Suhu melewati ambang batas nyaman belajar.'
              : 'Ruangan gelap sekaligus panas! Cek pencahayaan dan ventilasi.'}
          </p>
        </article>
      </section>

      {/* BAGIAN KONTROL & VISUAL AKTUATOR LED */}
      <section className="main-grid">
        {/* Panel Kontrol */}
        <article className="card">
          <h2 className="section-title">Kontrol Lampu LED 12V &amp; Ambang Batas</h2>
          <p className="section-desc">
            Perintah disimpan di Upstash Redis dan dibaca ESP32 lewat HTTP GET /api/monitor.
          </p>

          <div className="segmented">
            <button
              type="button"
              className={`seg-btn ${activeControl.mode === 'AUTO' ? 'active' : ''}`}
              onClick={() => {
                updateControlField({ mode: 'AUTO' });
                handleSaveControl({ mode: 'AUTO' });
              }}
            >
              MODE AUTO (Ikut Sensor Lux)
            </button>
            <button
              type="button"
              className={`seg-btn ${activeControl.mode === 'MANUAL' ? 'active' : ''}`}
              onClick={() => {
                updateControlField({ mode: 'MANUAL' });
                handleSaveControl({ mode: 'MANUAL' });
              }}
            >
              MODE MANUAL (Atur PWM)
            </button>
          </div>

          <div className="control-group">
            <div className="control-row">
              <label>
                Kecerahan PWM Manual{' '}
                {activeControl.mode === 'AUTO' ? '(Nonaktif saat AUTO)' : ''}
              </label>
              <strong>
                {Math.round((activeControl.manualPwm / 255) * 100)}% (PWM{' '}
                {activeControl.manualPwm}/255)
              </strong>
            </div>
            <input
              type="range"
              min="0"
              max="255"
              step="1"
              disabled={activeControl.mode === 'AUTO'}
              value={activeControl.manualPwm}
              onChange={(e) => updateControlField({ manualPwm: Number(e.target.value) })}
            />
          </div>

          <div className="threshold-grid">
            <div className="input-box">
              <label htmlFor="luxThreshold">Threshold Gelap (lux)</label>
              <input
                id="luxThreshold"
                type="number"
                className="num-input"
                min="10"
                max="1000"
                value={activeControl.luxThreshold}
                onChange={(e) =>
                  updateControlField({ luxThreshold: Number(e.target.value) || 0 })
                }
              />
            </div>

            <div className="input-box">
              <label htmlFor="suhuThreshold">Threshold Panas (°C)</label>
              <input
                id="suhuThreshold"
                type="number"
                step="0.5"
                className="num-input"
                min="15"
                max="60"
                value={activeControl.suhuThreshold}
                onChange={(e) =>
                  updateControlField({ suhuThreshold: Number(e.target.value) || 0 })
                }
              />
            </div>
          </div>

          <div className="control-footer">
            <span className="save-msg">
              {feedback || (dirtyControl ? 'Ada perubahan belum disimpan.' : '')}
            </span>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={() => handleSaveControl()}
            >
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan ke Server'}
            </button>
          </div>
        </article>

        {/* Visual Aktuator LED */}
        <article className="card">
          <h2 className="section-title">Status Aktuator LED Strip 12V</h2>
          <p className="section-desc">
            Output PWM GPIO 25 → MOSFET IRF520 pada Node 2 (ESP32 DevKit V1).
          </p>

          <div className="led-stage">
            <div
              className="led-bulb"
              style={{
                backgroundColor:
                  activeComputed.ledPwm > 0
                    ? `rgba(250, 204, 21, ${0.18 + ledIntensity * 0.82})`
                    : 'var(--bg-card)',
                color: activeComputed.ledPwm > 130 ? '#1e293b' : 'var(--text-primary)',
                borderColor:
                  activeComputed.ledPwm > 0 ? 'var(--led-color)' : 'var(--border-strong)',
                boxShadow:
                  activeComputed.ledPwm > 0
                    ? `0 0 ${14 + ledIntensity * 42}px var(--led-glow)`
                    : 'none',
              }}
            >
              {activeComputed.ledPercent}%
            </div>
            <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              {activeComputed.ledPwm === 0
                ? 'Lampu MATI (Duty Cycle 0%)'
                : `Lampu MENYALA (${activeControl.mode})`}
            </div>
          </div>

          <div className="led-stats">
            <div className="mini-stat">
              <span>Mode Aktif</span>
              <strong>{activeControl.mode}</strong>
            </div>
            <div className="mini-stat">
              <span>Nilai PWM</span>
              <strong>{activeComputed.ledPwm} / 255</strong>
            </div>
            <div className="mini-stat">
              <span>Duty Cycle</span>
              <strong>{activeComputed.ledPercent}%</strong>
            </div>
          </div>
        </article>
      </section>

      {/* INSPEKTOR KONTRAK API UNTUK TEMAN ESP32 */}
      <details className="card api-card">
        <summary>
          <span>Kontrak API HTTP GET / POST (Panduan Integrasi ESP32-S3)</span>
          <span className="chip">{originUrl}/api/monitor</span>
        </summary>

        <div className="api-body">
          <div>
            <div className="code-head">
              <span>Contoh Body POST dari ESP32-S3 → /api/monitor</span>
              <button type="button" className="btn" onClick={handleCopySample}>
                {copied ? 'Tersalin!' : 'Copy JSON'}
              </button>
            </div>
            <pre className="code-block">{sampleEspPost}</pre>
          </div>

          <div>
            <div className="code-head">
              <span>Response Realtime GET /api/monitor</span>
              <span className="chip">Auto-poll 2 dtk</span>
            </div>
            <pre className="code-block">{JSON.stringify(serverData, null, 2)}</pre>
          </div>
        </div>
      </details>

      <p className="footer-note">
        Monitor Ruang Belajar • Teknik Elektro Unpad &apos;24 • Edit warna tema di{' '}
        <code>app/globals.css</code> pada blok <code>:root</code>.
      </p>
    </main>
  );
}
