"""
EVHealthAI - Flask API Backend
Serves ML models, vehicle catalog/persistence, random dataset vehicles,
interactive Plotly HTML visualizations, scenario simulations, and savings estimates.
"""

from datetime import datetime
import json
import os
import re
import threading
import warnings

from flask import Flask, Response, jsonify, request, send_from_directory
from flask_cors import CORS
import joblib
import numpy as np
import pandas as pd
import plotly.offline as plotly_offline
from tensorflow import keras

from predict_and_visualize import (
    DATA_PATH,
    MODELS_DIR,
    VISUALIZATION_FILES,
    VISUALIZATIONS_DIR,
    EVHealthDashboard,
    engineer_dataset_features,
    sanitize_vehicle_id,
)

warnings.filterwarnings('ignore')

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
VEHICLES_STORE_PATH = os.path.join(BASE_DIR, 'data', 'vehicles_store.json')

app = Flask(__name__)
CORS(app)

# Global state
models = {}
scalers = {}
encoders = {}
feature_names = []
metrics_data = {}
dataset_df = None
dataset_vehicle_ids = []
viz_dashboard = None
store_lock = threading.Lock()

ALLOWED_VIZ_FILENAMES = {item['filename'] for item in VISUALIZATION_FILES}

DRIVING_SCENARIOS = {
    'normal': {
        'id': 'normal',
        'label': 'Normal City Driving',
        'badge': 'NORMAL CITY',
        'description': 'Moderate urban speed (35-55 km/h) with balanced motor load and regenerative braking.',
        'speed_range': [35, 55],
        'deltas': {
            'daily_distance': 45,
            'ambient_temperature_offset': 0,
            'battery_temperature_offset': 2,
            'motor_temperature_offset': 4,
            'motor_rpm_factor': 1.0,
            'battery_current': 42,
            'brake_temperature_offset': 3,
            'brake_pressure': 35,
            'battery_health_offset': -0.5,
            'motor_health_offset': -0.3,
            'brake_health_offset': -0.4,
            'voltage_drop': 2,
        },
        'is_accident': False,
        'danger': False,
    },
    'highway': {
        'id': 'highway',
        'label': 'Highway Speed',
        'badge': 'HIGHWAY',
        'description': 'Sustained cruising speed (95-120 km/h) with steady discharge current and higher RPM.',
        'speed_range': [95, 120],
        'deltas': {
            'daily_distance': 160,
            'ambient_temperature_offset': 2,
            'battery_temperature_offset': 5,
            'motor_temperature_offset': 9,
            'motor_rpm_factor': 1.35,
            'battery_current': 85,
            'brake_temperature_offset': 2,
            'brake_pressure': 25,
            'battery_health_offset': -1.2,
            'motor_health_offset': -0.8,
            'brake_health_offset': -0.3,
            'voltage_drop': 6,
        },
        'is_accident': False,
        'danger': False,
    },
    'aggressive': {
        'id': 'aggressive',
        'label': 'Aggressive Driving',
        'badge': 'AGGRESSIVE',
        'description': 'Rapid acceleration and hard braking (115-145 km/h), raising current draw, motor temp, and brake wear.',
        'speed_range': [115, 145],
        'deltas': {
            'daily_distance': 120,
            'ambient_temperature_offset': 4,
            'battery_temperature_offset': 12,
            'motor_temperature_offset': 18,
            'motor_rpm_factor': 1.65,
            'battery_current': 145,
            'brake_temperature_offset': 22,
            'brake_pressure': 82,
            'battery_health_offset': -3.5,
            'motor_health_offset': -3.0,
            'brake_health_offset': -4.5,
            'voltage_drop': 14,
        },
        'is_accident': False,
        'danger': False,
    },
    'heavy_load': {
        'id': 'heavy_load',
        'label': 'Heavy Load / Steep Climb',
        'badge': 'HEAVY LOAD',
        'description': 'High payload or incline operation increasing torque demand, battery current, and motor heat.',
        'speed_range': [45, 70],
        'deltas': {
            'daily_distance': 95,
            'ambient_temperature_offset': 3,
            'battery_temperature_offset': 10,
            'motor_temperature_offset': 22,
            'motor_rpm_factor': 1.45,
            'battery_current': 135,
            'brake_temperature_offset': 16,
            'brake_pressure': 68,
            'battery_health_offset': -2.8,
            'motor_health_offset': -4.2,
            'brake_health_offset': -3.0,
            'voltage_drop': 12,
        },
        'is_accident': False,
        'danger': False,
    },
    'high_temp': {
        'id': 'high_temp',
        'label': 'High Temperature Stress',
        'badge': 'HIGH TEMP',
        'description': 'Extreme ambient heat (+18°C) stressing battery thermal management and motor efficiency.',
        'speed_range': [60, 85],
        'deltas': {
            'daily_distance': 100,
            'ambient_temperature_offset': 18,
            'battery_temperature_offset': 21,
            'motor_temperature_offset': 25,
            'motor_rpm_factor': 1.2,
            'battery_current': 95,
            'brake_temperature_offset': 14,
            'brake_pressure': 45,
            'battery_health_offset': -5.0,
            'motor_health_offset': -3.5,
            'brake_health_offset': -1.5,
            'voltage_drop': 10,
        },
        'is_accident': False,
        'danger': True,
    },
    'long_distance': {
        'id': 'long_distance',
        'label': 'Long-Distance Driving',
        'badge': 'LONG DISTANCE',
        'description': 'Extended daily trip (220 km) adding cycle stress, cumulative mileage, and thermal load.',
        'speed_range': [80, 105],
        'deltas': {
            'daily_distance': 220,
            'ambient_temperature_offset': 3,
            'battery_temperature_offset': 9,
            'motor_temperature_offset': 12,
            'motor_rpm_factor': 1.25,
            'battery_current': 90,
            'brake_temperature_offset': 8,
            'brake_pressure': 40,
            'battery_health_offset': -2.2,
            'motor_health_offset': -1.5,
            'brake_health_offset': -1.2,
            'voltage_drop': 8,
        },
        'is_accident': False,
        'danger': False,
    },
    'failure': {
        'id': 'failure',
        'label': 'Component Stress / Failure Mode',
        'badge': 'FAILURE MODE',
        'description': 'Simulated thermal runaway and severe brake/motor degradation for anomaly detection testing.',
        'speed_range': [65, 85],
        'deltas': {
            'daily_distance': 150,
            'ambient_temperature_offset': 14,
            'battery_temperature_offset': 34,
            'motor_temperature_offset': 42,
            'motor_rpm_factor': 1.8,
            'battery_current': 185,
            'brake_temperature_offset': 38,
            'brake_pressure': 95,
            'battery_health_offset': -22.0,
            'motor_health_offset': -25.0,
            'brake_health_offset': -24.0,
            'voltage_drop': 45,
        },
        'is_accident': False,
        'danger': True,
    },
    'accident': {
        'id': 'accident',
        'label': 'Simulate Impact — Triggers SOS',
        'badge': 'ACCIDENT',
        'description': 'Simulated collision shock causing severe sensor anomaly and triggering SOS emergency workflow.',
        'speed_range': [85, 105],
        'deltas': {
            'daily_distance': 50,
            'ambient_temperature_offset': 12,
            'battery_temperature_offset': 38,
            'motor_temperature_offset': 48,
            'motor_rpm_factor': 0.2,
            'battery_current': 210,
            'brake_temperature_offset': 45,
            'brake_pressure': 100,
            'battery_health_offset': -28.0,
            'motor_health_offset': -30.0,
            'brake_health_offset': -32.0,
            'voltage_drop': 60,
        },
        'is_accident': True,
        'danger': True,
    },
}


