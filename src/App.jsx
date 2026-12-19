import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { BetProvider } from './context/BetContext';
import { FavProvider } from './context/FavContext';
import Sidebar from './components/Sidebar';
import Splash from './components/Splash';
import AnalyzerPage  from './pages/AnalyzerPage';
import LogPage       from './pages/LogPage';
import TrackRecordPage from './pages/TrackRecordPage';
import FavouritesPage from './pages/FavouritesPage';
import './index.css';

export default function App() {
  return (
    <BetProvider>
    <FavProvider>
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
              <Route path="/favourites" element={<FavouritesPage />} />
              <Route path="/log"       element={<LogPage />} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </FavProvider>
    </BetProvider>
  );
}
