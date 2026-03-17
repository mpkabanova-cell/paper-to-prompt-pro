import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, Navigate } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import AuthPage from "./pages/AuthPage";
import TeacherDashboard from "./pages/TeacherDashboard";
import StudentDashboard from "./pages/StudentDashboard";
import AdminDashboard from "./pages/AdminDashboard";
import ClassesPage from "./pages/ClassesPage";
import CreateAssignment from "./pages/CreateAssignment";
import AssignmentsPage from "./pages/AssignmentsPage";
import ResultsPage from "./pages/ResultsPage";
import AnalyticsPage from "./pages/AnalyticsPage";
import StudentTask from "./pages/StudentTask";
import JoinClass from "./pages/JoinClass";
import JoinTeacher from "./pages/JoinTeacher";
import StudentsPage from "./pages/StudentsPage";
import OcrUpload from "./pages/OcrUpload";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

function AppRoutes() {
  const { user, role, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-12 h-12 rounded-2xl gradient-hero animate-bounce-soft" />
      </div>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/join-teacher/:inviteCode" element={<JoinTeacher />} />
        <Route path="*" element={<Navigate to="/auth" replace />} />
      </Routes>
    );
  }

  if (role === 'admin') {
    return (
      <Routes>
        <Route path="/" element={<AdminDashboard />} />
        <Route path="/auth" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    );
  }

  if (role === 'student') {
    return (
      <Routes>
        <Route path="/" element={<StudentDashboard />} />
        <Route path="/join" element={<JoinClass />} />
        <Route path="/join-teacher/:inviteCode" element={<JoinTeacher />} />
        <Route path="/task/:publicationId" element={<StudentTask />} />
        <Route path="/auth" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<TeacherDashboard />} />
      <Route path="/classes" element={<ClassesPage />} />
      <Route path="/students" element={<StudentsPage />} />
      <Route path="/create" element={<CreateAssignment />} />
      <Route path="/edit/:assignmentId" element={<CreateAssignment />} />
      <Route path="/assignments" element={<AssignmentsPage />} />
      <Route path="/analytics" element={<AnalyticsPage />} />
      <Route path="/ocr" element={<OcrUpload />} />
      <Route path="/results/:assignmentId" element={<ResultsPage />} />
      <Route path="/auth" element={<Navigate to="/" replace />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