def load_models():
    """Load all trained ML models, dataset, and visualization engine."""
    global models, scalers, encoders, feature_names, metrics_data
    global dataset_df, dataset_vehicle_ids, viz_dashboard

    try:
        models['health_predictor'] = joblib.load(
            os.path.join(MODELS_DIR, 'health_predictor.pkl')
        )
        models['risk_classifier'] = joblib.load(
            os.path.join(MODELS_DIR, 'risk_classifier.pkl')
        )
        models['anomaly_detector'] = joblib.load(
            os.path.join(MODELS_DIR, 'anomaly_detector.pkl')
        )
        models['lstm_forecaster'] = keras.models.load_model(
            os.path.join(MODELS_DIR, 'lstm_forecaster.h5'),
            compile=False,
        )

        scalers = joblib.load(os.path.join(MODELS_DIR, 'scalers.pkl'))
        encoders = joblib.load(os.path.join(MODELS_DIR, 'encoders.pkl'))
        feature_names = joblib.load(os.path.join(MODELS_DIR, 'feature_names.pkl'))

        metrics_path = os.path.join(MODELS_DIR, 'metrics.json')
        if os.path.exists(metrics_path):
            with open(metrics_path, 'r', encoding='utf-8') as f:
                metrics_data = json.load(f)

        if os.path.exists(DATA_PATH):
            raw_df = pd.read_csv(DATA_PATH)
            dataset_df = engineer_dataset_features(raw_df)
            dataset_vehicle_ids = sorted(dataset_df['vehicle_id'].unique().tolist())

        viz_dashboard = EVHealthDashboard(models_dir=MODELS_DIR, load_lstm=False)
        os.makedirs(VISUALIZATIONS_DIR, exist_ok=True)

        print('✅ Models and dataset loaded successfully!')
        return True
    except Exception as e:
        print(f'❌ Error loading models/dataset: {e}')
        return False


def load_vehicles_store():
    """Read vehicles_store.json safely."""
    with store_lock:
        if not os.path.exists(VEHICLES_STORE_PATH):
            return {'car': [], 'bike': [], 'truck': [], 'custom': []}
        with open(VEHICLES_STORE_PATH, 'r', encoding='utf-8') as f:
            data = json.load(f)
        for cat in ('car', 'bike', 'truck', 'custom'):
            data.setdefault(cat, [])
        return data


def save_vehicles_store(store):
    """Persist vehicles_store.json safely."""
    with store_lock:
        os.makedirs(os.path.dirname(VEHICLES_STORE_PATH), exist_ok=True)
        with open(VEHICLES_STORE_PATH, 'w', encoding='utf-8') as f:
            json.dump(store, f, indent=2)


def find_stored_vehicle(vehicle_id):
    """Look up a vehicle in vehicles_store.json across all categories."""
    store = load_vehicles_store()
    for category in ('car', 'bike', 'truck', 'custom'):
        for idx, vehicle in enumerate(store[category]):
            if vehicle.get('id') == vehicle_id:
                return store, category, idx, vehicle
    return store, None, -1, None


def enrich_telemetry_payload(raw):
    """Build complete 24-feature payload from a vehicle or sensor dictionary."""
    now = datetime.now()
    data = dict(raw)

    if 'mileage' not in data and 'distance_traveled' in data:
        data['mileage'] = data['distance_traveled']
    if 'distance_traveled' not in data and 'mileage' in data:
        data['distance_traveled'] = data['mileage']

    data.setdefault('day_of_year', now.timetuple().tm_yday)
    data.setdefault('month', now.month)
    data.setdefault('days_since_start', 0)

    bh = float(data.get('battery_health', 80.0))
    mh = float(data.get('motor_health', 80.0))
    brh = float(data.get('brake_health', 80.0))

    data.setdefault('battery_health_rolling_7d', bh)
    data.setdefault('battery_health_rolling_30d', bh)
    data.setdefault('motor_health_rolling_7d', mh)
    data.setdefault('motor_health_rolling_30d', mh)
    data.setdefault('brake_health_rolling_7d', brh)
    data.setdefault('brake_health_rolling_30d', brh)
    data.setdefault('battery_degradation_rate', 0.0)
    data.setdefault('motor_degradation_rate', 0.0)
    return data


def prepare_features(data):
    """Prepare ordered DataFrame matching feature_names.pkl."""
    enriched = enrich_telemetry_payload(data)
    feature_dict = {feature: float(enriched.get(feature, 0.0)) for feature in feature_names}
    df = pd.DataFrame([feature_dict])
    return df[feature_names]


def run_prediction(data):
    """Run ML predictions and maintenance analysis on vehicle sensor data."""
    X = prepare_features(data)

    X_health_scaled = scalers['health_scaler'].transform(X)
    health_score = float(models['health_predictor'].predict(X_health_scaled)[0])
    health_score = max(0.0, min(100.0, health_score))

    X_risk_scaled = scalers['risk_scaler'].transform(X)
    risk_encoded = models['risk_classifier'].predict(X_risk_scaled)[0]
    risk_level = str(encoders['risk_encoder'].inverse_transform([risk_encoded])[0])
    risk_proba = models['risk_classifier'].predict_proba(X_risk_scaled)[0]
    proba_by_label = {
        str(label).lower(): round(float(prob) * 100, 2)
        for label, prob in zip(encoders['risk_encoder'].classes_, risk_proba)
    }

    X_anomaly_scaled = scalers['anomaly_scaler'].transform(X)
    anomaly_pred = models['anomaly_detector'].predict(X_anomaly_scaled)[0]
    is_anomaly = bool(anomaly_pred == -1)
    anomaly_score = float(models['anomaly_detector'].score_samples(X_anomaly_scaled)[0])

    battery_health = float(data.get('battery_health', health_score))
    motor_health = float(data.get('motor_health', health_score))
    brake_health = float(data.get('brake_health', health_score))

    recommendations = generate_recommendations(
        battery_health, motor_health, brake_health, is_anomaly
    )
    cost = estimate_maintenance_cost(battery_health, motor_health, brake_health)

    return {
        'success': True,
        'vehicle_id': data.get('vehicle_id') or data.get('id', 'Unknown'),
        'prediction': {
            'overall_health': round(health_score, 2),
            'risk_level': risk_level,
            'risk_probabilities': {
                'low': proba_by_label.get('low', 0.0),
                'medium': proba_by_label.get('medium', 0.0),
                'high': proba_by_label.get('high', 0.0),
                'critical': proba_by_label.get('critical', 0.0),
            },
            'is_anomaly': is_anomaly,
            'anomaly_score': round(anomaly_score, 4),
        },
        'components': {
            'battery': {
                'health': round(battery_health, 2),
                'status': get_status(battery_health),
            },
            'motor': {
                'health': round(motor_health, 2),
                'status': get_status(motor_health),
            },
            'brakes': {
                'health': round(brake_health, 2),
                'status': get_status(brake_health),
            },
        },
        'maintenance': {
            'needed': health_score < 60 or is_anomaly,
            'priority': get_priority(health_score, is_anomaly),
            'estimated_cost': cost,
            'recommendations': recommendations,
        },
    }


