import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { BetProvider } from './context/BetContext';
import Sidebar from './components/Sidebar';
import Splash from './components/Splash';
import AnalyzerPage  from './pages/AnalyzerPage';
import LogPage       from './pages/LogPage';
import DashboardPage from './pages/DashboardPage';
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
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/log"       element={<LogPage />} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </BetProvider>
  );
}
