import React from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { DownloadPopupWindow } from './components/DownloadPopupWindow'

const isPopup =
  window.location.hash.includes('download-popup') ||
  window.location.search.includes('download-popup')

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary fallbackTitle="Snipr Interface Recovery">
      {isPopup ? <DownloadPopupWindow /> : <App />}
    </ErrorBoundary>
  </React.StrictMode>
)
