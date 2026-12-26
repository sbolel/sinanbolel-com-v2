import { createBrowserRouter, replace, type RouteObject } from 'react-router'
import RootProvider from '@/Root'
import ErrorBoundary from '@/components/ErrorBoundary'
import Fallback from '@/components/SimpleLoadingFallback'
import { RouteIds, Routes } from '@/router/constants'
import RouteAccessibility from '@/router/RouteAccessibility'
import AppLayout from '@/layouts/AppLayout/AppLayout'
import AuthLayout from '@/layouts/AuthLayout'
import dashboardLoader from '@/views/Dashboard/Dashboard.loader'

export const appRoutes: RouteObject[] = [
  {
    path: Routes.ROOT,
    element: <RouteAccessibility />,
    hydrateFallbackElement: <Fallback />,
    children: [
      {
        id: RouteIds.ROOT,
        element: <RootProvider />,
        errorElement: <ErrorBoundary />,
        children: [
          {
            id: RouteIds.HOME,
            index: true,
            lazy: async () => ({
              Component: (await import('@/views/Home/Home')).default,
            }),
          },
          {
            id: RouteIds.AUTH,
            path: Routes.AUTH,
            element: <AuthLayout />,
            children: [
              { index: true, loader: () => replace(Routes.AUTH_LOGIN) },
              {
                id: RouteIds.LOGIN,
                path: RouteIds.LOGIN,
                lazy: async () => ({
                  Component: (await import('@/views/SignIn/SignIn')).default,
                }),
              },
              {
                id: RouteIds.LOGOUT,
                path: RouteIds.LOGOUT,
                lazy: async () => ({
                  Component: (await import('@/views/SignOut/SignOut')).default,
                }),
              },
            ],
          },
          {
            path: Routes.DASHBOARD,
            id: RouteIds.PROTECTED,
            element: <AppLayout />,
            loader: dashboardLoader,
            children: [
              {
                id: RouteIds.DASHBOARD,
                index: true,
                lazy: async () => ({
                  Component: (await import('@/views/Dashboard/Dashboard'))
                    .default,
                }),
              },
            ],
          },
          {
            id: RouteIds.NOT_FOUND,
            path: Routes.NOT_FOUND,
            lazy: async () => ({
              Component: (await import('@/views/NotFound/NotFound')).default,
            }),
          },
          { path: '*', loader: () => replace(Routes.NOT_FOUND) },
        ],
      },
    ],
  },
]

export default function createAppRouter() {
  return createBrowserRouter(appRoutes)
}
