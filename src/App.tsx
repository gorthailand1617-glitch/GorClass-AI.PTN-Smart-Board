import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ControllerPage } from './pages/ControllerPage';
import { LandingPage } from './pages/LandingPage';
import { StagePage } from './pages/StagePage';
import { StudentPage } from './pages/StudentPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/controller" element={<ControllerPage />} />
        <Route path="/stage" element={<StagePage />} />
        <Route path="/stage/:pin" element={<StagePage />} />
        <Route path="/join" element={<StudentPage />} />
        <Route path="/join/:pin" element={<StudentPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
