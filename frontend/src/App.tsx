import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { RealtimeProvider } from './context/RealtimeContext';
import { ToastProvider } from './context/ToastContext';
import { ThemeProvider } from './context/ThemeContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { ErpLayout } from './components/ErpLayout';
import { ErrorBoundary } from './components/ui';

// Pages
import { Landing } from './pages/Landing';
import { Login } from './pages/Login';

// Admin & Audit Pages
import { Dashboard } from './pages/admin/Dashboard';
import { Parts } from './pages/admin/Parts';
import { PartDetail } from './pages/admin/PartDetail';
import { Inventory } from './pages/admin/Inventory';
import { LabelGenerator } from './pages/admin/LabelGenerator';
import { Shipments } from './pages/admin/Shipments';
import { ShipmentDetail } from './pages/admin/ShipmentDetail';
import { ScanLogs } from './pages/admin/ScanLogs';
import { UsersPage } from './pages/admin/Users';
import { AlertsPage } from './pages/admin/Alerts';
import { Reports } from './pages/admin/Reports';
import { SettingsPage } from './pages/admin/Settings';
import { BusinessParties } from './pages/admin/BusinessParties';
import { PartCatalogue } from './pages/admin/PartCatalogue';
import { StockMovementsPage } from './pages/admin/StockMovementsPage';
import { SecurityLogPage } from './pages/admin/SecurityLog';

// Account security & portal pages
import { ChangePasswordPage } from './pages/ChangePassword';
import { ResetPasswordPage } from './pages/ResetPassword';
import { Register } from './pages/Register';
import { ProfilePage } from './pages/Profile';
import {
  AccountSuspendedPage,
  UnauthorizedPage,
} from './pages/AccountStatusPages';

// Operations Portal Pages
import { StaffDashboard } from './pages/operations/StaffDashboard';
import { InwardOperations } from './pages/operations/InwardOperations';
import { OutwardOperations } from './pages/operations/OutwardOperations';

