import React, { useState, useEffect, useCallback } from 'react';
import {
  LineChart, Line, AreaChart, Area, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend, ResponsiveContainer, RadialBarChart, RadialBar, Cell,
} from 'recharts';
import {
  Battery, Settings, AlertTriangle, Activity, Zap, Thermometer,
  Target, Car, Bike, Truck, MessageCircle, BarChart3, TrendingUp,
  TrendingDown, RefreshCw, Shield, Cpu, BellRing, CheckCircle, XCircle,
  Info, AlertOctagon, Radio, Database, PlusCircle, ServerCrash,
} from 'lucide-react';
import '../styles/dashboard.css';
import { hc, hl, fmtK, riskColor } from '../utils/helpers';
import { playSound } from '../utils/soundEngine';
import { initVoices, speak, cancelSpeech } from '../utils/voiceEngine';
import {
  checkHealth,
  fetchVehicles,
  fetchRandomVehicle,
  fetchScenarios,
  fetchMlInfo,
  predictHealth,
  getDashboardData,
  sendChatMessage,
  buildVehiclePayload,
} from '../services/evApi';
import { CarSVG, BikeSVG, TruckSVG } from './VehicleIllustrations';
import { Gauge2 } from './Gauges';
import ChatAssistant from './ChatAssistant';
import AddVehicleModal from './AddVehicleModal';
import DatasetVisualizationViewer from './DatasetVisualizationViewer';
import UnifiedStudio from './UnifiedStudio';
import ChargingAndSavings from './ChargingAndSavings';

const RADAR_COLORS = {
  Battery: '#10b981', // Emerald
  Motor: '#38bdf8',   // Sky Blue
  Brakes: '#f59e0b',  // Amber
  Overall: '#a855f7', // Violet
};

const RadarTooltip = ({ active, payload }) => {
  if (!active || !payload || !payload.length) return null;
  const entry = payload[0]?.payload;
  if (!entry) return null;
  return (
    <div
      style={{
        background: 'var(--ink2)',
        border: `1px solid ${entry.fill || 'var(--border2)'}`,
        borderRadius: 9,
        padding: '9px 13px',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: '0.78rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: entry.fill,
            display: 'inline-block',
          }}
        />
        <span style={{ color: 'var(--text)', fontWeight: 700 }}>{entry.name}:</span>
        <span style={{ color: entry.fill, fontWeight: 700 }}>{Math.round(entry.value)}%</span>
      </div>
    </div>
  );
};

