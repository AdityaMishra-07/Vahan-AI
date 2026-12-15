import React, { useState } from 'react';
import { X, PlusCircle, AlertCircle, ChevronDown, ChevronUp } from 'lucide-react';
import { addVehicle } from '../services/evApi';
import { playSound } from '../utils/soundEngine';

const INITIAL_FORM = {
  vehicle_id: '',
  name: '',
  vehicle_type: 'car',
  brand: '',
  year: '',
  batteryCapacity: '',
  range: '',
  currentCharge: '',
  efficiency_km_per_kwh: '',
  mileage: '',
  charge_cycles: '',
  ambient_temperature: '',
  daily_distance: '',
  battery_voltage: '',
  battery_temperature: '',
  battery_current: '',
  battery_health: '',
  motor_temperature: '',
  motor_rpm: '',
  motor_efficiency: '',
  motor_health: '',
  brake_temperature: '',
  brake_pad_thickness: '',
  brake_pressure: '',
  brake_health: '',
  // Optional historical / date fields (empty unless supplied by user)
  day_of_year: '',
  month: '',
  days_since_start: '',
  battery_health_rolling_7d: '',
  battery_health_rolling_30d: '',
  motor_health_rolling_7d: '',
  motor_health_rolling_30d: '',
  brake_health_rolling_7d: '',
  brake_health_rolling_30d: '',
  battery_degradation_rate: '',
  motor_degradation_rate: '',
};

const REQUIRED_FIELDS = [
  ['vehicle_id', 'Vehicle ID *', 'text', 'e.g. EV_CUSTOM_01'],
  ['name', 'Vehicle Name *', 'text', 'e.g. Tata Punch EV LR'],
  ['mileage', 'Mileage (km) *', 'number', '0 - 2000000'],
  ['charge_cycles', 'Charge Cycles *', 'number', '0 - 20000'],
  ['ambient_temperature', 'Ambient Temp (°C) *', 'number', '-40 to 70'],
  ['daily_distance', 'Daily Distance (km) *', 'number', '0 - 2000'],
  ['battery_voltage', 'Battery Voltage (V) *', 'number', '12 - 1000'],
  ['battery_temperature', 'Battery Temp (°C) *', 'number', '-30 to 100'],
  ['battery_current', 'Battery Current (A) *', 'number', '0 - 1000'],
  ['battery_health', 'Battery Health (%) *', 'number', '0 - 100'],
  ['motor_temperature', 'Motor Temp (°C) *', 'number', '-20 to 200'],
  ['motor_rpm', 'Motor RPM *', 'number', '0 - 25000'],
  ['motor_efficiency', 'Motor Efficiency (%) *', 'number', '1 - 100'],
  ['motor_health', 'Motor Health (%) *', 'number', '0 - 100'],
  ['brake_temperature', 'Brake Temp (°C) *', 'number', '-20 to 300'],
  ['brake_pad_thickness', 'Brake Pad Thickness (mm) *', 'number', '0.1 - 30'],
  ['brake_pressure', 'Brake Pressure (bar/PSI) *', 'number', '0 - 250'],
  ['brake_health', 'Brake Health (%) *', 'number', '0 - 100'],
];

const OPTIONAL_SPECS = [
  ['brand', 'Brand (Optional)', 'text', 'e.g. Tata Motors'],
  ['year', 'Model Year (Optional)', 'number', 'e.g. 2025'],
  ['batteryCapacity', 'Battery Capacity kWh (Optional)', 'number', 'e.g. 40.5'],
  ['range', 'Full Range km (Optional)', 'number', 'e.g. 420'],
  ['currentCharge', 'Current Charge % (Optional)', 'number', '0 - 100'],
  ['efficiency_km_per_kwh', 'EV Efficiency km/kWh (Optional)', 'number', 'e.g. 8.5'],
];

const OPTIONAL_HISTORY = [
  ['day_of_year', 'Day of Year (1-366)', 'number', 'Defaults to today'],
  ['month', 'Month (1-12)', 'number', 'Defaults to current month'],
  ['days_since_start', 'Days Since Start', 'number', 'Defaults to 0 (new entry)'],
  ['battery_health_rolling_7d', 'Battery Health 7d Avg (%)', 'number', 'Only if historical data exists'],
  ['battery_health_rolling_30d', 'Battery Health 30d Avg (%)', 'number', 'Only if historical data exists'],
  ['motor_health_rolling_7d', 'Motor Health 7d Avg (%)', 'number', 'Only if historical data exists'],
  ['motor_health_rolling_30d', 'Motor Health 30d Avg (%)', 'number', 'Only if historical data exists'],
  ['brake_health_rolling_7d', 'Brake Health 7d Avg (%)', 'number', 'Only if historical data exists'],
  ['brake_health_rolling_30d', 'Brake Health 30d Avg (%)', 'number', 'Only if historical data exists'],
  ['battery_degradation_rate', 'Battery Degradation Rate (%/day)', 'number', 'e.g. -0.04'],
  ['motor_degradation_rate', 'Motor Degradation Rate (%/day)', 'number', 'e.g. -0.02'],
];