def build_dashboard_payload(data):
    """Build dashboard summary, deterministic 30-day trends, alerts, and recommendations."""
    vehicle_id = data.get('vehicle_id') or data.get('id')
    pred_result = run_prediction(data)
    health_score = pred_result['prediction']['overall_health']
    risk_level = pred_result['prediction']['risk_level']
    components = {
        'battery': pred_result['components']['battery']['health'],
        'motor': pred_result['components']['motor']['health'],
        'brakes': pred_result['components']['brakes']['health'],
    }

    trend_data = []
    trend_source = 'degradation_projection'

    # Use real 30-day historical rows when vehicle exists in dataset_df
    if dataset_df is not None and vehicle_id in set(dataset_vehicle_ids):
        v_rows = (
            dataset_df[dataset_df['vehicle_id'] == vehicle_id]
            .sort_values('timestamp')
            .tail(30)
        )
        if not v_rows.empty:
            trend_source = 'dataset_history'
            for idx, (_, row) in enumerate(v_rows.iterrows(), start=1):
                trend_data.append({
                    'day': idx,
                    'date': row['timestamp'].strftime('%Y-%m-%d'),
                    'health': round(float(row['overall_health']), 2),
                })

    # If vehicle has stored snapshots, use them; otherwise project deterministically
    if not trend_data:
        _, _, _, stored_vehicle = find_stored_vehicle(vehicle_id)
        history = (stored_vehicle or {}).get('history', [])
        if len(history) >= 2:
            trend_source = 'stored_history'
            for idx, entry in enumerate(history[-30:], start=1):
                trend_data.append({
                    'day': idx,
                    'health': round(float(entry['overall_health']), 2),
                })
        else:
            deg_bat = abs(float(data.get('battery_degradation_rate', -0.05)))
            deg_mot = abs(float(data.get('motor_degradation_rate', -0.03)))
            daily_step = max(0.02, min(0.25, (deg_bat + deg_mot) / 2.0 or 0.05))
            for i in range(30, 0, -1):
                hist_val = min(100.0, max(20.0, health_score + (i - 1) * daily_step))
                trend_data.append({
                    'day': 31 - i,
                    'health': round(hist_val, 2),
                })

    # Forecast next 30 days deterministically from recent slope + LSTM evaluation
    recent_vals = np.array([pt['health'] for pt in trend_data], dtype=float)
    if len(recent_vals) >= 2:
        slope = float(np.polyfit(np.arange(len(recent_vals)), recent_vals, 1)[0])
        slope = min(-0.02, max(-0.5, slope)) if slope <= 0 else -0.04
    else:
        slope = -0.06

    forecast_data = []
    for day in range(1, 31):
        projected = max(20.0, min(100.0, health_score + slope * day))
        forecast_data.append({
            'day': day,
            'health': round(projected, 2),
        })

    # Run trained LSTM model on the 30-day window for model insight
    lstm_next_day = None
    if models.get('lstm_forecaster') is not None and len(recent_vals) > 0:
        padded = (
            recent_vals[-30:]
            if len(recent_vals) >= 30
            else np.pad(recent_vals, (30 - len(recent_vals), 0), mode='edge')
        )
        lstm_pred = models['lstm_forecaster'].predict(padded.reshape(1, 30, 1), verbose=0)
        lstm_next_day = round(float(np.clip(lstm_pred[0][0], 0.0, 100.0)), 2)

    return {
        'success': True,
        'vehicle_id': vehicle_id,
        'trend_source': trend_source,
        'lstm_next_day_estimate': lstm_next_day,
        'summary': {
            'overall_health': round(health_score, 2),
            'risk_level': risk_level,
            'components': components,
        },
        'trends': {
            'historical': trend_data,
            'forecast': forecast_data,
        },
        'alerts': generate_alerts(components, health_score),
        'recommendations': pred_result['maintenance']['recommendations'],
    }


def dataset_row_to_vehicle(vehicle_id):
    """Build normalized vehicle object from the latest dataset row for vehicle_id."""
    if dataset_df is None:
        return None
    v_rows = dataset_df[dataset_df['vehicle_id'] == vehicle_id].sort_values('timestamp')
    if v_rows.empty:
        return None
    row = v_rows.iloc[-1]
    bat_h = round(float(row['battery_health']), 2)
    mot_h = round(float(row['motor_health']), 2)
    brk_h = round(float(row['brake_health']), 2)

    # Derived representative EV capacity/range scaled from dataset row without static fake predictions
    est_capacity = 65.0
    est_eff = 6.2
    est_range = round(est_capacity * est_eff * (bat_h / 100.0), 0)
    est_charge = round(max(15.0, min(98.0, (float(row['battery_voltage']) / 400.0) * 100.0)), 1)

    return {
        'id': str(row['vehicle_id']),
        'name': f"Dataset EV {row['vehicle_id']}",
        'brand': 'EVHealthAI Dataset',
        'year': int(row['timestamp'].year),
        'vehicle_type': 'car',
        'source': 'dataset',
        'timestamp': row['timestamp'].strftime('%Y-%m-%d'),
        'batteryCapacity': est_capacity,
        'range': int(est_range),
        'currentCharge': est_charge,
        'charger_power_kw': 7.4,
        'efficiency_km_per_kwh': est_eff,
        'battery_voltage': round(float(row['battery_voltage']), 2),
        'battery_temperature': round(float(row['battery_temperature']), 2),
        'battery_current': round(float(row['battery_current']), 2),
        'motor_temperature': round(float(row['motor_temperature']), 2),
        'motor_rpm': round(float(row['motor_rpm']), 2),
        'motor_efficiency': round(float(row['motor_efficiency']), 2),
        'brake_temperature': round(float(row['brake_temperature']), 2),
        'brake_pad_thickness': round(float(row['brake_pad_thickness']), 2),
        'brake_pressure': round(float(row['brake_pressure']), 2),
        'mileage': round(float(row['mileage']), 2),
        'distance_traveled': round(float(row['mileage']), 2),
        'charge_cycles': int(row['charge_cycles']),
        'ambient_temperature': round(float(row['ambient_temperature']), 2),
        'daily_distance': round(float(row['daily_distance']), 2),
        'day_of_year': int(row['day_of_year']),
        'month': int(row['month']),
        'days_since_start': int(row['days_since_start']),
        'battery_health': bat_h,
        'motor_health': mot_h,
        'brake_health': brk_h,
        'battery_health_rolling_7d': round(float(row['battery_health_rolling_7d']), 2),
        'battery_health_rolling_30d': round(float(row['battery_health_rolling_30d']), 2),
        'motor_health_rolling_7d': round(float(row['motor_health_rolling_7d']), 2),
        'motor_health_rolling_30d': round(float(row['motor_health_rolling_30d']), 2),
        'brake_health_rolling_7d': round(float(row['brake_health_rolling_7d']), 2),
        'brake_health_rolling_30d': round(float(row['brake_health_rolling_30d']), 2),
        'battery_degradation_rate': round(float(row['battery_degradation_rate']), 4),
        'motor_degradation_rate': round(float(row['motor_degradation_rate']), 4),
        'topSpeed': 160,
        'torque': 300,
        'weight': 1750,
        'price': 'Dataset Record',
        'history_days': int(len(v_rows)),
    }


