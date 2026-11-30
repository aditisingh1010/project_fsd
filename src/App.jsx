import { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import Signup from './pages/Signup.jsx';

const MyTickets = lazy(() => import('./pages/MyTickets.jsx'));
const MetroTicketVerification = lazy(() => import('./pages/MetroTicketVerification.jsx'));

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <Suspense fallback={<p className="p-8 text-center text-sm font-bold" role="status">Loading Campus Scout…</p>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/tickets" element={<MyTickets />} />
            <Route path="/tickets/:ticketId" element={<MyTickets />} />
            <Route path="/admin/metro-tickets/verify" element={<MetroTicketVerification />} />
          </Routes>
        </Suspense>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