const AddVehicleModal = ({ open, onClose, onCreated }) => {
  const [form, setForm] = useState(INITIAL_FORM);
  const [showOptional, setShowOptional] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  if (!open) return null;

  const updateField = (key, val) => {
    setForm((prev) => ({ ...prev, [key]: val }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const validateClient = () => {
    const errs = {};
    if (!/^[A-Za-z0-9_-]{3,40}$/.test(form.vehicle_id.trim())) {
      errs.vehicle_id = 'Required: 3-40 letters, digits, _ or -';
    }
    if (!form.name.trim()) {
      errs.name = 'Vehicle Name is required.';
    }
    REQUIRED_FIELDS.forEach(([key, label, type]) => {
      if (type === 'number') {
        if (form[key] === '' || Number.isNaN(Number(form[key]))) {
          errs[key] = `${label.replace(' *', '')} is required.`;
        }
      }
    });
    return errs;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const clientErrs = validateClient();
    if (Object.keys(clientErrs).length > 0) {
      setFieldErrors(clientErrs);
      setError('Please fill in all required sensor and vehicle fields with valid values.');
      return;
    }

    const payload = {
      vehicle_id: form.vehicle_id.trim(),
      name: form.name.trim(),
      vehicle_type: form.vehicle_type,
    };

    Object.entries(form).forEach(([key, val]) => {
      if (['vehicle_id', 'name', 'vehicle_type'].includes(key)) return;
      if (val === '' || val === null || val === undefined) return;
      payload[key] = ['brand'].includes(key) ? String(val).trim() : Number(val);
    });

    setSubmitting(true);
    try {
      const res = await addVehicle(payload);
      if (res?.success) {
        playSound('success');
        setForm(INITIAL_FORM);
        setFieldErrors({});
        onCreated(res);
        onClose();
      }
    } catch (err) {
      const data = err?.response?.data;
      setError(data?.error || err.message || 'Failed to save new vehicle to backend.');
      if (data?.field_errors) {
        setFieldErrors(data.field_errors);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Add New Vehicle">
      <div className="modal-card">
        <div className="modal-hdr">
          <div>
            <div className="card-head" style={{ marginBottom: 4 }}>
              <PlusCircle size={13} />
              Add New Vehicle — Manual Sensor Entry
            </div>
            <div style={{ fontSize: '0.76rem', color: 'var(--muted2)' }}>
              Enter real observed or manual EV telemetry. Required sensor fields are never auto-fabricated.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              playSound('click');
              onClose();
            }}
            aria-label="Close modal"
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          {error && (
            <div className="error-banner" style={{ marginBottom: 14 }}>
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          <div className="form-section-title">Required Vehicle & Core Sensor Inputs</div>
          <div className="form-grid">
            <div className="form-field">
              <label>Vehicle Type *</label>
              <select
                value={form.vehicle_type}
                onChange={(e) => updateField('vehicle_type', e.target.value)}
                className="form-input"
              >
                <option value="car">Car</option>
                <option value="bike">Bike</option>
                <option value="truck">Truck</option>
              </select>
            </div>

            {REQUIRED_FIELDS.map(([key, label, type, placeholder]) => (
              <div key={key} className="form-field">
                <label>{label}</label>
                <input
                  type={type}
                  step="any"
                  value={form[key]}
                  onChange={(e) => updateField(key, e.target.value)}
                  placeholder={placeholder}
                  className={`form-input ${fieldErrors[key] ? 'invalid' : ''}`}
                />
                {fieldErrors[key] && <span className="field-err">{fieldErrors[key]}</span>}
              </div>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ marginTop: 16 }}
            onClick={() => setShowOptional((s) => !s)}
          >
            {showOptional ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            {showOptional
              ? 'Hide Optional Specs & Historical Features'
              : 'Show Optional Specs & Historical / Rolling Features'}
          </button>

          {showOptional && (
            <>
              <div className="form-section-title" style={{ marginTop: 16 }}>
                Optional Vehicle Specs
              </div>
              <div className="form-grid">
                {OPTIONAL_SPECS.map(([key, label, type, placeholder]) => (
                  <div key={key} className="form-field">
                    <label>{label}</label>
                    <input
                      type={type}
                      step="any"
                      value={form[key]}
                      onChange={(e) => updateField(key, e.target.value)}
                      placeholder={placeholder}
                      className={`form-input ${fieldErrors[key] ? 'invalid' : ''}`}
                    />
                    {fieldErrors[key] && <span className="field-err">{fieldErrors[key]}</span>}
                  </div>
                ))}
              </div>

              <div className="form-section-title" style={{ marginTop: 16 }}>
                Optional Historical & Rolling Averages (Leave blank for single-snapshot baseline)
              </div>
              <div className="form-grid">
                {OPTIONAL_HISTORY.map(([key, label, type, placeholder]) => (
                  <div key={key} className="form-field">
                    <label>{label}</label>
                    <input
                      type={type}
                      step="any"
                      value={form[key]}
                      onChange={(e) => updateField(key, e.target.value)}
                      placeholder={placeholder}
                      className={`form-input ${fieldErrors[key] ? 'invalid' : ''}`}
                    />
                    {fieldErrors[key] && <span className="field-err">{fieldErrors[key]}</span>}
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="modal-foot">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-teal" disabled={submitting}>
              {submitting ? 'Saving & Running ML…' : 'Save Vehicle & Predict Health'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AddVehicleModal;