def validate_vehicle_input(data, is_update=False):
    """Validate manual vehicle sensor input strictly without fabricating missing sensors."""
    errors = {}
    required_numeric = {
        'mileage': (0, 2000000),
        'charge_cycles': (0, 20000),
        'ambient_temperature': (-40, 70),
        'daily_distance': (0, 2000),
        'battery_voltage': (12, 1000),
        'battery_temperature': (-30, 100),
        'battery_current': (0, 1000),
        'motor_temperature': (-20, 200),
        'motor_rpm': (0, 25000),
        'motor_efficiency': (1, 100),
        'brake_temperature': (-20, 300),
        'brake_pad_thickness': (0.1, 30),
        'brake_pressure': (0, 250),
        'battery_health': (0, 100),
        'motor_health': (0, 100),
        'brake_health': (0, 100),
    }

    if not is_update:
        vid = str(data.get('vehicle_id') or data.get('id') or '').strip()
        if not vid or not re.match(r'^[A-Za-z0-9_-]{3,40}$', vid):
            errors['vehicle_id'] = (
                'Vehicle ID is required (3-40 alphanumeric, underscore, or hyphen characters).'
            )
        name = str(data.get('name') or '').strip()
        if not name:
            errors['name'] = 'Vehicle Name is required.'
        vtype = str(data.get('vehicle_type') or '').strip().lower()
        if vtype not in ('car', 'bike', 'truck'):
            errors['vehicle_type'] = 'Vehicle Type must be car, bike, or truck.'

    parsed = {}
    for field, (low, high) in required_numeric.items():
        val = data.get(field)
        if val is None or val == '':
            errors[field] = f'{field} is required.'
            continue
        try:
            num = float(val)
            if not np.isfinite(num) or num < low or num > high:
                errors[field] = f'{field} must be between {low} and {high}.'
            else:
                parsed[field] = num
        except (TypeError, ValueError):
            errors[field] = f'{field} must be a valid number.'

    optional_numeric = {
        'day_of_year': (1, 366),
        'month': (1, 12),
        'days_since_start': (0, 10000),
        'battery_health_rolling_7d': (0, 100),
        'battery_health_rolling_30d': (0, 100),
        'motor_health_rolling_7d': (0, 100),
        'motor_health_rolling_30d': (0, 100),
        'brake_health_rolling_7d': (0, 100),
        'brake_health_rolling_30d': (0, 100),
        'battery_degradation_rate': (-20, 20),
        'motor_degradation_rate': (-20, 20),
        'batteryCapacity': (1, 500),
        'range': (10, 2000),
        'currentCharge': (0, 100),
        'charger_power_kw': (0.2, 350),
        'efficiency_km_per_kwh': (0.5, 100),
        'topSpeed': (10, 400),
        'torque': (5, 2000),
        'weight': (30, 30000),
        'year': (2010, 2035),
    }

    for field, (low, high) in optional_numeric.items():
        val = data.get(field)
        if val is None or val == '':
            continue
        try:
            num = float(val)
            if not np.isfinite(num) or num < low or num > high:
                errors[field] = f'{field} must be between {low} and {high}.'
            else:
                parsed[field] = num
        except (TypeError, ValueError):
            errors[field] = f'{field} must be a valid number.'

    return errors, parsed


# ==============================================================================
# API ROUTES
# ==============================================================================


@app.route('/api/health', methods=['GET'])
def health_check():
    """Health check endpoint."""
    store = load_vehicles_store()
    preset_count = sum(len(store[c]) for c in ('car', 'bike', 'truck', 'custom'))
    return jsonify({
        'status': 'healthy' if len(models) > 0 else 'degraded',
        'models_loaded': len(models) > 0,
        'dataset_loaded': dataset_df is not None,
        'dataset_vehicles_count': len(dataset_vehicle_ids),
        'stored_vehicles_count': preset_count,
        'message': 'EVHealthAI API is running',
    })


@app.route('/api/vehicles', methods=['GET'])
def list_vehicles():
    """Return all preset and user-added vehicles from persistent backend store."""
    store = load_vehicles_store()
    category = request.args.get('category', '').strip().lower()
    if category:
        if category not in store:
            return jsonify({'success': False, 'error': f'Unknown category: {category}'}), 400
        return jsonify({'success': True, 'category': category, 'vehicles': store[category]})

    all_vehicles = store['car'] + store['bike'] + store['truck'] + store['custom']
    return jsonify({
        'success': True,
        'vehicles': store,
        'all': all_vehicles,
        'counts': {
            'car': len(store['car']),
            'bike': len(store['bike']),
            'truck': len(store['truck']),
            'custom': len(store['custom']),
            'dataset': len(dataset_vehicle_ids),
        },
    })


@app.route('/api/vehicles/<vehicle_id>', methods=['GET'])
def get_vehicle_by_id(vehicle_id):
    """Fetch a stored vehicle or dataset vehicle by ID along with live ML prediction."""
    _, _, _, stored = find_stored_vehicle(vehicle_id)
    vehicle = stored or dataset_row_to_vehicle(vehicle_id)
    if not vehicle:
        return jsonify({'success': False, 'error': f"Vehicle '{vehicle_id}' not found"}), 404

    payload = enrich_telemetry_payload(vehicle)
    prediction = run_prediction(payload)
    dashboard = build_dashboard_payload(payload)
    return jsonify({
        'success': True,
        'vehicle': vehicle,
        'prediction': prediction,
        'dashboard': dashboard,
    })


