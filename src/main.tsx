/**
 * The entry point for application
 * @module main
 */
import * as React from 'react'
import * as ReactDOMClient from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import CONFIG from '@/utils/config'
import createAppRouter from '@/router/router'
import { Routes } from '@/router/constants'
import configureCognito from '@/utils/configureCognito'
import onPerfEntry from '@/utils/onPerfEntry'
import { SIGN_IN_GREETING } from '@/locales/en'
import '@/sass/style.scss'

// IIFE that initializes the root node and renders the application.
;(async function () {
  configureCognito((result) => {
    // Wait for router creation even if the auth event is delivered synchronously.
    queueMicrotask(() => {
      if (
        result === 'signed-in' &&
        router.state.location.pathname === Routes.DASHBOARD
      ) {
        return
      }

      void router.navigate(
        result === 'signed-in' ? Routes.DASHBOARD : Routes.AUTH_LOGIN,
        {
          replace: true,
          state: { federatedSignInFailed: result === 'failed' },
        }
      )
    })
  })
  const router = createAppRouter()
  // create the root element in the DOM
  const rootElement = document.getElementById('root') as HTMLElement

  // create the React root node and render the application
  ReactDOMClient.createRoot(rootElement).render(
    <React.StrictMode>
      <RouterProvider router={router} />
    </React.StrictMode>
  )

  // if NODE_ENV is production, return early. otherwise, run dev tools.
  if (process.env.NODE_ENV === 'development') {
    console.debug(SIGN_IN_GREETING, CONFIG)

    // enable React performance measurement tools.
    // see https://create-react-app.dev/docs/measuring-performance/
    const { onCLS, onFCP, onINP, onLCP, onTTFB } = await import('web-vitals')

    onCLS(onPerfEntry)
    onFCP(onPerfEntry)
    onINP(onPerfEntry)
    onLCP(onPerfEntry)
    onTTFB(onPerfEntry)
  }
})()
