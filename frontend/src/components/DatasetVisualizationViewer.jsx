import React, { useState, useEffect } from 'react';
import { BarChart3, ExternalLink, RefreshCw, PlusCircle } from 'lucide-react';
import { getBackendOrigin } from '../services/evApi';
import { playSound } from '../utils/soundEngine';

const DatasetVisualizationViewer = ({
  vehicle,
  visualizations = [],
  availableIds = [],
  onLoadAnotherRandom,
  onSelectDatasetId,
  onOpenAddModal,
  loading,
}) => {
  const [activeKey, setActiveKey] = useState(
    visualizations[0]?.key || 'overall_gauge'
  );

  useEffect(() => {
    if (visualizations.length > 0 && !visualizations.some((v) => v.key === activeKey)) {
      setActiveKey(visualizations[0].key);
    }
  }, [visualizations, activeKey]);

  if (!vehicle || vehicle.source !== 'dataset') return null;

  const activeViz =
    visualizations.find((v) => v.key === activeKey) || visualizations[0];
  const origin = getBackendOrigin();
  const iframeSrc = activeViz ? `${origin}${activeViz.url}?v=${vehicle.id}` : '';

  return (
    <div className="card" style={{ borderColor: 'rgba(20,184,166,0.28)' }}>
      <div className="viz-header">
        <div>
          <div className="card-head" style={{ marginBottom: 6 }}>
            <BarChart3 size={12} />
            Dataset Vehicle Interactive Visualizations — {vehicle.id}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--muted2)' }}>
            Generated dynamically by{' '}
            <code style={{ fontFamily: 'JetBrains Mono', color: 'var(--teal)' }}>
              predict_and_visualize.py
            </code>{' '}
            from{' '}
            <code style={{ fontFamily: 'JetBrains Mono', color: 'var(--amber)' }}>
              ev_health_data.csv
            </code>{' '}
            ({vehicle.history_days || 200} days · Latest record: {vehicle.timestamp})
          </div>
        </div>

        <div className="viz-actions">
          {availableIds.length > 0 && (
            <select
              className="v-select viz-id-select"
              value={vehicle.id}
              onChange={(e) => {
                playSound('click');
                onSelectDatasetId(e.target.value);
              }}
              aria-label="Pick Dataset Vehicle ID"
            >
              {availableIds.map((id) => (
                <option key={id} value={id}>
                  Dataset ID: {id}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="btn btn-teal btn-sm"
            disabled={loading}
            onClick={() => {
              playSound('click');
              onLoadAnotherRandom();
            }}
          >
            <RefreshCw size={12} className={loading ? 'spin-inline' : ''} />
            Load Another Random Vehicle
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              playSound('click');
              onOpenAddModal();
            }}
          >
            <PlusCircle size={12} />
            Add New Vehicle
          </button>
        </div>
      </div>

      {visualizations.length > 0 && (
        <>
          <div className="viz-tabs">
            {visualizations.map((v) => (
              <button
                key={v.key}
                type="button"
                className={`viz-tab ${activeViz?.key === v.key ? 'on' : ''}`}
                onClick={() => {
                  playSound('tab');
                  setActiveKey(v.key);
                }}
              >
                {v.title}
              </button>
            ))}
            {iframeSrc && (
              <a
                href={iframeSrc}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-ghost btn-sm"
                style={{ marginLeft: 'auto', textDecoration: 'none' }}
              >
                <ExternalLink size={12} />
                Open Fullscreen
              </a>
            )}
          </div>

          <div className="viz-frame-wrap">
            {loading ? (
              <div className="loader" style={{ height: 420 }}>
                <div className="spin" />
                <div className="loader-text">
                  Generating Plotly visualizations for {vehicle.id}…
                </div>
              </div>
            ) : (
              <iframe
                key={iframeSrc}
                src={iframeSrc}
                title={`${vehicle.id} — ${activeViz?.title}`}
                className="viz-iframe"
              />
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default DatasetVisualizationViewer;
