import { defineConfig, loadEnv, type PluginOption } from 'vite'
import react from '@vitejs/plugin-react-swc'
import EnvironmentPlugin from 'vite-plugin-environment'
import { visualizer } from 'rollup-plugin-visualizer'
import firebaseConfig from './firebase.json' with { type: 'json' }
// Import our custom Sass plugin (TypeScript version)
import sassPlugin from './vite-sass-plugin'
// Import our custom CSP plugin
import cspPlugin, { getContentSecurityPolicy } from './vite-csp-plugin'

const previewHeaders = Object.fromEntries(
  firebaseConfig.hosting.headers
    .flatMap(({ headers }) => headers)
    .filter(({ key }) =>
      [
        'Content-Security-Policy',
        'Content-Security-Policy-Report-Only',
        'X-Frame-Options',
      ].includes(key)
    )
    .map(({ key, value }) => [key, value])
)

const envDefaults = {
  VITE_APP_TITLE: '',
  VITE_CF_DOMAIN: '',
  VITE_USER_POOL_ID: '',
  VITE_USER_POOL_CLIENT_ID: '',
  VITE_AWS_REGION: '',
  VITE_IDP_ENABLED: 'false',
  VITE_COGNITO_DOMAIN: '',
  VITE_COGNITO_REDIRECT_SIGN_IN: '',
  VITE_COGNITO_REDIRECT_SIGN_OUT: '',
  VITE_FIREBASE_API_KEY: '',
  VITE_FIREBASE_AUTH_DOMAIN: '',
  VITE_FIREBASE_PROJECT_ID: '',
  VITE_FIREBASE_STORAGE_BUCKET: '',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '',
  VITE_FIREBASE_APP_ID: '',
  VITE_FIREBASE_DATABASE_URL: '',
  VITE_FIREBASE_MEASUREMENT_ID: '',
  VITE_FIREBASE_FIRESTORE_CHAT: '',
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  define: {
    'process.env': {},
    // prettier-ignore
    global: ({}),
    // prettier-ignore
    _global: ({}),
  },
  resolve: {
    alias: {
      '@': '/src',
    },
  },
  css: {
    // Keep minimal configuration here as our plugin will handle Sass
    preprocessorOptions: {
      scss: {},
    },
  },
  plugins: [
    // Add CSP plugin first to ensure headers are set
    cspPlugin(getContentSecurityPolicy(loadEnv(mode, process.cwd(), 'VITE_'))),
    // Add our custom Sass plugin with debugging enabled only in development
    sassPlugin({
      outputStyle:
        process.env.NODE_ENV === 'production' ? 'compressed' : 'expanded',
      debug: process.env.NODE_ENV !== 'production',
    }),
    react(),
    EnvironmentPlugin(envDefaults),
    visualizer() as PluginOption,
  ],
  server: {
    watch: {
      ignored: ['**/coverage/**'],
    },
  },
  preview: {
    headers: previewHeaders,
  },
  appType: 'spa',
}))
