import React, { useState, useEffect, useMemo } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
} from 'recharts';
import {
  MapPin, DollarSign, Zap, Navigation, Battery, Calculator, AlertTriangle, Award,
  Fuel, Gauge, TrendingUp,
} from 'lucide-react';
import { CHARGING_STATIONS } from '../data/vehicles';
import { hc } from '../utils/helpers';
import { playSound } from '../utils/soundEngine';

const TARIFF_PRESETS = [
  { label: 'Home Solar ₹4/kWh', rate: 4 },
  { label: 'Home Grid ₹8/kWh', rate: 8 },
  { label: 'Public Fast DC ₹18/kWh', rate: 18 },
];

const getDefaultDailyDistance = (v) =>
  v?.vehicle_type === 'truck' ? 80 : 40;

const getDefaultIceMileage = (v) =>
  v?.vehicle_type === 'bike' ? 45 : v?.vehicle_type === 'truck' ? 12 : 15;

const clampNumber = (val, min, max, fallback) => {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
};

const fmtInr = (val) =>
  Math.round(val).toLocaleString('en-IN');

const ChargingAndSavings = ({ vehicle }) => {
  const [selectedStation, setSelectedStation] = useState(null);

  // 4 Required Interactive Slider States
  const [dailyDistance, setDailyDistance] = useState(() => getDefaultDailyDistance(vehicle));
  const [fuelPrice, setFuelPrice] = useState(105);
  const [iceMileage, setIceMileage] = useState(() => getDefaultIceMileage(vehicle));
  const [electricityRate, setElectricityRate] = useState(8);

  // Reset vehicle-appropriate defaults when selected vehicle changes
  useEffect(() => {
    setDailyDistance(getDefaultDailyDistance(vehicle));
    setIceMileage(getDefaultIceMileage(vehicle));
  }, [vehicle?.id, vehicle?.vehicle_type]); // eslint-disable-line react-hooks/exhaustive-deps

  // Read-only Selected EV Specs derived directly from active vehicle state (cv)
  const evSpecs = useMemo(() => {
    const rawCap = Number(vehicle?.batteryCapacity);
    const rawRange = Number(vehicle?.range);
    const hasCap = Number.isFinite(rawCap) && rawCap > 0;
    const hasRange = Number.isFinite(rawRange) && rawRange > 0;
    const batteryCapacityKwh = hasCap ? rawCap : 40;
    const totalRangeKm = hasRange ? rawRange : 300;
    const usesAssumedSpec = !hasCap || !hasRange;

    // Prioritize explicit real-world consumption or efficiency if provided, else capacity / range
    const rawConsumption = Number(vehicle?.energy_consumption_kwh_per_km);
    const rawEfficiency = Number(vehicle?.efficiency_km_per_kwh);

    let energyConsumptionKwhPerKm;
    let evEfficiencyKmPerKwh;

    if (Number.isFinite(rawConsumption) && rawConsumption > 0) {
      energyConsumptionKwhPerKm = rawConsumption;
      evEfficiencyKmPerKwh = 1 / rawConsumption;
    } else if (Number.isFinite(rawEfficiency) && rawEfficiency > 0) {
      evEfficiencyKmPerKwh = rawEfficiency;
      energyConsumptionKwhPerKm = 1 / rawEfficiency;
    } else {
      energyConsumptionKwhPerKm = batteryCapacityKwh / totalRangeKm;
      evEfficiencyKmPerKwh = totalRangeKm / batteryCapacityKwh;
    }

    return {
      batteryCapacityKwh,
      totalRangeKm,
      energyConsumptionKwhPerKm,
      evEfficiencyKmPerKwh,
      whPerKm: Math.round(energyConsumptionKwhPerKm * 1000),
      usesAssumedSpec,
    };
  }, [vehicle]);

  // Live Derived Calculations (update immediately on every slider change)
  const calc = useMemo(() => {
    const safeDailyKm = Math.max(0, Number(dailyDistance) || 0);
    const safeFuelPrice = Math.max(0, Number(fuelPrice) || 0);
    const safeIceMileage = Math.max(0.5, Number(iceMileage) || 15);
    const safeElecRate = Math.max(0, Number(electricityRate) || 0);

    const monthlyKm = safeDailyKm * 30;
    const annualKm = safeDailyKm * 365;

    const dailyPetrolLitres = safeDailyKm / safeIceMileage;
    const dailyPetrolExpense = dailyPetrolLitres * safeFuelPrice;
    const petrolFuelNeededLitres = monthlyKm / safeIceMileage;
    const monthlyPetrolExpense = petrolFuelNeededLitres * safeFuelPrice;

    const dailyEvKwh = safeDailyKm * evSpecs.energyConsumptionKwhPerKm;
    const dailyEvExpense = dailyEvKwh * safeElecRate;
    const evEnergyNeededKwh = monthlyKm * evSpecs.energyConsumptionKwhPerKm;
    const monthlyEvChargingExpense = evEnergyNeededKwh * safeElecRate;

    const monthlyNetSavings = monthlyPetrolExpense - monthlyEvChargingExpense;
    const savingsPercentage =
      monthlyPetrolExpense > 0
        ? (monthlyNetSavings / monthlyPetrolExpense) * 100
        : 0;
    const annualNetSavings = monthlyNetSavings * 12;
    const fiveYearSavings = annualNetSavings * 5;

    const fullChargeCost = evSpecs.batteryCapacityKwh * safeElecRate;
    const evCostPerKm = evSpecs.energyConsumptionKwhPerKm * safeElecRate;
    const petrolCostPerKm = safeFuelPrice / safeIceMileage;
    const monthlyChargesRequired =
      evSpecs.totalRangeKm > 0 ? monthlyKm / evSpecs.totalRangeKm : 0;
    const monthlyCo2SavedKg = petrolFuelNeededLitres * 2.31;

    const maxBar = Math.max(monthlyPetrolExpense, monthlyEvChargingExpense, 1);

    return {
      safeDailyKm,
      monthlyKm,
      annualKm,
      dailyPetrolExpense,
      dailyEvExpense,
      petrolFuelNeededLitres,
      monthlyPetrolExpense,
      evEnergyNeededKwh,
      monthlyEvChargingExpense,
      monthlyNetSavings,
      savingsPercentage,
      annualNetSavings,
      fiveYearSavings,
      fullChargeCost,
      evCostPerKm,
      petrolCostPerKm,
      monthlyChargesRequired,
      monthlyCo2SavedKg,
      evCostsMore: monthlyEvChargingExpense > monthlyPetrolExpense,
      petrolBarPct: (monthlyPetrolExpense / maxBar) * 100,
      evBarPct: (monthlyEvChargingExpense / maxBar) * 100,
    };
  }, [dailyDistance, fuelPrice, iceMileage, electricityRate, evSpecs]);

  // Dynamic Charging Status Calculations from selected vehicle
  const chargePct = Number(vehicle.currentCharge ?? 75);
  const packKwh = evSpecs.batteryCapacityKwh;
  const fullRangeKm = evSpecs.totalRangeKm;
  const remainingRangeKm = Math.round(fullRangeKm * (chargePct / 100));
  const energyNeededKwh = Math.max(
    0,
    Math.round(((100 - chargePct) / 100) * packKwh * 100) / 100
  );
  const activePowerKw = selectedStation
    ? selectedStation.powerKw
    : Number(vehicle.charger_power_kw ?? 7.2);
  const estChargeHours = activePowerKw > 0 ? energyNeededKwh / activePowerKw : 0;
  const estChargeLabel =
    estChargeHours <= 0
      ? 'Full (0 mins)'
      : estChargeHours < 1
        ? `${Math.round(estChargeHours * 60)} mins`
        : `${estChargeHours.toFixed(1)} hrs`;
  const estSessionCost = selectedStation
    ? Math.round(energyNeededKwh * selectedStation.price)
    : Math.round(energyNeededKwh * electricityRate);
  const chargingStatusText =
    chargePct >= 85
      ? 'Optimal — Ready'
      : chargePct >= 35
        ? 'Charging Optional'
        : 'Charging Recommended';

  const chartData = [
    {
      name: 'Petrol Vehicle',
      cost: Math.round(calc.monthlyPetrolExpense),
      fill: '#f43f5e',
    },
    {
      name: vehicle.name.split(' ').slice(0, 2).join(' '),
      cost: Math.round(calc.monthlyEvChargingExpense),
      fill: '#14b8a6',
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* TOP: Live Charging Status + Station Selector */}
      <div className="g2-1">
        <div className="card">
          <div className="card-head">
            <MapPin size={12} />
            Charging Stations — Click to Estimate {vehicle.name} Charge Time
          </div>
          {CHARGING_STATIONS.map((s) => {
            const isSelected = selectedStation?.id === s.id;
            const stTime = energyNeededKwh / s.powerKw;
            const stTimeLbl =
              stTime < 1 ? `${Math.round(stTime * 60)}m` : `${stTime.toFixed(1)}h`;
            return (
              <div
                key={s.id}
                className={`station ${isSelected ? 'selected-station' : ''}`}
                onClick={() => {
                  playSound('click');
                  setSelectedStation(isSelected ? null : s);
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    marginBottom: 10,
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: 3 }}>
                      {s.name}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        gap: 14,
                        fontSize: '0.78rem',
                        color: 'var(--muted)',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <MapPin size={11} />
                        {s.distance} km
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <DollarSign size={11} />₹{s.price}/kWh
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Zap size={11} />
                        {s.powerKw} kW (~{stTimeLbl} to 100%)
                      </span>
                    </div>
                  </div>
                  <span
                    className="spd-badge"
                    style={{
                      background:
                        s.speed === 'DC Ultra'
                          ? 'rgba(99,102,241,0.15)'
                          : s.speed === 'DC Fast'
                            ? 'rgba(20,184,166,0.12)'
                            : 'rgba(245,158,11,0.12)',
                      color:
                        s.speed === 'DC Ultra'
                          ? 'var(--indigo)'
                          : s.speed === 'DC Fast'
                            ? 'var(--teal)'
                            : 'var(--amber)',
                      border: '1px solid var(--border2)',
                    }}
                  >
                    {s.speed}
                  </span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ display: 'flex', gap: 3 }}>
                      {Array.from({ length: s.total }, (_, i) => (
                        <div
                          key={i}
                          className="avail-pip"
                          style={{
                            background: i < s.available ? 'var(--green)' : 'var(--border)',
                            boxShadow: i < s.available ? '0 0 5px var(--green)' : 'none',
                          }}
                        />
                      ))}
                    </div>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        color: 'var(--muted)',
                        fontFamily: 'JetBrains Mono, monospace',
                      }}
                    >
                      {s.available}/{s.total}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`btn btn-sm ${isSelected ? 'btn-teal' : 'btn-ghost'}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      playSound('click');
                      setSelectedStation(isSelected ? null : s);
                    }}
                  >
                    <Navigation size={12} />
                    {isSelected ? 'Selected' : 'Select Charger'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="col">
          <div className="card">
            <div className="card-head">
              <Battery size={12} />
              Live Vehicle Charge Telemetry — {vehicle.name}
            </div>
            <div style={{ marginBottom: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                  Current Battery Level
                </span>
                <span
                  style={{
                    fontFamily: 'JetBrains Mono, monospace',
                    fontSize: '0.85rem',
                    color: hc(chargePct),
                    fontWeight: 700,
                  }}
                >
                  {chargePct}% ({chargingStatusText})
                </span>
              </div>
              <div className="charge-track">
                <div className="charge-fill" style={{ width: `${chargePct}%` }} />
              </div>
            </div>
            {[
              ['Battery Pack Capacity', `${packKwh} kWh`],
              ['Estimated Range Remaining', `${remainingRangeKm} / ${fullRangeKm} km`],
              ['Energy Needed (to 100%)', `${energyNeededKwh} kWh`],
              [
                'Active Charger Power',
                `${activePowerKw} kW (${selectedStation ? selectedStation.speed : 'Onboard AC'})`,
              ],
              ['Est. Charge Time Required', estChargeLabel],
              ['Est. Top-up Energy Cost', `₹${estSessionCost}`],
              ['Charge Cycles Logged', `${vehicle.charge_cycles}x`],
            ].map(([k, v]) => (
              <div
                key={k}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '8px 0',
                  borderBottom: '1px solid var(--border)',
                  gap: 10,
                }}
              >
                <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>{k}</span>
                <span
                  style={{
                    fontFamily: 'JetBrains Mono, monospace',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    textAlign: 'right',
                  }}
                >
                  {v}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* BOTTOM: Slider-Based Monthly EV Savings & Expense Calculator */}
      <div className="card">
        <div className="row-sb" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
          <div>
            <div className="card-head" style={{ marginBottom: 4 }}>
              <Calculator size={12} />
              Interactive Monthly EV Savings & Expense Calculator
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--muted2)' }}>
              Adjust sliders to compare real-time running costs of <strong>{vehicle.name}</strong> against a conventional fuel vehicle (30 days/month).
            </div>
          </div>
          <span className="badge badge-teal">LIVE REACTIVE ESTIMATE</span>
        </div>

        {/* Selected Vehicle Efficiency Read-Only Strip */}
        <div className="ev-spec-strip">
          <div className="ev-spec-cell">
            <span className="ev-spec-k">Selected EV ({vehicle.vehicle_type?.toUpperCase()})</span>
            <span className="ev-spec-v" style={{ color: 'var(--teal)' }}>{vehicle.name}</span>
          </div>
          <div className="ev-spec-cell">
            <span className="ev-spec-k">Battery Pack / Full Range</span>
            <span className="ev-spec-v">
              {evSpecs.batteryCapacityKwh} kWh · {evSpecs.totalRangeKm} km
            </span>
          </div>
          <div className="ev-spec-cell">
            <span className="ev-spec-k">EV Efficiency & Consumption</span>
            <span className="ev-spec-v">
              {evSpecs.evEfficiencyKmPerKwh.toFixed(2)} km/kWh ({evSpecs.energyConsumptionKwhPerKm.toFixed(3)} kWh/km · {evSpecs.whPerKm} Wh/km)
            </span>
          </div>
          <div className="ev-spec-cell">
            <span className="ev-spec-k">Full-Charge Cost & Cost/km</span>
            <span className="ev-spec-v" style={{ color: 'var(--green)' }}>
              ₹{Math.round(calc.fullChargeCost)} / charge · ₹{calc.evCostPerKm.toFixed(2)}/km
            </span>
          </div>
        </div>

        {evSpecs.usesAssumedSpec && (
          <div className="warning-banner" style={{ marginBottom: 14 }}>
            <AlertTriangle size={15} />
            <span>
              <strong>Assumed EV Spec:</strong> Selected record is missing battery capacity or full range, so default pack/range assumptions are used.
            </span>
          </div>
        )}

        <div className="g2">
          {/* LEFT: 4 Interactive Range Sliders */}
          <div className="subpanel">
            <div className="subpanel-title">Adjust Travel, Fuel & Electricity Sliders</div>

            {/* 1. Daily Travel Distance */}
            <div className="calc-slider-group">
              <div className="calc-slider-header">
                <span className="calc-slider-label">1. Daily Travel Distance</span>
                <div className="calc-value-controls">
                  <input
                    type="number"
                    min="5"
                    max="300"
                    step="1"
                    className="calc-num-input"
                    aria-label="Daily Travel Distance (km/day)"
                    value={dailyDistance}
                    onChange={(e) =>
                      setDailyDistance(clampNumber(e.target.value, 0, 300, 0))
                    }
                  />
                  <span className="calc-value-pill">{calc.safeDailyKm} km/day</span>
                </div>
              </div>
              <input
                type="range"
                min="5"
                max="300"
                step="1"
                value={clampNumber(dailyDistance, 5, 300, 40)}
                onChange={(e) => setDailyDistance(Number(e.target.value))}
              />
              <div className="calc-range-limits">
                <span>5 km/day</span>
                <span>Monthly: {calc.monthlyKm.toLocaleString('en-IN')} km · Annual: {calc.annualKm.toLocaleString('en-IN')} km</span>
                <span>300 km/day</span>
              </div>
            </div>

            {/* 2. Fuel Price in User's Region */}
            <div className="calc-slider-group">
              <div className="calc-slider-header">
                <span className="calc-slider-label">
                  2. What is the approximate fuel price in your region?
                </span>
                <div className="calc-value-controls">
                  <input
                    type="number"
                    min="70"
                    max="150"
                    step="0.5"
                    className="calc-num-input"
                    aria-label="Fuel Price (₹/litre)"
                    value={fuelPrice}
                    onChange={(e) =>
                      setFuelPrice(clampNumber(e.target.value, 0, 200, 0))
                    }
                  />
                  <span className="calc-value-pill">₹{fuelPrice}/litre</span>
                </div>
              </div>
              <input
                type="range"
                min="70"
                max="150"
                step="0.5"
                value={clampNumber(fuelPrice, 70, 150, 105)}
                onChange={(e) => setFuelPrice(Number(e.target.value))}
              />
              <div className="calc-range-limits">
                <span>₹70/L</span>
                <span>Regional petrol/diesel rate</span>
                <span>₹150/L</span>
              </div>
            </div>

            {/* 3. Conventional Vehicle Mileage */}
            <div className="calc-slider-group">
              <div className="calc-slider-header">
                <span className="calc-slider-label">
                  3. What is the real-world mileage of your selected conventional vehicle?
                </span>
                <div className="calc-value-controls">
                  <input
                    type="number"
                    min="5"
                    max="65"
                    step="0.5"
                    className="calc-num-input"
                    aria-label="Conventional Vehicle Mileage (km/litre)"
                    value={iceMileage}
                    onChange={(e) =>
                      setIceMileage(clampNumber(e.target.value, 0.5, 100, 15))
                    }
                  />
                  <span className="calc-value-pill">{iceMileage} km/l</span>
                </div>
              </div>
              <input
                type="range"
                min="5"
                max="65"
                step="0.5"
                value={clampNumber(iceMileage, 5, 65, 15)}
                onChange={(e) => setIceMileage(Number(e.target.value))}
              />
              <div className="calc-range-limits">
                <span>5 km/l</span>
                <span>ICE cost/km: ₹{calc.petrolCostPerKm.toFixed(2)}/km</span>
                <span>65 km/l</span>
              </div>
            </div>

            {/* 4. Electricity Rate */}
            <div className="calc-slider-group" style={{ marginBottom: 0 }}>
              <div className="calc-slider-header">
                <span className="calc-slider-label">4. Electricity cost in your region</span>
                <div className="calc-value-controls">
                  <input
                    type="number"
                    min="3"
                    max="25"
                    step="0.5"
                    className="calc-num-input"
                    aria-label="Electricity Cost (₹/kWh)"
                    value={electricityRate}
                    onChange={(e) =>
                      setElectricityRate(clampNumber(e.target.value, 0, 50, 0))
                    }
                  />
                  <span className="calc-value-pill">₹{electricityRate}/kWh</span>
                </div>
              </div>
              <input
                type="range"
                min="3"
                max="25"
                step="0.5"
                value={clampNumber(electricityRate, 3, 25, 8)}
                onChange={(e) => setElectricityRate(Number(e.target.value))}
              />
              <div className="calc-range-limits">
                <span>₹3/kWh</span>
                <span>EV cost/km: ₹{calc.evCostPerKm.toFixed(2)}/km</span>
                <span>₹25/kWh</span>
              </div>
              <div className="tariff-presets">
                {TARIFF_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className={`tariff-preset-btn ${electricityRate === p.rate ? 'on' : ''}`}
                    onClick={() => {
                      playSound('click');
                      setElectricityRate(p.rate);
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* RIGHT: Live Results, Comparison Bars & Chart */}
          <div className="subpanel">
            <div className="row-sb" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
              <span className="subpanel-title" style={{ marginBottom: 0 }}>
                Live Fuel vs EV Expense Breakdown
              </span>
              <span
                className={`badge ${calc.evCostsMore ? 'badge-rose' : 'badge-green'}`}
              >
                {calc.savingsPercentage >= 0 ? '' : ''}
                {calc.savingsPercentage.toFixed(1)}% {calc.evCostsMore ? 'Cost Increase' : 'Monthly Savings'}
              </span>
            </div>

            {calc.evCostsMore && (
              <div className="warning-banner" style={{ marginBottom: 12 }}>
                <AlertTriangle size={15} />
                <span>
                  <strong>Higher EV Charging Cost:</strong> At ₹{electricityRate}/kWh, EV charging costs ₹{fmtInr(Math.abs(calc.monthlyNetSavings))}/month more than fuel.
                </span>
              </div>
            )}

            {/* Animated Comparison Bars */}
            <div className="comparison-bars">
              <div className="comp-bar-row">
                <div className="comp-bar-meta">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--rose)' }}>
                    <Fuel size={13} /> Monthly Fuel Expense ({calc.petrolFuelNeededLitres.toFixed(1)} L)
                  </span>
                  <span style={{ fontFamily: 'JetBrains Mono, monospace', color: 'var(--rose)' }}>
                    ₹{fmtInr(calc.monthlyPetrolExpense)} / mo · ₹{fmtInr(calc.dailyPetrolExpense)}/day
                  </span>
                </div>
                <div className="comp-bar-track">
                  <div
                    className="comp-bar-fill"
                    style={{ width: `${calc.petrolBarPct}%`, background: 'var(--rose)' }}
                  />
                </div>
              </div>

              <div className="comp-bar-row">
                <div className="comp-bar-meta">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--teal)' }}>
                    <Zap size={13} /> Monthly EV Charging ({calc.evEnergyNeededKwh.toFixed(1)} kWh)
                  </span>
                  <span style={{ fontFamily: 'JetBrains Mono, monospace', color: 'var(--teal)' }}>
                    ₹{fmtInr(calc.monthlyEvChargingExpense)} / mo · ₹{fmtInr(calc.dailyEvExpense)}/day
                  </span>
                </div>
                <div className="comp-bar-track">
                  <div
                    className="comp-bar-fill"
                    style={{ width: `${calc.evBarPct}%`, background: 'var(--teal)' }}
                  />
                </div>
              </div>
            </div>

            {/* Key Savings KPI Grid */}
            <div className="savings-kpi-grid">
              <div className="savings-box">
                <div className="savings-lbl">Net Monthly Savings</div>
                <div
                  className="savings-num"
                  style={{ color: calc.monthlyNetSavings >= 0 ? 'var(--green)' : 'var(--rose)' }}
                >
                  {calc.monthlyNetSavings >= 0 ? '' : '-'}₹{fmtInr(Math.abs(calc.monthlyNetSavings))}
                </div>
                <div className="savings-sub">
                  Daily diff: {calc.monthlyNetSavings >= 0 ? '' : '-'}₹{fmtInr(Math.abs(calc.dailyPetrolExpense - calc.dailyEvExpense))}/day
                </div>
              </div>

              <div className="savings-box">
                <div className="savings-lbl">Annual Savings (12 Mo)</div>
                <div
                  className="savings-num"
                  style={{ color: calc.annualNetSavings >= 0 ? 'var(--green)' : 'var(--rose)' }}
                >
                  {calc.annualNetSavings >= 0 ? '' : '-'}₹{fmtInr(Math.abs(calc.annualNetSavings))}
                </div>
                <div className="savings-sub">
                  5-Yr projection: {calc.fiveYearSavings >= 0 ? '' : '-'}₹{fmtInr(Math.abs(calc.fiveYearSavings))}
                </div>
              </div>

              <div className="savings-box">
                <div className="savings-lbl">Monthly Full Charges</div>
                <div className="savings-num" style={{ color: 'var(--indigo)' }}>
                  {calc.monthlyChargesRequired.toFixed(1)}x
                </div>
                <div className="savings-sub">
                  {calc.monthlyKm.toLocaleString('en-IN')} km ÷ {evSpecs.totalRangeKm} km range
                </div>
              </div>

              <div className="savings-box">
                <div className="savings-lbl">Est. CO₂ Reduction</div>
                <div className="savings-num" style={{ color: 'var(--green)' }}>
                  {calc.monthlyCo2SavedKg.toFixed(1)} kg
                </div>
                <div className="savings-sub">
                  Tailpipe fuel CO₂ avoided ({calc.petrolFuelNeededLitres.toFixed(1)}L × 2.31)
                </div>
              </div>
            </div>

            {/* Recharts Expense Comparison Chart */}
            <div
              style={{
                marginTop: 12,
                background: 'var(--ink2)',
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: '12px 12px 4px',
              }}
            >
              <div
                style={{
                  fontSize: '0.64rem',
                  fontFamily: 'JetBrains Mono, monospace',
                  color: 'var(--muted)',
                  marginBottom: 8,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  textTransform: 'uppercase',
                }}
              >
                <TrendingUp size={12} color="var(--teal)" />
                Monthly Expense Comparison (₹)
              </div>
              <ResponsiveContainer width="100%" height={145}>
                <BarChart data={chartData} barSize={46}>
                  <CartesianGrid strokeDasharray="2 4" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip
                    formatter={(value) => [`₹${Number(value).toLocaleString('en-IN')}`, 'Monthly Expense']}
                    contentStyle={{
                      background: 'var(--ink2)',
                      border: '1px solid var(--border)',
                      borderRadius: '8px',
                    }}
                  />
                  <Bar dataKey="cost" radius={[6, 6, 0, 0]}>
                    {chartData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="eco-panel" style={{ marginTop: 12, padding: 12 }}>
              <div className="row-sb" style={{ flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: '0.76rem', color: 'var(--green)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Award size={14} />
                  {vehicle.name} saves <strong>{calc.savingsPercentage.toFixed(1)}%</strong> vs {iceMileage} km/l fuel vehicle
                </span>
                <span style={{ fontSize: '0.68rem', color: 'var(--muted2)', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Gauge size={12} /> Estimated figures — not guaranteed savings
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChargingAndSavings;
