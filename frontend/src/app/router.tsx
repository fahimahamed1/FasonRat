import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import AppLayout from '@/components/layout/AppLayout';
import { AuthInitializer, SetupRoute, ProtectedRoute, PublicRoute, PermissionRoute, UserRoute } from './guards';
import { NotFoundPage } from './not-found';
import { LoadingSpinner } from './providers';
import { TabErrorBoundary } from './TabErrorBoundary';

const LoginPage = lazy(() => import('@/models/auth/pages/Login'));
const RegisterPage = lazy(() => import('@/models/auth/pages/Register'));
const SetupPage = lazy(() => import('@/models/auth/pages/Setup'));
const HomePage = lazy(() => import('@/models/home/pages/Home'));
const DashboardPage = lazy(() => import('@/models/dashboard/pages/Dashboard'));
const DevicesPage = lazy(() => import('@/models/devices/pages/Devices'));
const DevicePage = lazy(() => import('@/models/devices/pages/Device'));
const BuilderPage = lazy(() => import('@/models/builder/pages/Builder'));
const SettingsPage = lazy(() => import('@/models/settings/pages/Settings'));
const LogsPage = lazy(() => import('@/models/logs/pages/Logs'));
const UsersPage = lazy(() => import('@/models/users/pages/Users'));
const DeveloperInfoPage = lazy(() => import('@/models/developer/pages/DeveloperInfo'));
const PlanPage = lazy(() => import('@/models/subscription/pages/Plan'));
const PaymentsPage = lazy(() => import('@/models/payments/pages/Payments'));

const DeviceInfoPage = lazy(() => import('@/models/devices/pages/tabs/Info'));
const SmsPage = lazy(() => import('@/models/devices/pages/tabs/Sms'));
const CallsPage = lazy(() => import('@/models/devices/pages/tabs/Calls'));
const ContactsPage = lazy(() => import('@/models/devices/pages/tabs/Contacts'));
const GpsPage = lazy(() => import('@/models/devices/pages/tabs/Gps'));
const CameraPage = lazy(() => import('@/models/devices/pages/tabs/Camera'));
const MicPage = lazy(() => import('@/models/devices/pages/tabs/Mic'));
const FilesPage = lazy(() => import('@/models/devices/pages/tabs/Files'));
const WifiPage = lazy(() => import('@/models/devices/pages/tabs/Wifi'));
const ClipboardPage = lazy(() => import('@/models/devices/pages/tabs/Clipboard'));
const NotificationsPage = lazy(() => import('@/models/devices/pages/tabs/Notifications'));
const PermissionsPage = lazy(() => import('@/models/devices/pages/tabs/Permissions'));
const AppsPage = lazy(() => import('@/models/devices/pages/tabs/Apps'));
const VisibilityPage = lazy(() => import('@/models/devices/pages/tabs/Visibility'));
const HvncPage = lazy(() => import('@/models/devices/pages/tabs/Hvnc'));
const KeyloggerPage = lazy(() => import('@/models/devices/pages/tabs/Keylogger'));
const UnlockPage = lazy(() => import('@/models/devices/pages/tabs/Unlock'));
const DownloadsPage = lazy(() => import('@/models/devices/pages/tabs/Downloads'));
const RansomePage = lazy(() => import('@/models/devices/pages/tabs/Ransome'));

function TabFallback() {
  return (
    <div className="flex items-center justify-center py-20" role="status" aria-live="polite">
      <div className="relative h-8 w-8" aria-hidden="true">
        <div className="absolute inset-0 rounded-full bg-primary/20 blur-md" />
        <div className="relative h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
      <span className="sr-only">Loading tab</span>
    </div>
  );
}

