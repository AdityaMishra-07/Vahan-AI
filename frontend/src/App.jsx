import { useState, useCallback } from 'react';
import './index.css';
import LandingPage from './components/LandingPage.jsx';
import EVDashboard_Pro from './components/EVDashboard_Pro.jsx';

function App() {
  const [preloadedData, setPreloadedData] = useState(null);
  const [enteredDashboard, setEnteredDashboard] = useState(false);

  const handleLandingReady = useCallback((data) => {
    setPreloadedData(data);
    setEnteredDashboard(true);
  }, []);

  return (
    <div className="App">
      {!enteredDashboard ? (
        <LandingPage onReady={handleLandingReady} />
      ) : (
        <EVDashboard_Pro initialData={preloadedData} />
      )}
    </div>
  );
}

export default App;