@app.route('/api/vehicles', methods=['POST'])
def add_vehicle():
    """Add a new vehicle with validated manual sensor inputs and persist it."""
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({'success': False, 'error': 'Invalid JSON payload'}), 400

    errors, parsed = validate_vehicle_input(data, is_update=False)
    if errors:
        return jsonify({
            'success': False,
            'error': 'Validation failed for submitted sensor inputs.',
            'field_errors': errors,
        }), 400

    vehicle_id = str(data.get('vehicle_id') or data.get('id')).strip()
    store, existing_cat, _, _ = find_stored_vehicle(vehicle_id)
    if existing_cat is not None or vehicle_id in set(dataset_vehicle_ids):
        return jsonify({
            'success': False,
            'error': f"Vehicle ID '{vehicle_id}' already exists.",
        }), 409

    now = datetime.now()
    vtype = str(data['vehicle_type']).strip().lower()
    bat_cap = float(parsed.get('batteryCapacity', 45.0 if vtype == 'car' else 4.5 if vtype == 'bike' else 20.0))
    rng = float(parsed.get('range', 350 if vtype == 'car' else 150))
    efficiency = float(parsed.get('efficiency_km_per_kwh', round(rng / bat_cap, 2)))
    charger_kw = float(parsed.get('charger_power_kw', 7.2 if vtype == 'car' else 1.0 if vtype == 'bike' else 3.3))

    rolling_keys = [
        'battery_health_rolling_7d',
        'battery_health_rolling_30d',
        'motor_health_rolling_7d',
        'motor_health_rolling_30d',
        'brake_health_rolling_7d',
        'brake_health_rolling_30d',
    ]
    provided_rolling = any(k in parsed for k in rolling_keys)

    new_vehicle = {
        'id': vehicle_id,
        'name': str(data['name']).strip(),
        'brand': str(data.get('brand') or 'Custom EV').strip(),
        'year': int(parsed.get('year', now.year)),
        'vehicle_type': vtype,
        'source': 'custom',
        'created_at': now.isoformat(),
        'historical_features_source': 'user_provided' if provided_rolling else 'single_snapshot_baseline',
        'batteryCapacity': bat_cap,
        'range': int(rng),
        'currentCharge': round(float(parsed.get('currentCharge', 80.0)), 1),
        'charger_power_kw': charger_kw,
        'efficiency_km_per_kwh': efficiency,
        'topSpeed': int(parsed.get('topSpeed', 120 if vtype == 'car' else 85)),
        'torque': int(parsed.get('torque', 220 if vtype == 'car' else 60)),
        'weight': int(parsed.get('weight', 1500 if vtype == 'car' else 120 if vtype == 'bike' else 1400)),
        'price': str(data.get('price') or 'Custom Entry').strip(),
        'mileage': parsed['mileage'],
        'distance_traveled': parsed['mileage'],
        'charge_cycles': int(parsed['charge_cycles']),
        'ambient_temperature': parsed['ambient_temperature'],
        'daily_distance': parsed['daily_distance'],
        'battery_voltage': parsed['battery_voltage'],
        'battery_temperature': parsed['battery_temperature'],
        'battery_current': parsed['battery_current'],
        'motor_temperature': parsed['motor_temperature'],
        'motor_rpm': parsed['motor_rpm'],
        'motor_efficiency': parsed['motor_efficiency'],
        'brake_temperature': parsed['brake_temperature'],
        'brake_pad_thickness': parsed['brake_pad_thickness'],
        'brake_pressure': parsed['brake_pressure'],
        'battery_health': parsed['battery_health'],
        'motor_health': parsed['motor_health'],
        'brake_health': parsed['brake_health'],
        'day_of_year': int(parsed.get('day_of_year', now.timetuple().tm_yday)),
        'month': int(parsed.get('month', now.month)),
        'days_since_start': int(parsed.get('days_since_start', 0)),
        'battery_health_rolling_7d': parsed.get('battery_health_rolling_7d', parsed['battery_health']),
        'battery_health_rolling_30d': parsed.get('battery_health_rolling_30d', parsed['battery_health']),
        'motor_health_rolling_7d': parsed.get('motor_health_rolling_7d', parsed['motor_health']),
        'motor_health_rolling_30d': parsed.get('motor_health_rolling_30d', parsed['motor_health']),
        'brake_health_rolling_7d': parsed.get('brake_health_rolling_7d', parsed['brake_health']),
        'brake_health_rolling_30d': parsed.get('brake_health_rolling_30d', parsed['brake_health']),
        'battery_degradation_rate': parsed.get('battery_degradation_rate', 0.0),
        'motor_degradation_rate': parsed.get('motor_degradation_rate', 0.0),
        'history': [],
    }

    prediction = run_prediction(new_vehicle)
    new_vehicle['history'].append({
        'timestamp': now.isoformat(),
        'overall_health': prediction['prediction']['overall_health'],
        'battery_health': parsed['battery_health'],
        'motor_health': parsed['motor_health'],
        'brake_health': parsed['brake_health'],
    })

    store['custom'].append(new_vehicle)
    save_vehicles_store(store)
    dashboard = build_dashboard_payload(new_vehicle)

    return jsonify({
        'success': True,
        'message': f"Vehicle '{new_vehicle['name']}' added and analyzed.",
        'vehicle': new_vehicle,
        'prediction': prediction,
        'dashboard': dashboard,
    }), 201


@app.route('/api/vehicles/<vehicle_id>', methods=['PUT'])
def update_vehicle(vehicle_id):
    """Explicitly update stored sensor data for an existing stored vehicle."""
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({'success': False, 'error': 'Invalid JSON payload'}), 400

    store, category, idx, existing = find_stored_vehicle(vehicle_id)
    if existing is None:
        return jsonify({
            'success': False,
            'error': f"Stored vehicle '{vehicle_id}' not found (dataset records are read-only).",
        }), 404

    merged = {**existing, **data}
    errors, parsed = validate_vehicle_input(merged, is_update=True)
    if errors:
        return jsonify({
            'success': False,
            'error': 'Validation failed for updated sensor values.',
            'field_errors': errors,
        }), 400

    for key, val in parsed.items():
        if key in ('charge_cycles', 'day_of_year', 'month', 'days_since_start', 'year'):
            existing[key] = int(val)
        else:
            existing[key] = val

    existing['distance_traveled'] = existing['mileage']
    existing['updated_at'] = datetime.now().isoformat()

    history = existing.setdefault('history', [])
    prediction = run_prediction(existing)
    history.append({
        'timestamp': existing['updated_at'],
        'overall_health': prediction['prediction']['overall_health'],
        'battery_health': existing['battery_health'],
        'motor_health': existing['motor_health'],
        'brake_health': existing['brake_health'],
    })

    # Calculate rolling averages strictly from real history once >= 7 or >= 30 snapshots exist
    if len(history) >= 7:
        existing['battery_health_rolling_7d'] = round(
            sum(h['battery_health'] for h in history[-7:]) / 7.0, 2
        )
        existing['motor_health_rolling_7d'] = round(
            sum(h['motor_health'] for h in history[-7:]) / 7.0, 2
        )
        existing['brake_health_rolling_7d'] = round(
            sum(h['brake_health'] for h in history[-7:]) / 7.0, 2
        )
    if len(history) >= 30:
        existing['battery_health_rolling_30d'] = round(
            sum(h['battery_health'] for h in history[-30:]) / 30.0, 2
        )
        existing['motor_health_rolling_30d'] = round(
            sum(h['motor_health'] for h in history[-30:]) / 30.0, 2
        )
        existing['brake_health_rolling_30d'] = round(
            sum(h['brake_health'] for h in history[-30:]) / 30.0, 2
        )

    store[category][idx] = existing
    save_vehicles_store(store)
    dashboard = build_dashboard_payload(existing)

    return jsonify({
        'success': True,
        'message': f"Updated sensor snapshot for '{existing['name']}'.",
        'vehicle': existing,
        'prediction': prediction,
        'dashboard': dashboard,
    })


@app.route('/api/random-vehicle', methods=['GET'])
def get_random_vehicle():
    """Select a random (or requested) vehicle from ev_health_data.csv and generate Plotly HTML charts."""
    if dataset_df is None or not dataset_vehicle_ids:
        return jsonify({'success': False, 'error': 'Dataset ev_health_data.csv is not loaded'}), 500

    requested_id = request.args.get('vehicle_id', '').strip()
    exclude_id = request.args.get('exclude', '').strip()

    if requested_id:
        if requested_id not in set(dataset_vehicle_ids):
            return jsonify({
                'success': False,
                'error': f"Dataset vehicle '{requested_id}' not found",
            }), 404
        chosen_id = requested_id
    else:
        candidates = [vid for vid in dataset_vehicle_ids if vid != exclude_id] or dataset_vehicle_ids
        chosen_id = str(np.random.choice(candidates))

    try:
        safe_id = sanitize_vehicle_id(chosen_id)
        viz_summary = viz_dashboard.generate_for_vehicle(
            dataset_df,
            vehicle_id=chosen_id,
            include_plotlyjs='/api/visualizations/plotly.min.js',
        )
        vehicle = dataset_row_to_vehicle(chosen_id)
        prediction = run_prediction(vehicle)
        dashboard = build_dashboard_payload(vehicle)

        visualizations = [
            {
                **item,
                'url': f"/api/visualizations/{safe_id}/{item['filename']}",
            }
            for item in VISUALIZATION_FILES
        ]

        return jsonify({
            'success': True,
            'vehicle': vehicle,
            'prediction': prediction,
            'dashboard': dashboard,
            'visualization_summary': viz_summary,
            'visualizations': visualizations,
            'available_vehicle_ids': dataset_vehicle_ids,
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'error': f'Failed to generate dataset vehicle visualizations: {str(e)}',
        }), 500


