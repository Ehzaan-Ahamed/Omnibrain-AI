import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/lib/auth';
import { AppShell } from '@/components/layout/AppShell';
import { PageLoader } from '@/components/ui/Primitives';
import { LandingPage } from '@/pages/LandingPage';
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from '@/pages/AuthPages';
import { CommandCenterPage } from '@/pages/CommandCenterPage';
import { PlaygroundPage } from '@/pages/PlaygroundPage';
import { ComparePage } from '@/pages/ComparePage';
import { ConsensusPage } from '@/pages/ConsensusPage';
import { DebatePage } from '@/pages/DebatePage';
import { BenchmarksPage } from '@/pages/BenchmarksPage';
import { ModelsPage } from '@/pages/ModelsPage';
import { RouterPage } from '@/pages/RouterPage';
import { ResearchPage } from '@/pages/ResearchPage';
import { ApiStudioPage } from '@/pages/ApiStudioPage';
import { UsagePage } from '@/pages/UsagePage';
import { SettingsPage } from '@/pages/SettingsPage';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen bg-canvas flex items-center justify-center"><PageLoader /></div>;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          <Route
            element={
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            }
          >
            <Route path="/dashboard" element={<CommandCenterPage />} />
            <Route path="/playground" element={<PlaygroundPage />} />
            <Route path="/compare" element={<ComparePage />} />
            <Route path="/compare/:sessionId" element={<ComparePage />} />
            <Route path="/consensus" element={<ConsensusPage />} />
            <Route path="/consensus/:sessionId" element={<ConsensusPage />} />
            <Route path="/debate" element={<DebatePage />} />
            <Route path="/debate/:debateId" element={<DebatePage />} />
            <Route path="/benchmarks" element={<BenchmarksPage />} />
            <Route path="/models" element={<ModelsPage />} />
            <Route path="/router" element={<RouterPage />} />
            <Route path="/research" element={<ResearchPage />} />
            <Route path="/api-studio" element={<ApiStudioPage />} />
            <Route path="/usage" element={<UsagePage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
