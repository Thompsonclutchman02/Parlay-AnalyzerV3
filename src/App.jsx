import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { BetProvider } from './context/BetContext';
import Sidebar from './components/Sidebar';
import Splash from './components/Splash';
import AnalyzerPage  from './pages/AnalyzerPage';
import LogPage       from './pages/LogPage';
import TrackRecordPage from './pages/TrackRecordPage';
import './index.css';

export default function App() {
  return (
    <BetProvider>
      <Splash />
      <BrowserRouter>
        <div className="app-shell">
          <Sidebar />
          <main className="main-content">
            <Routes>
              <Route path="/"          element={<Navigate to="/analyzer" replace />} />
              <Route path="/analyzer"  element={<AnalyzerPage />} />
              <Route path="/track-record" element={<TrackRecordPage />} />
              <Route path="/dashboard" element={<Navigate to="/track-record" replace />} />
              <Route path="/log"       element={<LogPage />} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </BetProvider>
  );
}