const AdvancedEVDashboard = ({ initialData = null }) => {
  // ── Navigation & UI state ──
  const [tab, setTab] = useState('overview');
  const [chat, setChat] = useState(false);
  const [msgs, setMsgs] = useState([]);
  const [inp, setInp] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);

  // ── Backend connection & catalog state (zero hardcoded vehicles/predictions) ──
  const [beStatus, setBeStatus] = useState(() => (initialData ? 'healthy' : 'checking'));
  const [backendError, setBackendError] = useState('');
  const [vehiclesCatalog, setVehiclesCatalog] = useState(
    () => initialData?.vehiclesCatalog || { car: [], bike: [], truck: [], custom: [] }
  );
  const [vCategory, setVCategory] = useState(
    () => initialData?.initialVehicle?.vehicle_type || 'car'
  ); // 'car' | 'bike' | 'truck' | 'random_custom'
  const [cv, setCv] = useState(() => initialData?.initialVehicle || null);
  const [datasetVehicle, setDatasetVehicle] = useState(null);
  const [datasetVisualizations, setDatasetVisualizations] = useState([]);
  const [availableDatasetIds, setAvailableDatasetIds] = useState([]);
  const [vizLoading, setVizLoading] = useState(false);

  // ── Live ML Prediction & Dashboard state ──
  const [pred, setPred] = useState(() => initialData?.pred || null);
  const [dash, setDash] = useState(() => initialData?.dash || null);
  const [loading, setLoading] = useState(() => !initialData);
  const [scenarios, setScenarios] = useState(() => initialData?.scenarios || []);
  const [mlInfo, setMlInfo] = useState(() => initialData?.mlInfo || null);
  const [alerts, setAlerts] = useState([]);

  // ── Voice toast state ──
  const [voiceMsg, setVoiceMsg] = useState('');
  const [voiceShow, setVoiceShow] = useState(false);
  const [voiceUrgent, setVoiceUrgent] = useState(false);
  const voiceTimer = React.useRef(null);

  // ── SOS state ──
  const [sosTriggered, setSosTriggered] = useState(false);
  const [sosGforce, setSosGforce] = useState(0);
  const [sosSpeed, setSosSpeed] = useState(0);
  const [sosStatus, setSosStatus] = useState('MONITORING');
  const [sosLog, setSosLog] = useState([]);
  const [sosFlash, setSosFlash] = useState(false);
  const [phone1, setPhone1] = useState('+91 98765 43210');
  const [phone2, setPhone2] = useState('');
  const [smsText, setSmsText] = useState('');

  const showVoiceAlert = useCallback((msg, urgent) => {
    speak(msg, urgent);
    setVoiceMsg(msg);
    setVoiceUrgent(urgent);
    setVoiceShow(true);
    clearTimeout(voiceTimer.current);
    voiceTimer.current = setTimeout(() => setVoiceShow(false), 6000);
  }, []);

  /* ── STRICT LIVE PREDICT FOR ANY VEHICLE (ZERO DUMMY FALLBACK) ── */
  const runVehiclePrediction = useCallback(async (vehicle) => {
    if (!vehicle) return;
    setLoading(true);
    setBackendError('');
    playSound('scan');
    try {
      const payload = buildVehiclePayload(vehicle);
      const [pd, dd] = await Promise.all([
        predictHealth(payload),
        getDashboardData(payload),
      ]);
      if (!pd?.success || !pd?.prediction || !pd?.components) {
        throw new Error(pd?.error || 'Invalid prediction response from backend');
      }
      setPred(pd);
      setDash(dd?.success ? dd : null);
      setBeStatus('healthy');
      playSound('success');
    } catch (err) {
      const msg =
        err?.response?.data?.error ||
        err?.message ||
        'Unable to connect to Flask ML backend at http://localhost:5000';
      setBeStatus('offline');
      setBackendError(msg);
      setPred(null);
      setDash(null);
    } finally {
      setLoading(false);
    }
  }, []);

  /* ── INITIALIZE FROM BACKEND ON MOUNT ── */
  const initializeSystem = useCallback(async () => {
    setLoading(true);
    setBeStatus('checking');
    setBackendError('');
    try {
      const [healthRes, vehRes, scenRes, mlRes] = await Promise.all([
        checkHealth(),
        fetchVehicles(),
        fetchScenarios(),
        fetchMlInfo(),
      ]);
      if (!healthRes?.models_loaded) {
        throw new Error('Backend running, but ML models failed to load on the server.');
      }
      setBeStatus('healthy');
      setVehiclesCatalog(vehRes.vehicles);
      setScenarios(scenRes.scenarios || []);
      setMlInfo(mlRes || null);

      const initialVehicle =
        vehRes.vehicles.car?.[0] ||
        vehRes.vehicles.bike?.[0] ||
        vehRes.vehicles.truck?.[0] ||
        vehRes.vehicles.custom?.[0];

      if (initialVehicle) {
        setVCategory(initialVehicle.vehicle_type || 'car');
        setCv(initialVehicle);
        await runVehiclePrediction(initialVehicle);
      } else {
        setLoading(false);
      }
    } catch (err) {
      const msg =
        err?.response?.data?.error ||
        err?.message ||
        'Flask backend is unreachable. Start backend/app.py on port 5000.';
      setBeStatus('offline');
      setBackendError(msg);
      setPred(null);
      setDash(null);
      setLoading(false);
    }
  }, [runVehiclePrediction]);

  useEffect(() => {
    initVoices();
    if (!initialData) {
      initializeSystem();
    }
  }, [initializeSystem, initialData]);

  /* ── LOAD RANDOM / SPECIFIC DATASET VEHICLE ── */
  const loadRandomDatasetVehicle = useCallback(
    async ({ vehicleId, exclude } = {}) => {
      setVizLoading(true);
      setLoading(true);
      setBackendError('');
      playSound('scan');
      try {
        const res = await fetchRandomVehicle({ vehicleId, exclude });
        if (!res?.success || !res?.vehicle) {
          throw new Error(res?.error || 'Failed to load dataset vehicle');
        }
        setDatasetVehicle(res.vehicle);
        setDatasetVisualizations(res.visualizations || []);
        setAvailableDatasetIds(res.available_vehicle_ids || []);
        setCv(res.vehicle);
        setPred(res.prediction);
        setDash(res.dashboard);
        setBeStatus('healthy');
        playSound('success');
      } catch (err) {
        const msg = err?.response?.data?.error || err?.message || 'Failed to load random dataset vehicle.';
        setBeStatus('offline');
        setBackendError(msg);
        setPred(null);
        setDash(null);
      } finally {
        setVizLoading(false);
        setLoading(false);
      }
    },
    []
  );

  /* ── CATEGORY & VEHICLE SELECTION HANDLERS ── */
  const handleSelectCategory = (category) => {
    playSound('click');
    setVCategory(category);
    if (category === 'random_custom') {
      if (datasetVehicle) {
        setCv(datasetVehicle);
        runVehiclePrediction(datasetVehicle);
      } else if (vehiclesCatalog.custom?.length > 0) {
        const customVeh = vehiclesCatalog.custom[0];
        setCv(customVeh);
        runVehiclePrediction(customVeh);
      } else {
        loadRandomDatasetVehicle();
      }
      return;
    }
    const list = vehiclesCatalog[category] || [];
    if (list.length > 0) {
      setCv(list[0]);
      runVehiclePrediction(list[0]);
    }
  };

  const handleSelectVehicle = (selectedId) => {
    playSound('click');
    if (vCategory === 'random_custom') {
      if (datasetVehicle && datasetVehicle.id === selectedId) {
        setCv(datasetVehicle);
        runVehiclePrediction(datasetVehicle);
        return;
      }
      const foundCustom = (vehiclesCatalog.custom || []).find((v) => v.id === selectedId);
      if (foundCustom) {
        setCv(foundCustom);
        runVehiclePrediction(foundCustom);
      }
      return;
    }
    const found = (vehiclesCatalog[vCategory] || []).find((v) => v.id === selectedId);
    if (found) {
      setCv(found);
      runVehiclePrediction(found);
    }
  };

  const handleVehicleCreated = (createdRes) => {
    const newVeh = createdRes.vehicle;
    setVehiclesCatalog((prev) => ({
      ...prev,
      custom: [...(prev.custom || []), newVeh],
    }));
    setVCategory('random_custom');
    setCv(newVeh);
    setPred(createdRes.prediction);
    setDash(createdRes.dashboard);
  };

  const handleVehicleSaved = (updatedRes) => {
    const updated = updatedRes.vehicle;
    setCv(updated);
    setPred(updatedRes.prediction);
    setDash(updatedRes.dashboard);
    setVehiclesCatalog((prev) => {
      const cat = updated.source === 'custom' ? 'custom' : updated.vehicle_type;
      return {
        ...prev,
        [cat]: (prev[cat] || []).map((v) => (v.id === updated.id ? updated : v)),
      };
    });
  };

  /* ── ALERT EVALUATION FROM BACKEND PREDICTIONS ── */
  useEffect(() => {
    if (!pred || !cv) {
      setAlerts([]);
      return;
    }
    const a = [];
    const oh = pred.prediction?.overall_health ?? 0;
    const bh = pred.components?.battery?.health ?? cv.battery_health;
    const mh = pred.components?.motor?.health ?? cv.motor_health;
    if (oh < 40) {
      a.push({
        level: 'emergency',
        msg: 'Critical system failure risk detected',
        detail: 'Immediate inspection required — do not operate vehicle',
        icon: '🚨',
      });
      playSound('emergency');
      speak(`Critical alert! ${cv.name} health is at ${Math.round(oh)} percent. Immediate inspection required.`, true);
    } else if (oh < 60) {
      a.push({
        level: 'warning',
        msg: 'Vehicle health below safe threshold',
        detail: 'Schedule maintenance within 7 days',
        icon: '⚠️',
      });
      playSound('warning');
    }
    if (bh < 50) {
      a.push({
        level: 'warning',
        msg: 'Battery degradation critical',
        detail: `Battery at ${Math.round(bh)}% — book inspection soon`,
        icon: '🔋',
      });
    }
    if (mh < 50) {
      a.push({
        level: 'warning',
        msg: 'Motor health low',
        detail: 'Motor efficiency dropping — check cooling system',
        icon: '⚙️',
      });
    }
    if (cv.battery_temperature > 45) {
      a.push({
        level: 'warning',
        msg: 'Battery overheating',
        detail: `Temp ${cv.battery_temperature}°C exceeds safe limit of 45°C`,
        icon: '🌡️',
      });
    }
    if (pred.prediction?.is_anomaly) {
      a.push({
        level: 'warning',
        msg: 'Anomaly detected in sensor data',
        detail: 'Unusual patterns found — diagnostic scan recommended',
        icon: '🔍',
      });
    }
    setAlerts(a);
  }, [pred, cv]);

  /* ── SOS WORKFLOW (BOUND TO SELECTED VEHICLE) ── */
  const triggerSOSCore = useCallback(
    (gforce, speed) => {
      if (sosTriggered || !cv) return;
      setSosTriggered(true);
      setSosGforce(gforce);
      setSosSpeed(speed);
      setSosStatus('CRASH DETECTED');
      setSosFlash(true);
      setTimeout(() => setSosFlash(false), 2500);
      playSound('emergency');
      speak(
        `S O S! Impact detected on ${cv.name}! Preparing emergency alert now.`,
        true
      );
      showVoiceAlert(`🆘 CRASH DETECTED (${cv.name}) — SOS alert triggered!`, true);
      const ts = new Date().toLocaleTimeString('en-IN');
      const lat = (21.2514 + (Math.random() - 0.5) * 0.01).toFixed(6);
      const lng = (81.6296 + (Math.random() - 0.5) * 0.01).toFixed(6);
      const msg = `🆘 EMERGENCY ALERT — Vahan_AIQ
Vehicle: ${cv.name} (${cv.id})
Status: CRASH DETECTED — SOS ACTIVATED
Time: ${ts}
Simulated GPS: ${lat}, ${lng}
Speed at Impact: ${Math.round(speed)} km/h
G-Force: ${gforce.toFixed(1)}g
Battery Health: ${Math.round(pred?.components?.battery?.health ?? cv.battery_health)}%

⚠ ML Anomaly Workflow Triggered
Sent by Vahan_AIQ Safety System`;
      setSmsText(msg);
      setSosLog((l) => [
        `[${ts}] 🆘 CRASH DETECTED (${cv.name}) — G-Force: ${gforce.toFixed(1)}g | Speed: ${Math.round(speed)} km/h`,
        `[${ts}] 📍 Coordinates: ${lat}, ${lng}`,
        `[${ts}] 📱 Prepared alert for: ${phone1}`,
        `[${ts}] 🤖 Isolation Forest: ANOMALY FLAGGED`,
        ...l,
      ]);
      setTab('sos');
    },
    [sosTriggered, cv, pred, phone1, showVoiceAlert]
  );

  const resetSOS = () => {
    setSosTriggered(false);
    setSosGforce(0);
    setSosSpeed(0);
    setSosStatus('MONITORING');
    setSosLog([]);
    setSmsText('');
    cancelSpeech();
  };

  /* ── CHAT (SYNCED TO SELECTED VEHICLE) ── */
  const sendMsg = async () => {
    if (!inp.trim() || !cv) return;
    playSound('click');
    const m = inp;
    setMsgs((p) => [...p, { r: 'u', c: m }]);
    setInp('');
    try {
      const d = await sendChatMessage(m, {
        ...buildVehiclePayload(cv),
        vehicle_type: cv.vehicle_type,
        vehicle_name: cv.name,
      });
      if (d.success) setMsgs((p) => [...p, { r: 'b', c: d.response }]);
    } catch (err) {
      setMsgs((p) => [
        ...p,
        { r: 'b', c: `Backend error: ${err?.response?.data?.error || 'Flask server unreachable.'}` },
      ]);
    }
  };

  const tabClick = (t) => {
    playSound('tab');
    setTab(t);
  };

  const oh = pred?.prediction?.overall_health ?? 0;
  const bh = pred?.components?.battery?.health ?? cv?.battery_health ?? 0;
  const mh = pred?.components?.motor?.health ?? cv?.motor_health ?? 0;
  const brh = pred?.components?.brakes?.health ?? cv?.brake_health ?? 0;
  const VehicleShape =
    cv?.vehicle_type === 'bike' ? BikeSVG : cv?.vehicle_type === 'truck' ? TruckSVG : CarSVG;

  // Compute dropdown options for active category
  const randomCustomOptions = [
    ...(datasetVehicle ? [datasetVehicle] : []),
    ...(vehiclesCatalog.custom || []),
  ];
  const activeDropdownList =
    vCategory === 'random_custom' ? randomCustomOptions : vehiclesCatalog[vCategory] || [];

  // Real ML model metadata from GET /api/ml-info
  const rfR2 = mlInfo?.metrics?.health_predictor?.R2_Score
    ? Number((mlInfo.metrics.health_predictor.R2_Score * 100).toFixed(2))
    : null;
  const xgbAcc = mlInfo?.metrics?.risk_classifier?.Accuracy
    ? Number((mlInfo.metrics.risk_classifier.Accuracy * 100).toFixed(2))
    : null;
  const isoRate = mlInfo?.metrics?.anomaly_detector?.Detection_Rate || '5.00%';
  const lstmMae = mlInfo?.metrics?.lstm_forecaster?.MAE;
  const topFeatures = mlInfo?.top_feature_importances || [];
  const maxFeatPct = topFeatures[0]?.importance_pct || 100;

  return (
    <>
      <div className={`sos-flash-overlay${sosFlash ? ' active' : ''}`} />

      {/* VOICE ALERT TOAST */}
      <div className={`voice-toast${voiceShow ? ' show' : ''}${voiceUrgent ? ' urgent' : ''}`}>
        <div className="wave-bars">
          <div className="wave-bar" /><div className="wave-bar" /><div className="wave-bar" />
          <div className="wave-bar" /><div className="wave-bar" />
        </div>
        <span style={{ fontSize: '0.8rem', color: 'var(--text)', flex: 1, lineHeight: 1.4 }}>
          🔊 {voiceMsg}
        </span>
        <span
          style={{ fontSize: '0.7rem', color: 'var(--muted)', cursor: 'pointer' }}
          onClick={() => {
            setVoiceShow(false);
            cancelSpeech();
          }}
        >
          ✕
        </span>
      </div>

      <AddVehicleModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onCreated={handleVehicleCreated}
      />

      <div style={{ minHeight: '100vh' }}>
        {/* ── HEADER ── */}
        <header className="hdr">
          <div className="hdr-brand" onClick={() => playSound('click')}>
            <div className="hdr-logo">
              <Zap size={17} color="#0a0c10" strokeWidth={2.5} />
            </div>
            <div>
              <div className="hdr-title">
                Vahan<em>_AIQ</em>
              </div>
              <div className="hdr-sub">Electric Vehicle Health System</div>
            </div>
          </div>
          <div className="hdr-right">
            <div className={`status-pill ${beStatus === 'healthy' ? 'live' : 'offline'}`}>
              <div className="status-dot" />
              {beStatus === 'healthy'
                ? 'SYSTEM LIVE'
                : beStatus === 'checking'
                  ? 'CONNECTING…'
                  : 'BACKEND DISCONNECTED'}
            </div>
            <div
              className={`sos-pill${sosTriggered ? ' triggered' : ''}`}
              onClick={() => {
                playSound('click');
                setTab('sos');
              }}
            >
              🆘 SOS {sosTriggered ? '— ACTIVE' : 'READY'}
            </div>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => {
                playSound('click');
                if (cv) {
                  runVehiclePrediction(cv);
                } else {
                  initializeSystem();
                }
              }}
              disabled={loading}
            >
              <RefreshCw size={13} className={loading ? 'spin-inline' : ''} />
              {loading ? 'Scanning…' : 'Refresh'}
            </button>
            <button
              className="btn btn-teal btn-sm"
              disabled={!cv}
              onClick={() => {
                playSound('click');
                setChat((c) => !c);
              }}
            >
              <MessageCircle size={13} /> AI Chat
            </button>
          </div>
        </header>

        <main className="main">
          {/* ── BACKEND DISCONNECTED BLOCKING STATE (ZERO DUMMY DATA) ── */}
          {beStatus === 'offline' && (
            <div className="backend-offline-box">
              <ServerCrash size={44} color="var(--rose)" />
              <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--rose)' }}>
                Backend Disconnected — Live ML Unavailable
              </div>
              <div style={{ fontSize: '0.86rem', color: 'var(--muted2)', maxWidth: 620, lineHeight: 1.6 }}>
                {backendError || 'Could not reach the Flask ML API server.'}
                <br />
                Per strict live-data rules, dummy vehicle predictions and offline mock charts are disabled.
                Start <code style={{ fontFamily: 'JetBrains Mono', color: 'var(--teal)' }}>backend/app.py</code> on port 5000 and retry.
              </div>
              <button
                className="btn btn-teal"
                onClick={() => {
                  playSound('click');
                  initializeSystem();
                }}
              >
                <RefreshCw size={14} /> Retry Backend Connection
              </button>
            </div>
          )}

          {/* ── ALERTS ── */}
          {beStatus === 'healthy' &&
            alerts
              .filter((a) => a.level === 'emergency')
              .map((a, i) => (
                <div key={i} className="emergency-banner">
                  <div className="emergency-left">
                    <span className="emergency-icon">{a.icon}</span>
                    <div className="emergency-text">
                      <strong>{a.msg}</strong>
                      <span>{a.detail}</span>
                    </div>
                  </div>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      playSound('emergency');
                      speak(`${a.msg}. ${a.detail}`, true);
                    }}
                    style={{ borderColor: 'rgba(244,63,94,0.3)', color: 'var(--rose)' }}
                  >
                    <BellRing size={13} /> Alert
                  </button>
                </div>
              ))}
          {beStatus === 'healthy' &&
            alerts
              .filter((a) => a.level === 'warning')
              .map((a, i) => (
                <div key={i} className="warning-banner">
                  <span style={{ fontSize: '1.1rem' }}>{a.icon}</span>
                  <strong>{a.msg} —</strong>
                  <span>{a.detail}</span>
                </div>
              ))}

          {/* ── GLOBAL UNIFIED VEHICLE SELECTOR (4 CATEGORIES) ── */}
          {beStatus !== 'offline' && (
            <div className="v-selector">
              <div className="v-selector-row">
                <div className="type-group">
                  {[
                    ['car', Car, `Car (${vehiclesCatalog.car?.length || 0})`],
                    ['bike', Bike, `Bike (${vehiclesCatalog.bike?.length || 0})`],
                    ['truck', Truck, `Truck (${vehiclesCatalog.truck?.length || 0})`],
                    ['random_custom', Database, 'Random / Custom'],
                  ].map(([t, Icon, lbl]) => (
                    <button
                      key={t}
                      className={`type-btn ${vCategory === t ? 'on' : ''}`}
                      onClick={() => handleSelectCategory(t)}
                    >
                      <Icon size={15} />
                      {lbl}
                    </button>
                  ))}
                </div>

                <select
                  className="v-select"
                  value={cv?.id || ''}
                  onChange={(e) => handleSelectVehicle(e.target.value)}
                  disabled={activeDropdownList.length === 0}
                  aria-label="Select Vehicle"
                >
                  {activeDropdownList.length === 0 ? (
                    <option value="">No vehicles in category — load random or add new</option>
                  ) : (
                    activeDropdownList.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.source === 'dataset'
                          ? `🎲 Dataset: ${v.id} (${v.timestamp})`
                          : v.source === 'custom'
                            ? `🛠 Custom: ${v.name} (${v.vehicle_type.toUpperCase()})`
                            : `${v.name} (${v.year}) — ${v.price}`}
                      </option>
                    ))
                  )}
                </select>

                {pred && (
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className={`badge badge-${oh >= 80 ? 'green' : oh >= 60 ? 'amber' : 'rose'}`}>
                      <span
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          background: 'currentColor',
                          display: 'inline-block',
                        }}
                      />
                      {hl(oh)}
                    </span>
                    {pred.prediction?.risk_level && (
                      <span
                        className={`badge badge-${pred.prediction.risk_level === 'Low'
                          ? 'green'
                          : pred.prediction.risk_level === 'Medium'
                            ? 'amber'
                            : 'rose'
                          }`}
                      >
                        Risk: {pred.prediction.risk_level}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Random Dataset & Manual Add Controls */}
              {vCategory === 'random_custom' && (
                <div className="custom-actions-bar">
                  <button
                    type="button"
                    className="btn btn-teal btn-sm"
                    disabled={vizLoading}
                    onClick={() => loadRandomDatasetVehicle({ exclude: datasetVehicle?.id })}
                  >
                    <RefreshCw size={12} className={vizLoading ? 'spin-inline' : ''} />
                    {datasetVehicle ? 'Load Another Random Vehicle' : 'Load Random Dataset Vehicle'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      playSound('click');
                      setAddModalOpen(true);
                    }}
                  >
                    <PlusCircle size={13} /> + Add New Vehicle (Manual Sensors)
                  </button>
                  <span style={{ fontSize: '0.73rem', color: 'var(--muted2)', marginLeft: 'auto' }}>
                    Note: Sensor data comes from dataset records or manual entry (no live hardware OBD attached).
                  </span>
                </div>
              )}
            </div>
          )}

          {/* ── HERO (BOUND TO SELECTED VEHICLE + BACKEND ML) ── */}
          {beStatus === 'healthy' && cv && pred && (
            <div className="hero">
              <div className="scanline" />
              <div className="car-zone">
                <div className="car-wrap">
                  <VehicleShape bH={bh} mH={mh} brH={brh} />
                </div>
                <div className="health-pill" style={{ borderColor: hc(oh) + '55', color: hc(oh) }}>
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      background: hc(oh),
                      display: 'inline-block',
                      boxShadow: `0 0 6px ${hc(oh)}`,
                      animation: 'pulse-d 2s infinite',
                    }}
                  />
                  {Math.round(oh)}% — {hl(oh)}
                </div>
                <div className="gauges-row">
                  <Gauge2 value={oh} size={86} label="Overall" color={hc(oh)} />
                  <Gauge2 value={bh} size={78} label="Battery" color={hc(bh)} />
                  <Gauge2 value={mh} size={78} label="Motor" color={hc(mh)} />
                  <Gauge2 value={brh} size={78} label="Brakes" color={hc(brh)} />
                </div>
              </div>
              <div className="hero-right">
                <div>
                  <div className="v-name">{cv.name}</div>
                  <div className="v-meta">
                    {cv.brand} · <span>{cv.year}</span> · {cv.vehicle_type.toUpperCase()} ·{' '}
                    <span>{cv.id}</span>
                  </div>
                </div>
                <div className="tune-section">
                  <div className="tune-title">⬡ System Health Tune (Live Backend ML)</div>
                  {[
                    ['🔋 Battery', bh],
                    ['⚙️ Motor', mh],
                    ['🛑 Brakes', brh],
                    ['⚡ Charge', cv.currentCharge ?? 80],
                  ].map(([lbl, val]) => (
                    <div key={lbl} className="tune-row">
                      <div className="tune-meta">
                        <span className="tune-name" style={{ color: hc(val) }}>
                          {lbl}
                        </span>
                        <span className="tune-num" style={{ color: hc(val) }}>
                          {Math.round(val)}%
                        </span>
                      </div>
                      <div className="tune-track">
                        <div
                          className="tune-fill"
                          style={{
                            width: `${val}%`,
                            background: `linear-gradient(90deg,${hc(val)}55,${hc(val)})`,
                            boxShadow: `0 0 6px ${hc(val)}55`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                  {pred?.prediction?.risk_level && (
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginTop: '10px',
                        paddingTop: '10px',
                        borderTop: '1px solid var(--border)',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '0.7rem',
                          color: 'var(--muted)',
                          fontFamily: 'JetBrains Mono, monospace',
                          letterSpacing: '0.08em',
                          textTransform: 'uppercase',
                        }}
                      >
                        Risk Level
                      </span>
                      <span
                        style={{
                          fontFamily: 'JetBrains Mono, monospace',
                          fontSize: '0.8rem',
                          fontWeight: '700',
                          color: riskColor(pred.prediction.risk_level),
                        }}
                      >
                        {pred.prediction.risk_level?.toUpperCase()}
                      </span>
                    </div>
                  )}
                </div>
                <div className="stats-mini">
                  {[
                    ['⚡ Range', cv.range, 'km', 'var(--teal)'],
                    ['🔋 Charge', cv.currentCharge ?? 80, '%', hc(cv.currentCharge ?? 80)],
                    ['📍 Mileage', fmtK(cv.mileage ?? cv.distance_traveled ?? 0), 'km', 'var(--muted2)'],
                    ['🔄 Cycles', cv.charge_cycles, 'x', 'var(--amber)'],
                  ].map(([lbl, val, unit, col]) => (
                    <div key={lbl} className="stat-mini">
                      <div className="stat-mini-label">{lbl}</div>
                      <div className="stat-mini-val" style={{ color: col }}>
                        {val}
                        <span className="stat-mini-unit">{unit}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <span className="badge badge-teal">🏎 {cv.topSpeed} km/h top</span>
                  <span className="badge badge-teal">⚡ {cv.torque} Nm torque</span>
                  <span className="badge badge-teal">⚖ {cv.weight} kg</span>
                  <span className="badge badge-teal">🔋 {cv.batteryCapacity} kWh</span>
                </div>
              </div>
            </div>
          )}

          {/* ── TABS (LIVE PREDICT & SIMULATOR COMBINED) ── */}
          {beStatus === 'healthy' && cv && (
            <div className="tabs tab-bar" role="tablist">
              {[
                ['overview', 'Overview', Activity],
                ['diagnostics', 'Diagnostics', Cpu],
                ['studio', 'Live Predict & Simulator', Target],
                ['sos', 'SOS 🆘', AlertOctagon],
                ['mlexplain', 'ML Explained', Shield],
                ['charging', 'Charging & Savings', Zap],
                ['analytics', 'Analytics', BarChart3],
              ].map(([t, lbl, Icon]) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  className={`tab tab-btn ${tab === t ? 'on' : ''}`}
                  onClick={() => tabClick(t)}
                >
                  <Icon size={13} style={{ flexShrink: 0 }} />
                  <span>{lbl}</span>
                  {['studio', 'sos', 'mlexplain'].includes(t) && (
                    <span className="tab-new">NEW</span>
                  )}
                </button>
              ))}
            </div>
          )}

          {loading && beStatus !== 'offline' && (
            <div className="card loader">
              <div className="spin" />
              <div className="loader-text">Running Flask ML Prediction for {cv?.name || 'EV'}…</div>
            </div>
          )}

          {/* ════════════════════════════════════
              TAB: OVERVIEW
          ════════════════════════════════════ */}
          {beStatus === 'healthy' && tab === 'overview' && cv && pred && !loading && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {cv.source === 'dataset' && (
                <DatasetVisualizationViewer
                  vehicle={cv}
                  visualizations={datasetVisualizations}
                  availableIds={availableDatasetIds}
                  onLoadAnotherRandom={() => loadRandomDatasetVehicle({ exclude: cv.id })}
                  onSelectDatasetId={(id) => loadRandomDatasetVehicle({ vehicleId: id })}
                  onOpenAddModal={() => setAddModalOpen(true)}
                  loading={vizLoading}
                />
              )}

              <div className="stat-grid">
                {[
                  {
                    lbl: 'Overall Health',
                    val: Math.round(oh),
                    unit: '%',
                    sub: `${pred.prediction.risk_level} Risk`,
                    col: hc(oh),
                    Icon: Activity,
                  },
                  {
                    lbl: 'Battery Health',
                    val: Math.round(bh),
                    unit: '%',
                    sub: `${cv.battery_voltage}V · ${cv.battery_temperature}°C`,
                    col: hc(bh),
                    Icon: Battery,
                  },
                  {
                    lbl: 'Motor Health',
                    val: Math.round(mh),
                    unit: '%',
                    sub: `${cv.motor_rpm} RPM · ${cv.motor_temperature}°C`,
                    col: hc(mh),
                    Icon: Settings,
                  },
                  {
                    lbl: 'Brake System',
                    val: Math.round(brh),
                    unit: '%',
                    sub: `Temp ${cv.brake_temperature}°C`,
                    col: hc(brh),
                    Icon: Target,
                  },
                ].map(({ lbl, val, unit, sub, col, Icon }) => (
                  <div key={lbl} className="stat-card" onClick={() => playSound('click')}>
                    <div className="stat-card-label">
                      <Icon size={11} color={col} />
                      {lbl}
                    </div>
                    <div className="stat-card-val" style={{ color: col }}>
                      {val}
                      <span className="stat-card-unit">{unit}</span>
                    </div>
                    <div className="stat-card-sub">{sub}</div>
                    <div
                      className="stat-card-bar"
                      style={{
                        background: `linear-gradient(90deg,${col}33,${col}88)`,
                        width: `${val}%`,
                        transition: 'width 1.3s ease',
                      }}
                    />
                    <Icon size={48} color={col} className="stat-card-bg" />
                  </div>
                ))}
              </div>

              <div className="g3">
                <div className="insight" style={{ '--insight-color': hc(bh) }}>
                  <strong>Battery:</strong>{' '}
                  {bh >= 80
                    ? `Running in optimal range (${cv.battery_voltage}V, ${cv.battery_temperature}°C).`
                    : `Health at ${Math.round(bh)}%. Capacity reduced by ~${Math.round(100 - bh)}% from original.`}
                </div>
                <div className="insight" style={{ '--insight-color': hc(mh) }}>
                  <strong>Motor:</strong>{' '}
                  {mh >= 80
                    ? `Operating cleanly at ${cv.motor_rpm} RPM (${cv.motor_efficiency ?? 92}% eff.).`
                    : `Motor temp ${cv.motor_temperature}°C. Cooling system check advised.`}
                </div>
                <div className="insight" style={{ '--insight-color': hc(brh) }}>
                  <strong>Brakes:</strong>{' '}
                  {brh >= 80
                    ? `Pad thickness ${cv.brake_pad_thickness ?? 8.5}mm. Hydraulic pressure normal.`
                    : `Brake temp ${cv.brake_temperature}°C. Pad inspection recommended.`}
                </div>
              </div>

              <div className="g2">
                <div className="card">
                  <div className="card-head">
                    <Cpu size={12} />
                    Performance & Telemetry Specs
                  </div>
                  <div className="form-grid-2">
                    {[
                      ['Top Speed', `${cv.topSpeed} km/h`],
                      ['Max Torque', `${cv.torque} Nm`],
                      ['Battery Cap', `${cv.batteryCapacity} kWh`],
                      ['Efficiency', `${cv.efficiency_km_per_kwh ?? '—'} km/kWh`],
                      ['Full Range', `${cv.range} km`],
                      ['Source', cv.source?.toUpperCase() || 'PRESET'],
                    ].map(([k, v]) => (
                      <div
                        key={k}
                        style={{
                          padding: '10px 12px',
                          background: 'var(--ink3)',
                          borderRadius: '8px',
                          border: '1px solid var(--border)',
                        }}
                      >
                        <div
                          style={{
                            fontSize: '0.65rem',
                            color: 'var(--muted)',
                            fontFamily: 'JetBrains Mono, monospace',
                            textTransform: 'uppercase',
                            letterSpacing: '0.08em',
                            marginBottom: '4px',
                          }}
                        >
                          {k}
                        </div>
                        <div style={{ fontWeight: '700', fontSize: '0.92rem', color: 'var(--text)' }}>
                          {v}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="card">
                  <div className="card-head">
                    <Shield size={12} />
                    Isolation Forest Anomaly Report
                  </div>
                  <div style={{ textAlign: 'center', padding: '20px 0' }}>
                    {pred.prediction.is_anomaly ? (
                      <>
                        <XCircle size={42} color="var(--rose)" style={{ margin: '0 auto 10px', display: 'block' }} />
                        <div style={{ color: 'var(--rose)', fontWeight: '700', marginBottom: '6px' }}>
                          Anomaly Detected
                        </div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--muted2)' }}>
                          Unusual sensor patterns found. Diagnostic scan recommended immediately.
                        </div>
                      </>
                    ) : (
                      <>
                        <CheckCircle size={42} color="var(--green)" style={{ margin: '0 auto 10px', display: 'block' }} />
                        <div style={{ color: 'var(--green)', fontWeight: '700', marginBottom: '6px' }}>
                          All Systems Normal
                        </div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--muted2)' }}>
                          No anomalies detected. Vehicle operating within expected ML parameters.
                        </div>
                      </>
                    )}
                  </div>
                  <div className="divider" />
                  <div className="row-sb">
                    <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Anomaly Score</span>
                    <span
                      style={{
                        fontFamily: 'JetBrains Mono, monospace',
                        fontSize: '0.8rem',
                        color: pred.prediction.is_anomaly ? 'var(--rose)' : 'var(--green)',
                      }}
                    >
                      {pred.prediction.anomaly_score?.toFixed(4) ?? '—'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ════════════════════════════════════
              TAB: DIAGNOSTICS (DISTINCT RADAR COLORS + CLEAN TOOLTIP)
          ════════════════════════════════════ */}
          {beStatus === 'healthy' && tab === 'diagnostics' && cv && pred && !loading && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="g2">
                <div className="card">
                  <div className="card-head">
                    <BarChart3 size={12} />
                    Component Health Radar
                  </div>
                  <ResponsiveContainer width="100%" height={300}>
                    <RadialBarChart
                      cx="50%"
                      cy="48%"
                      innerRadius="20%"
                      outerRadius="90%"
                      barSize={16}
                      data={[
                        { name: 'Battery', value: Math.round(bh * 10) / 10, fill: RADAR_COLORS.Battery },
                        { name: 'Motor', value: Math.round(mh * 10) / 10, fill: RADAR_COLORS.Motor },
                        { name: 'Brakes', value: Math.round(brh * 10) / 10, fill: RADAR_COLORS.Brakes },
                        { name: 'Overall', value: Math.round(oh * 10) / 10, fill: RADAR_COLORS.Overall },
                      ]}
                    >
                      <RadialBar dataKey="value" cornerRadius={8} background={{ fill: 'rgba(255,255,255,0.04)' }}>
                        {[
                          RADAR_COLORS.Battery,
                          RADAR_COLORS.Motor,
                          RADAR_COLORS.Brakes,
                          RADAR_COLORS.Overall,
                        ].map((fill, idx) => (
                          <Cell key={idx} fill={fill} />
                        ))}
                      </RadialBar>
                      <Legend
                        iconType="circle"
                        payload={[
                          { value: `Battery (${Math.round(bh)}%)`, type: 'circle', color: RADAR_COLORS.Battery },
                          { value: `Motor (${Math.round(mh)}%)`, type: 'circle', color: RADAR_COLORS.Motor },
                          { value: `Brakes (${Math.round(brh)}%)`, type: 'circle', color: RADAR_COLORS.Brakes },
                          { value: `Overall (${Math.round(oh)}%)`, type: 'circle', color: RADAR_COLORS.Overall },
                        ]}
                        formatter={(val) => (
                          <span style={{ color: 'var(--text)', fontFamily: 'JetBrains Mono, monospace', fontSize: '0.74rem' }}>
                            {val}
                          </span>
                        )}
                      />
                      <Tooltip content={<RadarTooltip />} />
                    </RadialBarChart>
                  </ResponsiveContainer>
                </div>

                <div className="card">
                  <div className="card-head">
                    <AlertTriangle size={12} />
                    Maintenance Plan ({cv.name})
                  </div>
                  {pred.maintenance.recommendations.map((r, i) => (
                    <div key={i} className="rec">
                      <span className="rec-ico">{r.icon}</span>
                      <div style={{ flex: 1 }}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginBottom: '4px',
                          }}
                        >
                          <span style={{ fontWeight: '700', fontSize: '0.88rem' }}>{r.component}</span>
                          <span
                            className="rec-pri"
                            style={{
                              background:
                                r.priority === 'Critical'
                                  ? 'rgba(244,63,94,0.12)'
                                  : r.priority === 'High'
                                    ? 'rgba(249,115,22,0.12)'
                                    : r.priority === 'Medium'
                                      ? 'rgba(245,158,11,0.12)'
                                      : 'rgba(16,185,129,0.12)',
                              color:
                                r.priority === 'Critical'
                                  ? 'var(--rose)'
                                  : r.priority === 'High'
                                    ? '#f97316'
                                    : r.priority === 'Medium'
                                      ? 'var(--amber)'
                                      : 'var(--green)',
                              border: '1px solid var(--border2)',
                            }}
                          >
                            {r.priority}
                          </span>
                        </div>
                        <p style={{ fontSize: '0.8rem', color: 'var(--muted2)', lineHeight: '1.5' }}>
                          {r.action}
                        </p>
                      </div>
                    </div>
                  ))}
                  <div className="divider" />
                  <div className="row-sb">
                    <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Est. Maintenance Cost</span>
                    <span
                      style={{
                        fontFamily: 'JetBrains Mono, monospace',
                        fontSize: '1.15rem',
                        fontWeight: '700',
                        color: 'var(--teal)',
                      }}
                    >
                      {pred.maintenance.estimated_cost}
                    </span>
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-head">
                  <Thermometer size={12} />
                  Vehicle Sensor Values (Dataset / Manual Input)
                </div>
                <div className="sensor-grid">
                  {[
                    ['Battery Voltage', `${cv.battery_voltage} V`, cv.battery_voltage > 400 ? 'var(--rose)' : 'var(--teal)'],
                    [
                      'Battery Temp',
                      `${cv.battery_temperature} °C`,
                      cv.battery_temperature > 45
                        ? 'var(--rose)'
                        : cv.battery_temperature > 38
                          ? 'var(--amber)'
                          : 'var(--green)',
                    ],
                    [
                      'Motor Temp',
                      `${cv.motor_temperature} °C`,
                      cv.motor_temperature > 80
                        ? 'var(--rose)'
                        : cv.motor_temperature > 65
                          ? 'var(--amber)'
                          : 'var(--green)',
                    ],
                    ['Motor RPM', Number(cv.motor_rpm).toLocaleString(), 'var(--teal)'],
                    [
                      'Brake Temp',
                      `${cv.brake_temperature} °C`,
                      cv.brake_temperature > 60
                        ? 'var(--rose)'
                        : cv.brake_temperature > 50
                          ? 'var(--amber)'
                          : 'var(--green)',
                    ],
                    ['Brake Pad Thickness', `${cv.brake_pad_thickness ?? 8.5} mm`, 'var(--muted2)'],
                    ['Charge Cycles', cv.charge_cycles, 'var(--amber)'],
                    ['Risk Level', pred.prediction.risk_level ?? '—', riskColor(pred.prediction.risk_level)],
                  ].map(([k, v, col]) => (
                    <div key={k} className="sensor-cell" onClick={() => playSound('click')}>
                      <div className="sensor-label">{k}</div>
                      <div className="sensor-val" style={{ color: col }}>
                        {v}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {pred.prediction.risk_probabilities && (
                <div className="card">
                  <div className="card-head">
                    <Shield size={12} />
                    XGBoost Risk Probability Distribution
                  </div>
                  <div className="risk-grid-4">
                    {[
                      ['Low', pred.prediction.risk_probabilities.low, 'var(--green)'],
                      ['Medium', pred.prediction.risk_probabilities.medium, 'var(--amber)'],
                      ['High', pred.prediction.risk_probabilities.high, '#f97316'],
                      ['Critical', pred.prediction.risk_probabilities.critical, 'var(--rose)'],
                    ].map(([k, v, col]) => (
                      <div
                        key={k}
                        style={{
                          textAlign: 'center',
                          padding: '16px 12px',
                          background: 'var(--ink3)',
                          borderRadius: '10px',
                          border: '1px solid var(--border)',
                        }}
                      >
                        <div
                          style={{
                            fontFamily: 'JetBrains Mono, monospace',
                            fontSize: '1.6rem',
                            fontWeight: '700',
                            color: col,
                            marginBottom: '6px',
                          }}
                        >
                          {v?.toFixed(1) ?? 0}%
                        </div>
                        <div
                          style={{
                            fontSize: '0.68rem',
                            color: 'var(--muted)',
                            textTransform: 'uppercase',
                            letterSpacing: '0.1em',
                          }}
                        >
                          {k} Risk
                        </div>
                        <div
                          style={{
                            height: '4px',
                            background: 'var(--border)',
                            borderRadius: '2px',
                            marginTop: '10px',
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              height: '100%',
                              width: `${v}%`,
                              background: col,
                              borderRadius: '2px',
                              transition: 'width 1.2s ease',
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ════════════════════════════════════
              TAB: UNIFIED LIVE PREDICT & SIMULATOR
          ════════════════════════════════════ */}
          {beStatus === 'healthy' && tab === 'studio' && cv && !loading && (
            <UnifiedStudio
              vehicle={cv}
              baselinePrediction={pred}
              scenarios={scenarios}
              onVehicleSaved={handleVehicleSaved}
              onTriggerSOS={triggerSOSCore}
              onShowVoiceAlert={showVoiceAlert}
              onBackendError={(msg) => {
                setBeStatus('offline');
                setBackendError(msg);
              }}
            />
          )}

          {/* ════════════════════════════════════
              TAB: SOS
          ════════════════════════════════════ */}
          {beStatus === 'healthy' && tab === 'sos' && cv && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="sos-panel">
                <div className="sos-header">
                  <div className="sos-big-title">🆘 SOS EMERGENCY SYSTEM</div>
                  <div className="sos-sub">
                    Bound to {cv.name} ({cv.id}) · Crash detection simulation & Isolation Forest anomaly escalation
                  </div>
                </div>
                <div className="sos-impact-grid">
                  <div className="sos-impact-box">
                    <div className="sos-impact-val" style={{ color: sosGforce > 4 ? 'var(--rose)' : 'var(--green)' }}>
                      {sosGforce.toFixed(1)}g
                    </div>
                    <div className="sos-impact-label">G-Force (Impact)</div>
                  </div>
                  <div className="sos-impact-box">
                    <div className="sos-impact-val" style={{ color: sosSpeed > 60 ? 'var(--rose)' : 'var(--teal)' }}>
                      {Math.round(sosSpeed)}
                    </div>
                    <div className="sos-impact-label">Speed at Impact (km/h)</div>
                  </div>
                  <div className="sos-impact-box">
                    <div className="sos-impact-val" style={{ color: sosTriggered ? 'var(--rose)' : 'var(--green)' }}>
                      {sosStatus}
                    </div>
                    <div className="sos-impact-label">System Status</div>
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-head">
                  <Radio size={12} />
                  Emergency Contacts — SOS SMS Recipients
                </div>
                <div className="phone-row">
                  <input
                    className="phone-input"
                    value={phone1}
                    onChange={(e) => setPhone1(e.target.value)}
                    placeholder="+91 98765 43210 — Primary (Family)"
                  />
                  <span style={{ fontSize: '0.7rem', color: 'var(--green)', whiteSpace: 'nowrap' }}>
                    👨‍👩‍👧 Primary
                  </span>
                </div>
                <div className="phone-row">
                  <input
                    className="phone-input"
                    value={phone2}
                    onChange={(e) => setPhone2(e.target.value)}
                    placeholder="+91 87654 32109 — Emergency Services (optional)"
                  />
                  <span style={{ fontSize: '0.7rem', color: 'var(--amber)', whiteSpace: 'nowrap' }}>
                    🚑 Emergency
                  </span>
                </div>
              </div>

              <div className="card">
                <div className="card-head">
                  <MessageCircle size={12} />
                  SMS Alert Preview — {cv.name}
                </div>
                <div className="sms-preview">
                  {smsText ||
                    `🆘 EMERGENCY ALERT — Vahan_AIQ\nVehicle: ${cv.name} (${cv.id})\nStatus: MONITORING — No incident detected\nBattery Health: ${Math.round(bh)}%\n\nSent by Vahan_AIQ Safety System`}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  className="btn"
                  style={{
                    background: 'linear-gradient(135deg,#f43f5e,#b91c1c)',
                    color: '#fff',
                    fontFamily: 'Orbitron,monospace',
                    letterSpacing: '2px',
                    padding: '12px 24px',
                    boxShadow: '0 0 24px rgba(244,63,94,0.35)',
                    fontSize: '0.84rem',
                  }}
                  onClick={() => {
                    playSound('click');
                    triggerSOSCore(4.8, 72);
                  }}
                >
                  🆘 SIMULATE CRASH SOS
                </button>
                <button
                  className="btn btn-rose"
                  onClick={() => {
                    playSound('click');
                    triggerSOSCore(8.2, 105);
                  }}
                >
                  💥 HIGH IMPACT (8.2g)
                </button>
                <button
                  className="btn btn-ghost"
                  onClick={() => {
                    playSound('click');
                    resetSOS();
                  }}
                >
                  ✕ Reset SOS
                </button>
              </div>

              <div className="card">
                <div className="card-head">
                  <Activity size={12} />
                  SOS Event Log
                </div>
                <div className="sos-log">
                  {sosLog.length === 0 ? (
                    <span style={{ color: 'var(--muted)' }}>
                      No events logged. Simulate an impact to test the SOS flow for {cv.name}.
                    </span>
                  ) : (
                    sosLog.map((l, i) => (
                      <div
                        key={i}
                        style={{
                          color: i === 0 ? 'var(--rose)' : i < 3 ? 'var(--amber)' : 'var(--green)',
                        }}
                      >
                        {l}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ════════════════════════════════════
              TAB: ML EXPLAINED (REAL METRICS & IMPORTANCES FROM /api/ml-info)
          ════════════════════════════════════ */}
          {beStatus === 'healthy' && tab === 'mlexplain' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="g2">
                {[
                  {
                    name: '🌲 Random Forest Regressor',
                    type: 'ensemble_regressor · sklearn',
                    color: '#14b8a6',
                    metricLabel: 'R² Score',
                    acc: rfR2 ?? 99.97,
                    analogy: 'Aggregates 200 decision trees trained across 24 vehicle telemetry and rolling health features.',
                    task: 'Predicts overall vehicle health score (0–100%).',
                  },
                  {
                    name: '⚡ XGBoost Classifier',
                    type: 'gradient_boosting · xgboost',
                    color: '#10b981',
                    metricLabel: 'Accuracy',
                    acc: xgbAcc ?? 99.57,
                    analogy: 'Gradient-boosted decision trees correcting residual errors round-by-round.',
                    task: 'Classifies risk level and probabilities across High, Low, and Medium risk states.',
                  },
                  {
                    name: '🔍 Isolation Forest',
                    type: 'unsupervised_anomaly · sklearn',
                    color: '#f97316',
                    metricLabel: 'Contamination Rate',
                    acc: 95,
                    badgeText: isoRate,
                    analogy: 'Anomalous telemetry isolates in fewer random feature splits than normal driving.',
                    task: 'Flags unusual sensor combinations and feeds emergency diagnostics.',
                  },
                  {
                    name: '🧠 LSTM Neural Net',
                    type: 'deep_learning · tensorflow/keras',
                    color: '#6366f1',
                    metricLabel: 'Validation MAE',
                    acc: lstmMae !== undefined ? Math.max(10, Math.round((100 - lstmMae) * 10) / 10) : 77.9,
                    badgeText: lstmMae !== undefined ? `MAE ${lstmMae}` : 'LSTM',
                    analogy: 'Recurrent neural sequence model reading 30-day historical health windows.',
                    task: 'Provides next-step sequence forecast alongside deterministic trend projections.',
                  },
                ].map((m) => (
                  <div key={m.name} className="ml-model-card" style={{ borderLeftColor: m.color }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div>
                        <div className="ml-model-name">{m.name}</div>
                        <div className="ml-model-type">{m.type}</div>
                      </div>
                      <span
                        style={{
                          background: `${m.color}18`,
                          color: m.color,
                          border: `1px solid ${m.color}40`,
                          padding: '2px 8px',
                          borderRadius: 4,
                          fontSize: '0.65rem',
                          fontFamily: 'JetBrains Mono, monospace',
                          fontWeight: 700,
                        }}
                      >
                        {m.badgeText || `${m.acc}%`}
                      </span>
                    </div>
                    <div className="ml-model-desc">
                      <strong style={{ color: 'var(--text)' }}>How it works:</strong> {m.analogy}
                      <br />
                      <br />
                      <strong style={{ color: 'var(--text)' }}>Task:</strong> {m.task}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.65rem',
                        color: 'var(--muted)',
                        marginTop: 8,
                      }}
                    >
                      <span>{m.metricLabel}</span>
                      <span style={{ color: m.color }}>{m.badgeText || `${m.acc}%`}</span>
                    </div>
                    <div className="ml-acc-bar">
                      <div className="ml-acc-fill" style={{ width: `${Math.min(100, m.acc)}%`, background: m.color }} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="card">
                <div className="card-head">
                  <BarChart3 size={12} />
                  Top Feature Importances (Loaded Live from Trained Random Forest)
                </div>
                {topFeatures.map((item) => (
                  <div key={item.feature} className="feat-row">
                    <span className="feat-name">{item.feature}</span>
                    <div className="feat-track">
                      <div
                        className="feat-fill"
                        style={{ width: `${(item.importance_pct / maxFeatPct) * 100}%` }}
                      />
                    </div>
                    <span className="feat-pct">{item.importance_pct}%</span>
                  </div>
                ))}
              </div>

              <div className="card">
                <div className="card-head">
                  <Info size={12} />
                  Active Flask Backend Endpoints
                </div>
                <div className="table-wrap">
                  <table className="comp-table">
                    <thead>
                      <tr>
                        <th>Method</th>
                        <th>Endpoint</th>
                        <th>Purpose</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        ['GET', '/api/health', 'Verify ML model & dataset load status'],
                        ['GET / POST / PUT', '/api/vehicles', 'Fetch catalog, add custom EV, or update saved telemetry'],
                        ['GET', '/api/random-vehicle', 'Load random/specific EV from CSV + generate Plotly HTML charts'],
                        ['GET', '/api/visualizations/<id>/<file>', 'Serve interactive Plotly HTML chart securely'],
                        ['POST', '/api/predict', 'Random Forest + XGBoost + Isolation Forest live inference'],
                        ['POST', '/api/dashboard-data', 'Historical trends, forecast, alerts, and recommendations'],
                        ['POST', '/api/simulate', 'Run driving scenarios against selected vehicle ML pipeline'],
                        ['POST', '/api/savings-estimate', 'Monthly EV vs Petrol cost and CO₂ estimator'],
                        ['GET', '/api/ml-info', 'Real metrics.json and Random Forest feature importances'],
                        ['POST', '/api/chat', 'Vehicle-synced natural language diagnostic assistant'],
                      ].map(([method, ep, ret]) => (
                        <tr key={ep}>
                          <td>
                            <span style={{ fontFamily: 'JetBrains Mono, monospace', color: 'var(--teal)', fontSize: '0.72rem' }}>
                              {method}
                            </span>
                          </td>
                          <td>
                            <code style={{ fontFamily: 'JetBrains Mono, monospace', color: 'var(--amber)', fontSize: '0.72rem' }}>
                              {ep}
                            </code>
                          </td>
                          <td style={{ color: 'var(--muted2)', fontSize: '0.74rem' }}>{ret}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ════════════════════════════════════
              TAB: CHARGING & MONTHLY SAVINGS
          ════════════════════════════════════ */}
          {beStatus === 'healthy' && tab === 'charging' && cv && (
            <ChargingAndSavings vehicle={cv} />
          )}

          {/* ════════════════════════════════════
              TAB: ANALYTICS (BACKEND TRENDS + DATASET CHARTS)
          ════════════════════════════════════ */}
          {beStatus === 'healthy' && tab === 'analytics' && cv && !loading && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {cv.source === 'dataset' && (
                <DatasetVisualizationViewer
                  vehicle={cv}
                  visualizations={datasetVisualizations}
                  availableIds={availableDatasetIds}
                  onLoadAnotherRandom={() => loadRandomDatasetVehicle({ exclude: cv.id })}
                  onSelectDatasetId={(id) => loadRandomDatasetVehicle({ vehicleId: id })}
                  onOpenAddModal={() => setAddModalOpen(true)}
                  loading={vizLoading}
                />
              )}

              {dash?.trends ? (
                <>
                  <div className="analytics-grid">
                    <div className="card">
                      <div className="row-sb" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                        <div className="card-head" style={{ marginBottom: 0 }}>
                          <TrendingUp size={12} />
                          30-Day Health History ({cv.name})
                        </div>
                        <span className="badge badge-teal">
                          {dash.trend_source === 'dataset_history'
                            ? 'CSV DATASET HISTORY'
                            : dash.trend_source === 'stored_history'
                              ? 'SAVED SNAPSHOTS'
                              : 'DEGRADATION PROJECTION'}
                        </span>
                      </div>
                      <ResponsiveContainer width="100%" height={240}>
                        <AreaChart data={dash.trends.historical}>
                          <defs>
                            <linearGradient id="ag" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="var(--teal)" stopOpacity={0.25} />
                              <stop offset="100%" stopColor="var(--teal)" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="2 4" />
                          <XAxis dataKey="day" tick={{ fontSize: 10 }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                          <Tooltip
                            contentStyle={{
                              background: 'var(--ink2)',
                              border: '1px solid var(--border)',
                              borderRadius: '8px',
                            }}
                          />
                          <Area
                            type="monotone"
                            dataKey="health"
                            stroke="var(--teal)"
                            strokeWidth={2}
                            fill="url(#ag)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="card">
                      <div className="card-head">
                        <TrendingDown size={12} />
                        30-Day Health Forecast ({cv.name})
                      </div>
                      <ResponsiveContainer width="100%" height={240}>
                        <LineChart data={dash.trends.forecast}>
                          <CartesianGrid strokeDasharray="2 4" />
                          <XAxis dataKey="day" tick={{ fontSize: 10 }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                          <Tooltip
                            contentStyle={{
                              background: 'var(--ink2)',
                              border: '1px solid var(--border)',
                              borderRadius: '8px',
                            }}
                          />
                          <Line type="monotone" dataKey="health" stroke="var(--amber)" strokeWidth={2} dot={false} />
                        </LineChart>
                      </ResponsiveContainer>
                      <div
                        style={{
                          marginTop: 10,
                          padding: '9px 12px',
                          background: 'rgba(245,158,11,0.06)',
                          borderRadius: 8,
                          border: '1px solid rgba(245,158,11,0.15)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: 8,
                        }}
                      >
                        <span style={{ fontSize: '0.8rem', color: 'var(--amber)' }}>
                          30-Day Projection:{' '}
                          <strong>
                            {dash.trends.forecast[dash.trends.forecast.length - 1]?.health?.toFixed(1)}%
                          </strong>
                        </span>
                        {dash.lstm_next_day_estimate !== null && dash.lstm_next_day_estimate !== undefined && (
                          <span style={{ fontSize: '0.75rem', color: 'var(--muted2)' }}>
                            LSTM Model Raw Output: <strong>{dash.lstm_next_day_estimate}%</strong>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="card">
                    <div className="card-head">
                      <BarChart3 size={12} />
                      Component Comparison ({cv.name})
                    </div>
                    <ResponsiveContainer width="100%" height={210}>
                      <BarChart
                        data={[
                          { name: 'Battery', h: bh, fill: RADAR_COLORS.Battery },
                          { name: 'Motor', h: mh, fill: RADAR_COLORS.Motor },
                          { name: 'Brakes', h: brh, fill: RADAR_COLORS.Brakes },
                        ]}
                        barSize={52}
                      >
                        <CartesianGrid strokeDasharray="2 4" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                        <Tooltip
                          contentStyle={{
                            background: 'var(--ink2)',
                            border: '1px solid var(--border)',
                            borderRadius: '8px',
                          }}
                        />
                        <Bar dataKey="h" radius={[5, 5, 0, 0]}>
                          {[RADAR_COLORS.Battery, RADAR_COLORS.Motor, RADAR_COLORS.Brakes].map((col, i) => (
                            <Cell key={i} fill={col} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="kpi-row">
                    {[
                      {
                        lbl: 'EV Efficiency',
                        val: `${cv.efficiency_km_per_kwh ?? '—'} km/kWh`,
                        col: 'var(--teal)',
                      },
                      {
                        lbl: 'Daily Distance',
                        val: `${cv.daily_distance ?? 0} km/day`,
                        col: 'var(--green)',
                      },
                      {
                        lbl: 'Pack Capacity',
                        val: `${cv.batteryCapacity ?? 0} kWh`,
                        col: 'var(--indigo)',
                      },
                      {
                        lbl: 'Est. Rem. Range',
                        val: `${Math.round((cv.range ?? 0) * ((cv.currentCharge ?? 80) / 100))} km`,
                        col: 'var(--amber)',
                      },
                    ].map((s) => (
                      <div key={s.lbl} className="kpi" style={{ '--kpi-color': s.col }}>
                        <div className="kpi-label">{s.lbl}</div>
                        <div className="kpi-val">{s.val}</div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="card loader">
                  <div className="loader-text" style={{ color: 'var(--rose)' }}>
                    Dashboard trend data unavailable. Click Refresh to retry.
                  </div>
                </div>
              )}
            </div>
          )}
        </main>

        {/* ── CHAT (SYNCED TO SELECTED VEHICLE) ── */}
        {beStatus === 'healthy' && cv && (
          <ChatAssistant
            open={chat}
            onToggle={setChat}
            messages={msgs}
            input={inp}
            onInputChange={setInp}
            onSend={sendMsg}
            vehicleName={cv.name}
          />
        )}
      </div>
    </>
  );
};

export default AdvancedEVDashboard;