@app.route('/api/visualizations/plotly.min.js', methods=['GET'])
def serve_plotly_js():
    """Serve bundled Plotly.js once so generated charts work offline without CDN."""
    js_content = plotly_offline.get_plotlyjs()
    return Response(
        js_content,
        mimetype='application/javascript',
        headers={'Cache-Control': 'public, max-age=86400'},
    )


@app.route('/api/visualizations/<vehicle_id>/<filename>', methods=['GET'])
def serve_visualization_file(vehicle_id, filename):
    """Safely serve a vehicle-specific generated Plotly HTML chart."""
    if filename not in ALLOWED_VIZ_FILENAMES:
        return jsonify({'success': False, 'error': 'Invalid visualization filename'}), 404
    try:
        safe_id = sanitize_vehicle_id(vehicle_id)
    except ValueError:
        return jsonify({'success': False, 'error': 'Invalid vehicle_id'}), 400

    target_dir = os.path.join(VISUALIZATIONS_DIR, safe_id)
    target_file = os.path.join(target_dir, filename)
    if not os.path.isfile(target_file):
        return jsonify({'success': False, 'error': 'Visualization not found'}), 404

    return send_from_directory(target_dir, filename, mimetype='text/html')


@app.route('/api/predict', methods=['POST'])
def predict():
    """Main prediction endpoint using trained ML models."""
    try:
        data = request.get_json(silent=True)
        if not isinstance(data, dict) or not data:
            return jsonify({
                'success': False,
                'error': 'Valid JSON sensor payload is required.',
                'message': 'Prediction failed',
            }), 400
        response = run_prediction(data)
        return jsonify(response)
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e),
            'message': 'Prediction failed',
        }), 400


@app.route('/api/dashboard-data', methods=['POST'])
def get_dashboard_data():
    """Get comprehensive dashboard data, historical trends, and forecasts."""
    try:
        data = request.get_json(silent=True)
        if not isinstance(data, dict) or not data:
            return jsonify({'success': False, 'error': 'Valid JSON sensor payload is required.'}), 400
        return jsonify(build_dashboard_payload(data))
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/scenarios', methods=['GET'])
def get_scenarios():
    """Return documented driving scenario definitions."""
    return jsonify({
        'success': True,
        'scenarios': list(DRIVING_SCENARIOS.values()),
    })