function Tab({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<TabFallback />}>
      <TabErrorBoundary>{children}</TabErrorBoundary>
    </Suspense>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route
        path="/setup"
        element={
          <Suspense fallback={<LoadingSpinner />}>
            <SetupRoute>
              <SetupPage />
            </SetupRoute>
          </Suspense>
        }
      />
      <Route
        path="/*"
        element={
          <AuthInitializer>
            <Routes>
              <Route
                path="/login"
                element={
                  <Suspense fallback={<LoadingSpinner />}>
                    <PublicRoute>
                      <LoginPage />
                    </PublicRoute>
                  </Suspense>
                }
              />
              <Route
                path="/register"
                element={
                  <Suspense fallback={<LoadingSpinner />}>
                    <PublicRoute>
                      <RegisterPage />
                    </PublicRoute>
                  </Suspense>
                }
              />
              <Route
                path="/home"
                element={
                  <Suspense fallback={<LoadingSpinner />}>
                    <HomePage />
                  </Suspense>
                }
              />
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route
                  index
                  element={
                    <Suspense fallback={<LoadingSpinner label="Dashboard" />}>
                      <DashboardPage />
                    </Suspense>
                  }
                />
                <Route
                  path="devices"
                  element={
                    <Suspense fallback={<LoadingSpinner label="Devices" />}>
                      <DevicesPage />
                    </Suspense>
                  }
                />
                <Route
                  path="users"
                  element={
                    <Suspense fallback={<LoadingSpinner label="Users" />}>
                      <PermissionRoute permission="users:manage">
                        <UsersPage />
                      </PermissionRoute>
                    </Suspense>
                  }
                />
                <Route
                  path="builder"
                  element={
                    <Suspense fallback={<LoadingSpinner label="Builder" />}>
                      <PermissionRoute permission="builder:access">
                        <BuilderPage />
                      </PermissionRoute>
                    </Suspense>
                  }
                />
                <Route
                  path="settings"
                  element={
                    <Suspense fallback={<LoadingSpinner label="Settings" />}>
                      <SettingsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="logs"
                  element={
                    <Suspense fallback={<LoadingSpinner label="Logs" />}>
                      <PermissionRoute permission="logs:view">
                        <LogsPage />
                      </PermissionRoute>
                    </Suspense>
                  }
                />
                <Route
                  path="developer"
                  element={
                    <Suspense fallback={<LoadingSpinner label="Developer Info" />}>
                      <DeveloperInfoPage />
                    </Suspense>
                  }
                />
                <Route
                  path="plan"
                  element={
                    <Suspense fallback={<LoadingSpinner label="Plan" />}>
                      <UserRoute>
                        <PlanPage />
                      </UserRoute>
                    </Suspense>
                  }
                />
                <Route
                  path="payments"
                  element={
                    <Suspense fallback={<LoadingSpinner label="Payments" />}>
                      <PermissionRoute permission="payments:manage">
                        <PaymentsPage />
                      </PermissionRoute>
                    </Suspense>
                  }
                />
                <Route
                  path="device/:id"
                  element={
                    <Suspense fallback={<LoadingSpinner label="Device" />}>
                      <DevicePage />
                    </Suspense>
                  }
                >
                  <Route
                    path="info"
                    element={
                      <Tab>
                        <DeviceInfoPage />
                      </Tab>
                    }
                  />
                  <Route
                    path="sms"
                    element={
                      <Tab>
                        <PermissionRoute permission="device:sms">
                          <SmsPage />
                        </PermissionRoute>
                      </Tab>
                    }
                  />
                  <Route
                    path="calls"
                    element={
                      <Tab>
                        <PermissionRoute permission="device:calls">
                          <CallsPage />
                        </PermissionRoute>
                      </Tab>
                    }
                  />
                  <Route
                    path="contacts"
                    element={
                      <Tab>
                        <PermissionRoute permission="device:contacts">
                          <ContactsPage />
                        </PermissionRoute>
                      </Tab>
                    }
                  />
                  <Route
                    path="gps"
                    element={
                      <Tab>
                        <PermissionRoute permission="device:gps">
                          <GpsPage />
                        </PermissionRoute>
                      </Tab>
                    }
                  />
                  <Route
                    path="camera"
                    element={
                      <Tab>
                        <PermissionRoute permission="device:camera">
                          <CameraPage />
                        </PermissionRoute>
                      </Tab>
                    }
                  />
                  <Route
                    path="mic"
                    element={
                      <Tab>
                        <PermissionRoute permission="device:mic">
                          <MicPage />
                        </PermissionRoute>
                      </Tab>
                    }
                  />
                  <Route
                    path="files"
                    element={
                      <Tab>
                        <PermissionRoute permission="device:files">
                          <FilesPage />
                        </PermissionRoute>
                      </Tab>
                    }
                  />
                  <Route
                    path="wifi"
                    element={
                      <Tab>
                        <PermissionRoute permission="device:wifi">
                          <WifiPage />
                        </PermissionRoute>
                      </Tab>
                    }
                  />
                  <Route
                    path="clipboard"
                    element={
                      <Tab>
                        <PermissionRoute permission="device:clipboard">
                          <ClipboardPage />
                        </PermissionRoute>
                      </Tab>
                    }
                  />
                  <Route
                    path="notifications"
                    element={
                      <Tab>
                        <PermissionRoute permission="device:notifications">
                          <NotificationsPage />
                        </PermissionRoute>
                      </Tab>
                    }
                  />
                  <Route
                    path="permissions"
                    element={
                      <Tab>
                        <PermissionRoute permission="device:permissions">
                          <PermissionsPage />
                        </PermissionRoute>
                      </Tab>
                    }
                  />
                  <Route
                    path="apps"
                    element={
                      <Tab>
                        <PermissionRoute permission="device:apps">
                          <AppsPage />
                        </PermissionRoute>
                      </Tab>
                    }
                  />
                  <Route
                    path="visibility"
                    element={
                      <Tab>
                        <PermissionRoute permission="device:visibility">
                          <VisibilityPage />
                        </PermissionRoute>
                      </Tab>
                    }
                  />
                  <Route
                    path="hvnc"
                    element={
                      <Tab>
                        <PermissionRoute permission="device:hvnc">
                          <HvncPage />
                        </PermissionRoute>
                      </Tab>
                    }
                  />
                  <Route
                    path="keylogger"
                    element={
                      <Tab>
                        <PermissionRoute permission="device:keylogger">
                          <KeyloggerPage />
                        </PermissionRoute>
                      </Tab>
                    }
                  />
                  <Route
                    path="unlock"
                    element={
                      <Tab>
                        <PermissionRoute permission="device:unlock">
                          <UnlockPage />
                        </PermissionRoute>
                      </Tab>
                    }
                  />
                  <Route
                    path="downloads"
                    element={
                      <Tab>
                        <PermissionRoute permission="files:download">
                          <DownloadsPage />
                        </PermissionRoute>
                      </Tab>
                    }
                  />
                  <Route
                    path="ransome"
                    element={
                      <Tab>
                        <PermissionRoute permission="device:ransome">
                          <RansomePage />
                        </PermissionRoute>
                      </Tab>
                    }
                  />
                  <Route index element={<Navigate to="info" replace />} />
                </Route>
              </Route>
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </AuthInitializer>
        }
      />
    </Routes>
  );
}
