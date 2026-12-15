import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Target, Shield, Navigation, Activity, TrendingDown, Save, Play, Pause, RotateCcw,
  Volume2, AlertCircle, RefreshCw, ArrowRight,
} from 'lucide-react';
import { hc, hl, riskColor } from '../utils/helpers';
import { playSound } from '../utils/soundEngine';
import { predictHealth, simulateDriving, updateVehicleSensors, buildVehiclePayload } from '../services/evApi';
import { LiveGauge, SimChart } from './Gauges';
import { RoadCarSVG } from './VehicleIllustrations';

const UnifiedStudio = ({
  vehicle,
  baselinePrediction,
  scenarios = [],
  onVehicleSaved,
  onTriggerSOS,
  onShowVoiceAlert,
  onBackendError,
}) => {
  // ── Live Predict Sliders (synced from selected vehicle) ──
  const [pVoltage, setPVoltage] = useState(vehicle.battery_voltage);
  const [pTemp, setPTemp] = useState(vehicle.battery_temperature);
  const [pCycles, setPCycles] = useState(vehicle.charge_cycles);
  const [pMotor, setPMotor] = useState(vehicle.motor_temperature);
  const [pBrake, setPBrake] = useState(vehicle.brake_pad_thickness ?? 8.5);

  const [livePred, setLivePred] = useState(baselinePrediction);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');

  // ── Linked Driving Simulator State ──
  const [simScenario, setSimScenario] = useState(scenarios[0]?.id || 'normal');
  const [simRunning, setSimRunning] = useState(false);
  const [simLoading, setSimLoading] = useState(false);
  const [simResult, setSimResult] = useState(null);
  const [simData, setSimData] = useState([]);
  const [simTick, setSimTick] = useState(0);
  const [carPos, setCarPos] = useState(8);
  const [carDir, setCarDir] = useState(1);
  const [carCrash, setCarCrash] = useState(false);
  const [simError, setSimError] = useState('');

  const simTimerRef = useRef(null);
  const tickRef = useRef(0);

  const stars = useMemo(
    () =>
      Array.from({ length: 40 }, (_, i) => ({
        top: `${((i * 19) % 34) + 2}%`,
        left: `${((i * 37) % 96) + 2}%`,
        size: (i % 3) + 1,
        opacity: 0.4 + (i % 5) * 0.1,
      })),
    []
  );

  // Sync sliders & reset simulator whenever selected vehicle changes
  useEffect(() => {
    setPVoltage(vehicle.battery_voltage);
    setPTemp(vehicle.battery_temperature);
    setPCycles(vehicle.charge_cycles);
    setPMotor(vehicle.motor_temperature);
    setPBrake(vehicle.brake_pad_thickness ?? 8.5);
    setLivePred(baselinePrediction);
    setLiveError('');
    setSaveMessage('');

    setSimRunning(false);
    setSimResult(null);
    setSimData([]);
    setSimTick(0);
    tickRef.current = 0;
    setCarPos(8);
    setCarDir(1);
    setSimError('');
  }, [vehicle, baselinePrediction]);

  useEffect(() => {
    if (scenarios.length > 0 && !scenarios.some((s) => s.id === simScenario)) {
      setSimScenario(scenarios[0].id);
    }
  }, [scenarios, simScenario]);

  const buildCurrentSliderPayload = () => {
    const baseBat = vehicle.battery_health;
    const baseMot = vehicle.motor_health;
    const baseBrk = vehicle.brake_health;

    // Reflect directional adjustments relative to selected vehicle baseline without faking offline scores
    const voltDelta = pVoltage - vehicle.battery_voltage;
    const tempDelta = pTemp - vehicle.battery_temperature;
    const cycleDelta = pCycles - vehicle.charge_cycles;
    const motDelta = pMotor - vehicle.motor_temperature;
    const brkDelta = pBrake - (vehicle.brake_pad_thickness ?? 8.5);

    const adjBat = Math.max(10, Math.min(100, baseBat + voltDelta * 0.15 - tempDelta * 0.45 - cycleDelta * 0.02));
    const adjMot = Math.max(10, Math.min(100, baseMot - motDelta * 0.65));
    const adjBrk = Math.max(10, Math.min(100, baseBrk + brkDelta * 5.0));

    return buildVehiclePayload(vehicle, {
      battery_voltage: pVoltage,
      battery_temperature: pTemp,
      charge_cycles: pCycles,
      motor_temperature: pMotor,
      brake_pad_thickness: pBrake,
      battery_health: Math.round(adjBat * 100) / 100,
      motor_health: Math.round(adjMot * 100) / 100,
      brake_health: Math.round(adjBrk * 100) / 100,
      battery_health_rolling_7d: Math.round(adjBat * 100) / 100,
      battery_health_rolling_30d: Math.round(((vehicle.battery_health_rolling_30d ?? baseBat) + adjBat) / 2 * 100) / 100,
      motor_health_rolling_7d: Math.round(adjMot * 100) / 100,
      motor_health_rolling_30d: Math.round(((vehicle.motor_health_rolling_30d ?? baseMot) + adjMot) / 2 * 100) / 100,
      brake_health_rolling_7d: Math.round(adjBrk * 100) / 100,
      brake_health_rolling_30d: Math.round(((vehicle.brake_health_rolling_30d ?? baseBrk) + adjBrk) / 2 * 100) / 100,
    });
  };

  const runLivePredict = async () => {
    setLiveLoading(true);
    setLiveError('');
    try {
      const res = await predictHealth(buildCurrentSliderPayload());
      if (res?.success) {
        setLivePred(res);
      } else {
        setLiveError(res?.error || 'Backend prediction failed.');
      }
    } catch (err) {
      const msg = err?.response?.data?.error || 'Flask backend unavailable for Live Predict.';
      setLiveError(msg);
      setLivePred(null);
      onBackendError?.(msg);
    } finally {
      setLiveLoading(false);
    }
  };

  // Debounced auto-predict on slider change so UI & Simulator stay synced to Flask ML
  useEffect(() => {
    const hasChanged =
      pVoltage !== vehicle.battery_voltage ||
      pTemp !== vehicle.battery_temperature ||
      pCycles !== vehicle.charge_cycles ||
      pMotor !== vehicle.motor_temperature ||
      pBrake !== (vehicle.brake_pad_thickness ?? 8.5);

    if (!hasChanged) return;
    const timer = setTimeout(() => {
      runLivePredict();
    }, 220);
    return () => clearTimeout(timer);
  }, [pVoltage, pTemp, pCycles, pMotor, pBrake]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSaveSensors = async () => {
    if (vehicle.source === 'dataset') return;
    setSaving(true);
    setSaveMessage('');
    setLiveError('');
    try {
      const payload = buildCurrentSliderPayload();
      const res = await updateVehicleSensors(vehicle.id, payload);
      if (res?.success) {
        playSound('success');
        setSaveMessage(`Saved updated telemetry to ${vehicle.name}.`);
        onVehicleSaved?.(res);
      }
    } catch (err) {
      setLiveError(err?.response?.data?.error || 'Failed to save vehicle sensors.');
    } finally {
      setSaving(false);
    }
  };

  const runSimulationStep = async (scenarioOverride) => {
    const activeScenario = scenarioOverride || simScenario || 'normal';
    const nextTick = tickRef.current + 1;
    tickRef.current = nextTick;
    setSimTick(nextTick);
    setSimLoading(true);
    setSimError('');

    try {
      const baseTelemetry = {
        ...vehicle,
        ...buildCurrentSliderPayload(),
      };
      const res = await simulateDriving({
        vehicle_id: vehicle.id,
        scenario: activeScenario,
        tick_step: nextTick,
        base_telemetry: baseTelemetry,
      });

      if (res?.success) {
        setSimResult(res);
        const h = res.prediction.prediction.overall_health;
        setSimData((prev) => {
          const next = [...prev, h];
          return next.length > 50 ? next.slice(-50) : next;
        });

        const spd = res.simulated_telemetry.speed_kmh;
        setCarPos((p) => {
          const nextPos = p + (spd / 100) * 4.5 * carDir;
          if (nextPos > 84) {
            setCarDir(-1);
            return 84;
          }
          if (nextPos < 6) {
            setCarDir(1);
            return 6;
          }
          return nextPos;
        });

        const motT = res.simulated_telemetry.motor_temperature;
        const batPct = res.simulated_telemetry.battery_charge_pct;
        if (motT > 95) {
          onShowVoiceAlert?.(`Warning! ${vehicle.name} motor temperature critically high at ${Math.round(motT)} degrees Celsius.`, true);
        } else if (batPct < 20) {
          onShowVoiceAlert?.(`Warning! ${vehicle.name} battery charge critically low at ${Math.round(batPct)} percent.`, true);
        } else if (h < 45) {
          onShowVoiceAlert?.(`ML alert! ${vehicle.name} simulated health dropped to ${Math.round(h)} percent.`, true);
        }

        if (res.scenario?.is_accident) {
          setCarCrash(true);
          setTimeout(() => setCarCrash(false), 600);
          setSimRunning(false);
          onTriggerSOS?.(res.simulated_telemetry.g_force, spd);
        }
      }
    } catch (err) {
      setSimRunning(false);
      setSimError(err?.response?.data?.error || 'Backend simulation failed.');
    } finally {
      setSimLoading(false);
    }
  };

  useEffect(() => {
    if (!simRunning) {
      clearInterval(simTimerRef.current);
      return;
    }
    simTimerRef.current = setInterval(() => {
      runSimulationStep();
    }, 900);
    return () => clearInterval(simTimerRef.current);
  }, [simRunning, simScenario, vehicle, pVoltage, pTemp, pCycles, pMotor, pBrake, carDir]); // eslint-disable-line react-hooks/exhaustive-deps

  const resetToVehicle = () => {
    playSound('click');
    setPVoltage(vehicle.battery_voltage);
    setPTemp(vehicle.battery_temperature);
    setPCycles(vehicle.charge_cycles);
    setPMotor(vehicle.motor_temperature);
    setPBrake(vehicle.brake_pad_thickness ?? 8.5);
    setLivePred(baselinePrediction);
    setSaveMessage('');
  };

  const resetSimulator = () => {
    playSound('click');
    setSimRunning(false);
    setSimResult(null);
    setSimData([]);
    setSimTick(0);
    tickRef.current = 0;
    setCarPos(8);
    setCarDir(1);
    setSimError('');
  };

  const activeHealth = livePred?.prediction?.overall_health;
  const activeRisk = livePred?.prediction?.risk_level;
  const activeProbs = livePred?.prediction?.risk_probabilities;
  const activeAnomaly = livePred?.prediction?.is_anomaly;

  // Linked Simulator Starting Values come strictly from Live Predict slider state + backend prediction
  const simTelemetry = simResult?.simulated_telemetry;
  const displaySpeed = simTelemetry?.speed_kmh ?? 0;
  const displayBatPct = simTelemetry?.battery_charge_pct ?? vehicle.currentCharge ?? 80;
  const displayMotTemp = simTelemetry?.motor_temperature ?? pMotor;
  const displayBrakeHealth =
    simTelemetry?.brake_health ?? livePred?.components?.brakes?.health ?? vehicle.brake_health;
  const displaySimHealth =
    simResult?.prediction?.prediction?.overall_health ?? activeHealth ?? 0;

  const simBatColor = displayBatPct >= 70 ? '#10b981' : displayBatPct >= 40 ? '#f59e0b' : '#ef4444';
  const simMotColor = displayMotTemp < 70 ? '#14b8a6' : displayMotTemp < 95 ? '#f59e0b' : '#ef4444';
  const simBrkColor = displayBrakeHealth >= 60 ? '#f97316' : displayBrakeHealth >= 30 ? '#f59e0b' : '#ef4444';
  const simHltColor = displaySimHealth >= 70 ? '#10b981' : displaySimHealth >= 40 ? '#f59e0b' : '#ef4444';
  const motPct = Math.max(0, Math.min(100, ((displayMotTemp - 20) / 110) * 100));

  const currentScenarioObj = scenarios.find((s) => s.id === simScenario);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* ════════════════════════════════════
          TOP HALF: LIVE PREDICT (BOUND TO SELECTED VEHICLE)
      ════════════════════════════════════ */}
      <div className="card">
        <div className="row-sb" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div>
            <div className="card-head" style={{ marginBottom: 4 }}>
              <Target size={12} />
              Live Predict — {vehicle.name} ({vehicle.id})
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--muted2)' }}>
              Sliders initialize from the selected vehicle. Experiment without modifying saved data, or click Save Sensors explicitly.
            </div>
          </div>
          <span className="badge badge-green">LIVE FLASK ML</span>
        </div>

        {liveError && (
          <div className="error-banner" style={{ marginBottom: 14 }}>
            <AlertCircle size={16} />
            <span>{liveError}</span>
          </div>
        )}
        {saveMessage && (
          <div className="success-banner" style={{ marginBottom: 14 }}>
            <span>✅ {saveMessage}</span>
          </div>
        )}

        <div className="g2">
          {/* Sensor Inputs & Baseline Comparison */}
          <div className="subpanel">
            <div className="subpanel-title">Sensor Input — Original vs Modified</div>

            <div className="slider-row">
              <div className="slider-head">
                <span className="slider-label">🔋 Battery Voltage (V)</span>
                <span className="slider-val">
                  {pVoltage}V <span className="orig-ref">(Orig: {vehicle.battery_voltage}V)</span>
                </span>
              </div>
              <input type="range" min="24" max="450" step="0.5" value={pVoltage} onChange={(e) => setPVoltage(+e.target.value)} />
            </div>

            <div className="slider-row">
              <div className="slider-head">
                <span className="slider-label">🌡 Battery Temperature (°C)</span>
                <span className="slider-val">
                  {pTemp}°C <span className="orig-ref">(Orig: {vehicle.battery_temperature}°C)</span>
                </span>
              </div>
              <input type="range" min="10" max="90" step="0.5" value={pTemp} onChange={(e) => setPTemp(+e.target.value)} />
            </div>

            <div className="slider-row">
              <div className="slider-head">
                <span className="slider-label">🔄 Charge Cycles</span>
                <span className="slider-val">
                  {pCycles} <span className="orig-ref">(Orig: {vehicle.charge_cycles})</span>
                </span>
              </div>
              <input type="range" min="0" max="2000" step="5" value={pCycles} onChange={(e) => setPCycles(+e.target.value)} />
            </div>

            <div className="slider-row">
              <div className="slider-head">
                <span className="slider-label">⚙ Motor Temperature (°C)</span>
                <span className="slider-val">
                  {pMotor}°C <span className="orig-ref">(Orig: {vehicle.motor_temperature}°C)</span>
                </span>
              </div>
              <input type="range" min="20" max="130" step="0.5" value={pMotor} onChange={(e) => setPMotor(+e.target.value)} />
            </div>

            <div className="slider-row">
              <div className="slider-head">
                <span className="slider-label">🛑 Brake Pad Thickness (mm)</span>
                <span className="slider-val">
                  {pBrake}mm <span className="orig-ref">(Orig: {vehicle.brake_pad_thickness ?? 8.5}mm)</span>
                </span>
              </div>
              <input type="range" min="1" max="15" step="0.1" value={pBrake} onChange={(e) => setPBrake(+e.target.value)} />
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-teal btn-sm"
                disabled={liveLoading}
                onClick={() => {
                  playSound('click');
                  runLivePredict();
                }}
              >
                <RefreshCw size={12} className={liveLoading ? 'spin-inline' : ''} />
                {liveLoading ? 'Predicting…' : 'Predict'}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={resetToVehicle}>
                ↺ Reset to Vehicle
              </button>
              {vehicle.source !== 'dataset' && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={saving}
                  onClick={() => {
                    playSound('click');
                    handleSaveSensors();
                  }}
                >
                  <Save size={12} />
                  {saving ? 'Saving…' : 'Save Sensors to Vehicle'}
                </button>
              )}
            </div>
          </div>

          {/* Live ML Response Output */}
          <div className="subpanel">
            <div className="row-sb" style={{ marginBottom: 10 }}>
              <span className="subpanel-title" style={{ marginBottom: 0 }}>
                Backend ML Outputs — Real-Time
              </span>
              {liveLoading && <span style={{ fontSize: '0.68rem', color: 'var(--teal)' }}>Running Flask ML…</span>}
            </div>

            {livePred ? (
              <>
                <div style={{ textAlign: 'center', marginBottom: 16 }}>
                  <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.64rem', color: 'var(--muted)', marginBottom: 4 }}>
                    RANDOM FOREST → HEALTH SCORE
                  </div>
                  <div className="predict-big" style={{ color: hc(activeHealth) }}>
                    {Math.round(activeHealth)}%
                  </div>
                  <div style={{ fontSize: '0.82rem', color: hc(activeHealth), marginTop: 4 }}>
                    ● {hl(activeHealth)} · Risk:{' '}
                    <strong style={{ color: riskColor(activeRisk) }}>{activeRisk}</strong>
                    {baselinePrediction?.prediction?.overall_health !== undefined && (
                      <span style={{ color: 'var(--muted2)', marginLeft: 8, fontSize: '0.75rem' }}>
                        (Baseline: {Math.round(baselinePrediction.prediction.overall_health)}%)
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.62rem', color: 'var(--muted)', marginBottom: 7 }}>
                    XGBOOST → RISK PROBABILITIES
                  </div>
                  <div className="prob-grid-4">
                    {[
                      ['LOW', activeProbs?.low ?? 0, 'var(--green)'],
                      ['MED', activeProbs?.medium ?? 0, 'var(--amber)'],
                      ['HIGH', activeProbs?.high ?? 0, '#f97316'],
                      ['CRIT', activeProbs?.critical ?? 0, 'var(--rose)'],
                    ].map(([lbl, val, col]) => (
                      <div key={lbl} className="prob-mini-box">
                        <div style={{ fontSize: '0.6rem', color: 'var(--muted)', marginBottom: 3 }}>{lbl}</div>
                        <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.96rem', fontWeight: 700, color: col }}>
                          {Number(val).toFixed(1)}%
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid',
                    marginBottom: 10,
                    fontSize: '0.78rem',
                    ...(activeAnomaly
                      ? { background: 'rgba(244,63,94,0.07)', borderColor: 'rgba(244,63,94,0.25)', color: 'var(--rose)' }
                      : { background: 'rgba(16,185,129,0.07)', borderColor: 'rgba(16,185,129,0.25)', color: 'var(--green)' }),
                  }}
                >
                  {activeAnomaly
                    ? `🚨 Isolation Forest: ANOMALY DETECTED (Score: ${livePred.prediction.anomaly_score})`
                    : `✅ Isolation Forest: No anomaly detected (Score: ${livePred.prediction.anomaly_score})`}
                </div>

                <div style={{ fontSize: '0.76rem', color: 'var(--muted2)', lineHeight: 1.6 }}>
                  {livePred.maintenance?.recommendations?.slice(0, 2).map((r, idx) => (
                    <div key={idx}>
                      {r.icon} <strong>{r.component}:</strong> {r.action}
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div style={{ padding: 28, textAlign: 'center', color: 'var(--muted2)', fontSize: '0.84rem' }}>
                Click <strong>Predict</strong> to fetch ML predictions from Flask backend.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ════════════════════════════════════
          BOTTOM HALF: LINKED DRIVING SIMULATOR & SCENARIOS
      ════════════════════════════════════ */}
      <div className="card">
        <div className="row-sb" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div>
            <div className="card-head" style={{ marginBottom: 4 }}>
              <Navigation size={12} />
              Linked Driving Simulator & Scenarios — {vehicle.name} ({vehicle.vehicle_type.toUpperCase()})
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--muted2)' }}>
              Initialized from Live Predict values above. Every simulation tick executes real Flask ML inference (`POST /api/simulate`).
            </div>
          </div>
          <span className="badge badge-amber">SIMULATED ESTIMATE</span>
        </div>

        {simError && (
          <div className="error-banner" style={{ marginBottom: 14 }}>
            <AlertCircle size={16} />
            <span>{simError}</span>
          </div>
        )}

        {/* Road Scene */}
        <div className="road-scene" style={{ marginBottom: 16 }}>
          <div className="road-sky" />
          {stars.map((s, i) => (
            <div
              key={i}
              style={{
                position: 'absolute',
                top: s.top,
                left: s.left,
                width: s.size,
                height: s.size,
                borderRadius: '50%',
                background: '#fff',
                opacity: s.opacity,
              }}
            />
          ))}
          <svg
            style={{ position: 'absolute', bottom: '42%', left: 0, right: 0, width: '100%', height: 60 }}
            viewBox="0 0 1400 60"
            preserveAspectRatio="none"
          >
            <polygon
              points="0,60 120,10 260,40 400,5 560,35 720,8 880,40 1040,6 1200,30 1400,15 1400,60"
              fill="#0a1a0a"
              opacity="0.8"
            />
          </svg>
          <div className="road-ground" />
          <div className="road-tarmac">
            {[0, 0.35, 0.7, 1.05, 1.4, 1.75].map((delay, i) => (
              <div
                key={i}
                className="road-marking"
                style={{
                  animationDelay: `${delay}s`,
                  animationPlayState: simRunning ? 'running' : 'paused',
                  top: '38%',
                }}
              />
            ))}
          </div>
          <div className="road-car" style={{ left: `${carPos}%` }}>
            <div className={carCrash ? 'crash' : ''}>
              <RoadCarSVG color={simHltColor} vehicleType={vehicle.vehicle_type} />
            </div>
          </div>
          <div className="road-hud">
            <div className="road-hud-box">
              <div className="hud-val" style={{ color: displaySpeed > 120 ? '#ef4444' : '#14b8a6' }}>
                {Math.round(displaySpeed)}
              </div>
              <div className="hud-unit">km/h</div>
            </div>
            <div className="road-hud-box">
              <div className="hud-val" style={{ color: simMotColor }}>{Math.round(displayMotTemp)}</div>
              <div className="hud-unit">°C motor</div>
            </div>
            <div className="road-hud-box">
              <div className="hud-val" style={{ color: simBatColor }}>{Math.round(displayBatPct)}</div>
              <div className="hud-unit">% batt</div>
            </div>
            <div className="road-hud-box">
              <div className="hud-val" style={{ color: simHltColor }}>{Math.round(displaySimHealth)}</div>
              <div className="hud-unit">ml health%</div>
            </div>
          </div>
          <div className="scenario-label-badge">
            {vehicle.name.toUpperCase()} · SCENARIO: {currentScenarioObj?.badge || 'READY'} · TICK #{simTick}
          </div>
        </div>

        {/* Scenarios + Live Circular Gauges */}
        <div className="g2">
          <div className="subpanel">
            <div className="subpanel-title">Driving Scenarios (Backend ML Simulated Estimates)</div>
            <div className="scenario-list">
              {scenarios.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  className={`scenario-btn${sc.danger ? ' danger' : ''}${simScenario === sc.id ? ' active' : ''}`}
                  onClick={() => {
                    playSound('click');
                    setSimScenario(sc.id);
                  }}
                >
                  <span>{sc.label}</span>
                  <span style={{ marginLeft: 'auto', fontSize: '0.62rem', opacity: 0.7 }}>{sc.badge}</span>
                </button>
              ))}
            </div>
            {currentScenarioObj && (
              <div className="insight" style={{ marginTop: 10, marginBottom: 12, fontSize: '0.76rem' }}>
                <strong>Scenario Effect:</strong> {currentScenarioObj.description}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-teal btn-sm"
                onClick={() => {
                  playSound('click');
                  if (!simRunning) runSimulationStep();
                  setSimRunning((r) => !r);
                }}
              >
                {simRunning ? <Pause size={13} /> : <Play size={13} />}
                {simRunning ? 'Pause' : 'Start Simulation'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={simLoading}
                onClick={() => {
                  playSound('click');
                  runSimulationStep();
                }}
              >
                Step Once
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={resetSimulator}>
                <RotateCcw size={13} />
                Reset
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  onShowVoiceAlert?.(
                    `Vahan_AIQ voice alert active for ${vehicle.name}. Monitoring simulated backend thresholds.`,
                    false
                  )
                }
              >
                <Volume2 size={13} />
                Test Voice
              </button>
            </div>
          </div>

          <div className="subpanel">
            <div className="subpanel-title">Live Circular Gauges & Baseline Comparison</div>
            <div className="live-gauge-row">
              <LiveGauge value={displaySpeed} max={160} label="Speed" color="#14b8a6" unit="km/h" />
              <LiveGauge value={displayBatPct} max={100} label="Battery" color={simBatColor} unit="%" />
              <LiveGauge value={displayMotTemp} max={130} label="Motor" color={simMotColor} unit="°C" />
              <LiveGauge value={displaySimHealth} max={100} label="ML Health" color={simHltColor} unit="%" />
            </div>

            <div style={{ marginTop: 10 }}>
              <div className="live-bar-row">
                <span className="live-bar-label">🔋 Charge</span>
                <div className="live-bar-track">
                  <div className="live-bar-fill" style={{ width: `${displayBatPct}%`, background: simBatColor }} />
                </div>
                <span className="live-bar-val" style={{ color: simBatColor }}>{Math.round(displayBatPct)}%</span>
              </div>
              <div className="live-bar-row">
                <span className="live-bar-label">⚙ Motor°C</span>
                <div className="live-bar-track">
                  <div className="live-bar-fill" style={{ width: `${motPct}%`, background: simMotColor }} />
                </div>
                <span className="live-bar-val" style={{ color: simMotColor }}>{Math.round(displayMotTemp)}°C</span>
              </div>
              <div className="live-bar-row">
                <span className="live-bar-label">🛑 Brakes</span>
                <div className="live-bar-track">
                  <div className="live-bar-fill" style={{ width: `${displayBrakeHealth}%`, background: simBrkColor }} />
                </div>
                <span className="live-bar-val" style={{ color: simBrkColor }}>{Math.round(displayBrakeHealth)}%</span>
              </div>
              <div className="live-bar-row">
                <span className="live-bar-label">⚡ ML Score</span>
                <div className="live-bar-track">
                  <div className="live-bar-fill" style={{ width: `${displaySimHealth}%`, background: simHltColor }} />
                </div>
                <span className="live-bar-val" style={{ color: simHltColor }}>{Math.round(displaySimHealth)}%</span>
              </div>
            </div>

            {simResult && (
              <div className="sim-compare-box">
                <div style={{ fontSize: '0.68rem', fontFamily: 'JetBrains Mono, monospace', color: 'var(--muted)', marginBottom: 6 }}>
                  ORIGINAL vs SIMULATED PREDICTION
                </div>
                <div className="sim-compare-row">
                  <span>
                    Baseline: <strong style={{ color: hc(simResult.baseline_prediction.overall_health) }}>
                      {simResult.baseline_prediction.overall_health}% ({simResult.baseline_prediction.risk_level})
                    </strong>
                  </span>
                  <ArrowRight size={14} color="var(--muted)" />
                  <span>
                    Simulated: <strong style={{ color: simHltColor }}>
                      {displaySimHealth}% ({simResult.prediction.prediction.risk_level})
                    </strong>
                  </span>
                  <span
                    className={`badge ${simResult.health_delta < 0 ? 'badge-rose' : 'badge-green'}`}
                  >
                    {simResult.health_delta >= 0 ? `+${simResult.health_delta}%` : `${simResult.health_delta}%`}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        <div style={{ marginTop: 16 }} className="subpanel">
          <div className="subpanel-title">
            <TrendingDown size={12} style={{ display: 'inline', marginRight: 6 }} />
            Simulated ML Health Trend ({simData.length} ticks)
          </div>
          {simData.length >= 2 ? (
            <SimChart data={simData} />
          ) : (
            <div style={{ padding: '22px 0', textAlign: 'center', fontSize: '0.78rem', color: 'var(--muted)' }}>
              Click <strong>Start Simulation</strong> or <strong>Step Once</strong> to stream live backend ML predictions.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default UnifiedStudio;