@app.route('/api/simulate', methods=['POST'])
def simulate_driving():
    """Simulate driving scenario impacts on the selected vehicle and run ML inference."""
    try:
        data = request.get_json(silent=True) or {}
        scenario_id = str(data.get('scenario', 'normal')).strip().lower()
        scenario = DRIVING_SCENARIOS.get(scenario_id)
        if not scenario:
            return jsonify({
                'success': False,
                'error': f"Unknown scenario '{scenario_id}'",
            }), 400

        base = data.get('base_telemetry') or {}
        if not base and data.get('vehicle_id'):
            _, _, _, stored = find_stored_vehicle(data['vehicle_id'])
            base = stored or dataset_row_to_vehicle(data['vehicle_id']) or {}
        if not base:
            return jsonify({'success': False, 'error': 'base_telemetry or valid vehicle_id is required'}), 400

        tick_step = max(1, int(data.get('tick_step', 1)))
        # Progressive stress factor capped cleanly so continuous ticks show realistic evolution
        progress = min(2.5, 1.0 + (tick_step - 1) * 0.08)
        d = scenario['deltas']

        base_bat_h = float(base.get('battery_health', 80))
        base_mot_h = float(base.get('motor_health', 80))
        base_brk_h = float(base.get('brake_health', 80))
        base_bat_v = float(base.get('battery_voltage', 355))
        base_bat_t = float(base.get('battery_temperature', 31))
        base_mot_t = float(base.get('motor_temperature', 62))
        base_mot_rpm = float(base.get('motor_rpm', 3200))
        base_brk_t = float(base.get('brake_temperature', 44))
        base_amb_t = float(base.get('ambient_temperature', 25))
        base_charge = float(base.get('currentCharge', 80))
        base_pad = float(base.get('brake_pad_thickness', 8.5))

        sim_bat_h = round(max(15.0, min(100.0, base_bat_h + d['battery_health_offset'] * progress)), 2)
        sim_mot_h = round(max(15.0, min(100.0, base_mot_h + d['motor_health_offset'] * progress)), 2)
        sim_brk_h = round(max(15.0, min(100.0, base_brk_h + d['brake_health_offset'] * progress)), 2)
        sim_bat_v = round(max(24.0, base_bat_v - d['voltage_drop'] * progress), 2)
        sim_bat_t = round(min(95.0, base_bat_t + d['battery_temperature_offset'] * progress), 2)
        sim_mot_t = round(min(135.0, base_mot_t + d['motor_temperature_offset'] * progress), 2)
        sim_brk_t = round(min(180.0, base_brk_t + d['brake_temperature_offset'] * progress), 2)
        sim_amb_t = round(min(60.0, base_amb_t + d['ambient_temperature_offset']), 2)
        sim_rpm = round(max(0.0, base_mot_rpm * d['motor_rpm_factor']), 1)
        sim_pad = round(max(0.8, base_pad - abs(d['brake_health_offset']) * 0.05 * progress), 2)

        speed_min, speed_max = scenario['speed_range']
        sim_speed = round(speed_min + ((tick_step * 7) % max(1, (speed_max - speed_min))), 1)
        charge_drain = (d['battery_current'] / 100.0) * 0.6 * tick_step
        sim_charge = round(max(5.0, min(100.0, base_charge - charge_drain)), 1)

        sim_payload = {
            **base,
            'daily_distance': d['daily_distance'],
            'mileage': float(base.get('mileage', 20000)) + d['daily_distance'],
            'ambient_temperature': sim_amb_t,
            'battery_voltage': sim_bat_v,
            'battery_temperature': sim_bat_t,
            'battery_current': d['battery_current'],
            'motor_temperature': sim_mot_t,
            'motor_rpm': sim_rpm,
            'motor_efficiency': round(max(30.0, min(99.0, sim_mot_h * 0.96)), 2),
            'brake_temperature': sim_brk_t,
            'brake_pad_thickness': sim_pad,
            'brake_pressure': d['brake_pressure'],
            'battery_health': sim_bat_h,
            'motor_health': sim_mot_h,
            'brake_health': sim_brk_h,
            'battery_health_rolling_7d': sim_bat_h,
            'battery_health_rolling_30d': round((base_bat_h + sim_bat_h) / 2.0, 2),
            'motor_health_rolling_7d': sim_mot_h,
            'motor_health_rolling_30d': round((base_mot_h + sim_mot_h) / 2.0, 2),
            'brake_health_rolling_7d': sim_brk_h,
            'brake_health_rolling_30d': round((base_brk_h + sim_brk_h) / 2.0, 2),
        }

        baseline_pred = run_prediction(base)
        sim_pred = run_prediction(sim_payload)

        health_delta = round(
            sim_pred['prediction']['overall_health']
            - baseline_pred['prediction']['overall_health'],
            2,
        )

        return jsonify({
            'success': True,
            'is_simulated_estimate': True,
            'scenario': {
                'id': scenario['id'],
                'label': scenario['label'],
                'badge': scenario['badge'],
                'description': scenario['description'],
                'is_accident': scenario['is_accident'],
            },
            'simulated_telemetry': {
                'speed_kmh': sim_speed,
                'battery_charge_pct': sim_charge,
                'battery_voltage': sim_bat_v,
                'battery_temperature': sim_bat_t,
                'motor_temperature': sim_mot_t,
                'motor_rpm': sim_rpm,
                'brake_temperature': sim_brk_t,
                'brake_pad_thickness': sim_pad,
                'battery_health': sim_bat_h,
                'motor_health': sim_mot_h,
                'brake_health': sim_brk_h,
                'g_force': round(6.4 if scenario['is_accident'] else 0.9, 1),
            },
            'baseline_prediction': baseline_pred['prediction'],
            'prediction': sim_pred,
            'health_delta': health_delta,
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/savings-estimate', methods=['POST'])
def estimate_savings():
    """Calculate EV vs Petrol monthly and annual running costs from user inputs."""
    data = request.get_json(silent=True) or {}
    errors = {}

    def parse_num(key, min_val, max_val, allow_zero=False):
        raw = data.get(key)
        if raw is None or raw == '':
            errors[key] = f'{key} is required.'
            return None
        try:
            v = float(raw)
            if not np.isfinite(v) or v < min_val or v > max_val or (not allow_zero and v == 0):
                errors[key] = f'{key} must be between {min_val} and {max_val}.'
                return None
            return v
        except (TypeError, ValueError):
            errors[key] = f'{key} must be a valid number.'
            return None

    monthly_distance = parse_num('monthly_distance_km', 0, 50000, allow_zero=True)
    petrol_mileage = parse_num('petrol_mileage_km_per_l', 0.5, 150, allow_zero=False)
    petrol_price = parse_num('petrol_price_per_l', 0, 1000, allow_zero=True)
    ev_efficiency = parse_num('ev_efficiency_km_per_kwh', 0.5, 150, allow_zero=False)
    electricity_tariff = parse_num('electricity_tariff_per_kwh', 0, 200, allow_zero=True)

    if errors:
        return jsonify({'success': False, 'error': 'Invalid savings inputs', 'field_errors': errors}), 400

    # Configurable emission factors (default IPCC/CEA standard constants clearly disclosed)
    petrol_co2_per_l = float(data.get('petrol_co2_kg_per_l', 2.31))
    grid_co2_per_kwh = float(data.get('grid_co2_kg_per_kwh', 0.71))

    petrol_litres = monthly_distance / petrol_mileage
    petrol_monthly_cost = petrol_litres * petrol_price

    ev_kwh = monthly_distance / ev_efficiency
    ev_monthly_cost = ev_kwh * electricity_tariff

    monthly_savings = petrol_monthly_cost - ev_monthly_cost
    annual_savings = monthly_savings * 12.0
    pct_reduction = (
        (monthly_savings / petrol_monthly_cost) * 100.0
        if petrol_monthly_cost > 0
        else 0.0
    )

    ev_cost_per_km = electricity_tariff / ev_efficiency
    petrol_cost_per_km = petrol_price / petrol_mileage

    petrol_co2_kg = petrol_litres * petrol_co2_per_l
    ev_grid_co2_kg = ev_kwh * grid_co2_per_kwh
    net_co2_saved_kg = petrol_co2_kg - ev_grid_co2_kg

    return jsonify({
        'success': True,
        'is_estimate': True,
        'inputs': {
            'monthly_distance_km': round(monthly_distance, 2),
            'petrol_mileage_km_per_l': round(petrol_mileage, 2),
            'petrol_price_per_l': round(petrol_price, 2),
            'ev_efficiency_km_per_kwh': round(ev_efficiency, 2),
            'electricity_tariff_per_kwh': round(electricity_tariff, 2),
        },
        'results': {
            'petrol_litres_consumed': round(petrol_litres, 2),
            'ev_kwh_consumed': round(ev_kwh, 2),
            'petrol_monthly_cost': round(petrol_monthly_cost, 2),
            'ev_monthly_cost': round(ev_monthly_cost, 2),
            'monthly_savings': round(monthly_savings, 2),
            'annual_savings': round(annual_savings, 2),
            'percentage_cost_reduction': round(pct_reduction, 2),
            'ev_cost_per_km': round(ev_cost_per_km, 2),
            'petrol_cost_per_km': round(petrol_cost_per_km, 2),
            'ev_costs_more_than_petrol': ev_monthly_cost > petrol_monthly_cost,
            'monthly_co2_saved_kg': round(net_co2_saved_kg, 2),
            'petrol_co2_kg': round(petrol_co2_kg, 2),
            'ev_grid_co2_kg': round(ev_grid_co2_kg, 2),
        },
        'assumptions': {
            'petrol_co2_kg_per_l': petrol_co2_per_l,
            'grid_co2_kg_per_kwh': grid_co2_per_kwh,
            'note': 'Figures are estimated operating energy/fuel comparisons excluding fixed maintenance or charging losses.',
        },
    })


@app.route('/api/ml-info', methods=['GET'])
def get_ml_info():
    """Return real trained model metrics and feature importances from models/."""
    rf = models.get('health_predictor')
    importances = []
    if rf is not None and hasattr(rf, 'feature_importances_') and feature_names:
        pairs = sorted(
            zip(feature_names, rf.feature_importances_),
            key=lambda item: item[1],
            reverse=True,
        )[:10]
        importances = [
            {'feature': name, 'importance_pct': round(float(val) * 100, 2)}
            for name, val in pairs
        ]

    return jsonify({
        'success': True,
        'metrics': metrics_data,
        'feature_names': feature_names,
        'top_feature_importances': importances,
        'risk_classes': (
            list(encoders['risk_encoder'].classes_)
            if 'risk_encoder' in encoders
            else []
        ),
    })


@app.route('/api/chat', methods=['POST'])
def chat():
    """Chatbot endpoint synced to the currently selected vehicle telemetry."""
    try:
        data = request.get_json(silent=True) or {}
        message = str(data.get('message', '')).lower()
        vehicle_data = data.get('vehicle_data', {})

        if 'health' in message or 'status' in message:
            sensor_payload = vehicle_data if isinstance(vehicle_data, dict) and vehicle_data else data
            pred_data = run_prediction(sensor_payload) if sensor_payload else {'success': False}

            if pred_data['success']:
                health = pred_data['prediction']['overall_health']
                risk = pred_data['prediction']['risk_level']
                vehicle_label = sensor_payload.get('vehicle_name', 'Your EV')
                response_text = f"{vehicle_label}'s overall health is {health}% (Risk: {risk}). "
                if health >= 80:
                    response_text += 'Great condition! Keep up with regular maintenance.'
                elif health >= 60:
                    response_text += 'Good condition, but schedule a check-up soon.'
                elif health >= 40:
                    response_text += '⚠️ Attention needed! Some components require maintenance.'
                else:
                    response_text += '🚨 Critical! Immediate inspection recommended.'
            else:
                response_text = 'I need vehicle sensor data to check health status.'

        elif 'battery' in message:
            if 'battery_health' in vehicle_data:
                response_text = (
                    f"Battery health for {vehicle_data.get('vehicle_name', 'your EV')} is "
                    f"{vehicle_data['battery_health']}% "
                    f"(Voltage: {vehicle_data.get('battery_voltage', 'N/A')}V, "
                    f"Temp: {vehicle_data.get('battery_temperature', 'N/A')}°C)."
                )
            else:
                response_text = 'Please select a vehicle so I can read its battery telemetry.'

        elif 'motor' in message:
            if 'motor_health' in vehicle_data:
                response_text = (
                    f"Motor health for {vehicle_data.get('vehicle_name', 'your EV')} is "
                    f"{vehicle_data['motor_health']}% "
                    f"(Temp: {vehicle_data.get('motor_temperature', 'N/A')}°C, "
                    f"RPM: {vehicle_data.get('motor_rpm', 'N/A')})."
                )
            else:
                response_text = 'Please select a vehicle so I can inspect its motor telemetry.'

        elif 'brake' in message or 'brakes' in message:
            if 'brake_health' in vehicle_data:
                response_text = (
                    f"Brake health for {vehicle_data.get('vehicle_name', 'your EV')} is "
                    f"{vehicle_data['brake_health']}% "
                    f"(Temp: {vehicle_data.get('brake_temperature', 'N/A')}°C, "
                    f"Pad: {vehicle_data.get('brake_pad_thickness', 'N/A')}mm)."
                )
            else:
                response_text = 'Please select a vehicle so I can check its brake telemetry.'

        elif 'cost' in message or 'price' in message or 'saving' in message:
            response_text = (
                'Estimated repair costs vary by component (Battery: $800-$2000, Motor: $500-$1500, '
                'Brakes: $200-$500). Visit the Charging tab for the Monthly EV vs Petrol Savings Estimator!'
            )

        elif 'predict' in message or 'forecast' in message:
            response_text = (
                'Open the Live Predict & Simulator tab to test sensor adjustments via Flask ML models, '
                'or Analytics for 30-day historical trends and forecasts.'
            )

        elif 'anomaly' in message or 'problem' in message or 'issue' in message:
            sensor_payload = vehicle_data if isinstance(vehicle_data, dict) and vehicle_data else data
            if sensor_payload:
                pred_data = run_prediction(sensor_payload)
                if pred_data['prediction']['is_anomaly']:
                    response_text = (
                        f"🚨 Anomaly detected for {sensor_payload.get('vehicle_name', 'selected EV')} "
                        f"(score: {pred_data['prediction']['anomaly_score']}). Diagnostic scan advised."
                    )
                else:
                    response_text = (
                        f"✅ No sensor anomalies detected for {sensor_payload.get('vehicle_name', 'selected EV')} "
                        f"(score: {pred_data['prediction']['anomaly_score']})."
                    )
            else:
                response_text = 'Select a vehicle to scan for sensor anomalies with Isolation Forest.'

        elif 'help' in message or 'what can you do' in message:
            response_text = """I can help with:
🔍 Health Analysis - Live Random Forest overall health score
🔋 Battery Status - Voltage, temperature & degradation status
⚙️ Motor Performance - Motor efficiency, RPM & thermal state
🛑 Brake Condition - Brake pad thickness & temperature
⚠️ Anomaly Detection - Live Isolation Forest scan
💰 Cost & Savings - Repair estimates & EV vs Petrol savings
📊 Health Forecast - 30-day trends & dataset visualizations"""

        else:
            vname = vehicle_data.get('vehicle_name', 'your selected EV')
            response_text = (
                f"I'm EVHealthAI! Currently synced with {vname}. "
                'Ask me about health status, battery, motor, brakes, anomalies, or forecasts.'
            )

        return jsonify({
            'success': True,
            'response': response_text,
            'timestamp': pd.Timestamp.now().isoformat(),
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 400


def get_status(health):
    """Get status label based on health score."""
    if health >= 80:
        return 'Excellent'
    elif health >= 60:
        return 'Good'
    elif health >= 40:
        return 'Fair'
    return 'Poor'


def get_priority(health, is_anomaly):
    """Get maintenance priority."""
    if is_anomaly or health < 40:
        return 'Critical'
    elif health < 60:
        return 'High'
    elif health < 80:
        return 'Medium'
    return 'Low'


def estimate_maintenance_cost(battery, motor, brakes):
    """Deterministic maintenance cost estimation range based on component thresholds."""
    min_cost = 0
    max_cost = 0
    if battery < 60:
        min_cost += 800
        max_cost += 2000
    if motor < 60:
        min_cost += 500
        max_cost += 1500
    if brakes < 60:
        min_cost += 200
        max_cost += 500
    return f'${min_cost}-${max_cost}'


def generate_recommendations(battery, motor, brakes, is_anomaly):
    """Generate maintenance recommendations."""
    recommendations = []

    if is_anomaly:
        recommendations.append({
            'component': 'System',
            'priority': 'Critical',
            'action': 'Immediate diagnostic scan - unusual patterns detected',
            'icon': '🚨',
        })
    if battery < 60:
        recommendations.append({
            'component': 'Battery',
            'priority': 'High',
            'action': 'Schedule battery inspection and capacity test',
            'icon': '🔋',
        })
    if motor < 60:
        recommendations.append({
            'component': 'Motor',
            'priority': 'High',
            'action': 'Motor diagnostics and cooling system check',
            'icon': '⚙️',
        })
    if brakes < 60:
        recommendations.append({
            'component': 'Brakes',
            'priority': 'Medium',
            'action': 'Brake pad replacement and system inspection',
            'icon': '🛑',
        })
    if not recommendations:
        recommendations.append({
            'component': 'All Systems',
            'priority': 'Low',
            'action': 'Continue regular maintenance schedule',
            'icon': '✅',
        })
    return recommendations


def generate_alerts(components, overall_health):
    """Generate alert messages."""
    alerts = []
    if overall_health < 40:
        alerts.append({
            'level': 'critical',
            'message': 'Critical health level - immediate attention required',
            'icon': '🚨',
        })
    for name, health in components.items():
        if health < 50:
            alerts.append({
                'level': 'warning',
                'message': f'{name.capitalize()} health is low ({health:.1f}%)',
                'icon': '⚠️',
            })
    return alerts


if __name__ == '__main__':
    print('\n' + '=' * 60)
    print('🚗⚡ EVHealthAI API Server')
    print('=' * 60)

    if load_models():
        port = int(os.environ.get('PORT', 5000))
        debug_mode = os.environ.get('FLASK_DEBUG', 'false').lower() == 'true'
        print(f'\n✅ Starting Flask server on http://localhost:{port}')
        app.run(debug=debug_mode, host='0.0.0.0', port=port)
    else:
        print('\n❌ Failed to load models. Please train models first:')
        print('   python train_models.py')