// Scanner & Part Passport Pages
import { ScanHome } from './pages/scan/ScanHome';
import { PartInfoPage } from './pages/scan/PartInfoPage';
import { ItemDetail } from './pages/scan/ItemDetail';
import { ActionDispatch } from './pages/scan/ActionDispatch';
import { ActionReceive } from './pages/scan/ActionReceive';
import { ActionInspect } from './pages/scan/ActionInspect';
import { BatchScan } from './pages/scan/BatchScan';
import { MyHistory } from './pages/scan/MyHistory';

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <AuthProvider>
        <RealtimeProvider>
          <ToastProvider>
            <BrowserRouter>
            <ErrorBoundary fallbackTitle="Application Error">
            <Routes>
              {/* Public routes */}
              <Route path="/" element={<Landing />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/scan/login" element={<Login />} />
              <Route path="/account-suspended" element={<AccountSuspendedPage />} />
              <Route path="/unauthorized" element={<UnauthorizedPage />} />
              {/* Public: complete a password reset with an administrator-issued token */}
              <Route path="/reset-password" element={<ResetPasswordPage />} />

              {/* Account security (any signed-in role, including when a password change is mandatory) */}
              <Route element={<ProtectedRoute allowedRoles={['staff', 'operator', 'admin', 'viewer']} />}>
                <Route path="/change-password" element={<ChangePasswordPage />} />
              </Route>

              {/* Digital Part Passport & Profile (All Authenticated Roles inside unified ERP shell) */}
              <Route element={<ProtectedRoute allowedRoles={['staff', 'operator', 'admin', 'viewer']} />}>
                <Route element={<ErpLayout />}>
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route path="/parts/:uid" element={<PartInfoPage />} />
                </Route>
              </Route>

              {/* Operational Hub Routes (Staff, Operator, Admin inside unified ERP shell) */}
              <Route element={<ProtectedRoute allowedRoles={['staff', 'operator', 'admin']} />}>
                <Route element={<ErpLayout />}>
                  <Route path="/operations" element={<StaffDashboard />} />
                  <Route path="/operations/inward" element={<InwardOperations />} />
                  <Route path="/operations/outward" element={<OutwardOperations />} />
                  <Route path="/operations/parts" element={<Parts />} />
                  <Route path="/operations/labels" element={<LabelGenerator />} />
                </Route>
              </Route>

              {/* Scanner Portal Routes (Staff, Operator, Admin inside unified ERP shell) */}
              <Route element={<ProtectedRoute allowedRoles={['staff', 'operator', 'admin']} />}>
                <Route element={<ErpLayout />}>
                  <Route path="/scan" element={<ScanHome />} />
                  <Route path="/scan/labels" element={<Navigate to="/operations/labels" replace />} />
                  <Route path="/scan/part/:partId" element={<PartInfoPage />} />
                  <Route path="/scan/item" element={<ItemDetail />} />
                  <Route path="/scan/dispatch" element={<ActionDispatch />} />
                  <Route path="/scan/receive" element={<ActionReceive />} />
                  <Route path="/scan/inspect" element={<ActionInspect />} />
                  <Route path="/scan/batch" element={<BatchScan />} />
                  <Route path="/scan/my-history" element={<MyHistory />} />
                </Route>
              </Route>

              {/* Admin Portal Routes */}
              <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
                <Route path="/admin" element={<ErpLayout />}>
                  <Route index element={<Navigate to="/admin/dashboard" replace />} />
                  <Route path="dashboard" element={<Dashboard />} />
                  <Route path="parties" element={<BusinessParties />} />
                  <Route path="catalogue" element={<PartCatalogue />} />
                  <Route path="stock-movements" element={<StockMovementsPage />} />
                  <Route path="inward-dcs" element={<Navigate to="/operations/inward" replace />} />
                  <Route path="outward-dcs" element={<Navigate to="/operations/outward" replace />} />
                  <Route path="parts" element={<Parts />} />
                  <Route path="parts/:id" element={<PartDetail />} />
                  <Route path="part-units/:partId" element={<PartInfoPage />} />
                  <Route path="inventory" element={<Inventory />} />
                  <Route path="labels" element={<Navigate to="/operations/labels" replace />} />
                  <Route path="shipments" element={<Shipments />} />
                  <Route path="shipments/:id" element={<ShipmentDetail />} />
                  <Route path="scan-logs" element={<ScanLogs />} />
                  <Route path="locations" element={<Navigate to="/admin/inventory" replace />} />
                  <Route path="users" element={<UsersPage />} />
                  <Route path="alerts" element={<AlertsPage />} />
                  <Route path="reports" element={<Reports />} />
                  <Route path="security" element={<SecurityLogPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                </Route>
              </Route>

              {/* Viewer Portal Routes (Read-only v2 audit & traceability) */}
              <Route element={<ProtectedRoute allowedRoles={['viewer', 'admin']} />}>
                <Route path="/viewer" element={<ErpLayout />}>
                  <Route index element={<Navigate to="/viewer/dashboard" replace />} />
                  <Route path="dashboard" element={<Dashboard />} />
                  <Route path="parts" element={<Parts />} />
                  <Route path="parts/:id" element={<PartDetail />} />
                  <Route path="inventory" element={<Inventory />} />
                  <Route path="inward-dcs" element={<InwardOperations />} />
                  <Route path="outward-dcs" element={<OutwardOperations />} />
                  <Route path="stock-movements" element={<StockMovementsPage />} />
                  <Route path="catalogue" element={<PartCatalogue />} />
                  <Route path="parties" element={<BusinessParties />} />
                  <Route path="shipments" element={<Shipments />} />
                  <Route path="shipments/:id" element={<ShipmentDetail />} />
                  <Route path="scan-logs" element={<ScanLogs />} />
                  <Route path="reports" element={<Reports />} />
                </Route>
              </Route>

              {/* Fallback */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </ErrorBoundary>
          </BrowserRouter>
        </ToastProvider>
      </RealtimeProvider>
    </AuthProvider>
    </ThemeProvider>
  );
};
