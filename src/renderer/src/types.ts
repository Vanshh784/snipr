export * from '../../shared/types'
import { ProjectDestination, DownloadMode } from '../../shared/types'

export interface ActiveQueueItem {
  id: string
  url: string
  title: string
  channel: string
  thumbnail: string
  mode: DownloadMode
  quality?: string
  trimRange?: { start: number; end: number }
  status: 'pending' | 'downloading' | 'processing' | 'completed' | 'error' | 'cancelled'
  progress: number
  speed: string
  eta: string
  downloadedSize: string
  totalSize: string
  outputPath?: string
  styleframesDir?: string
  error?: string
  destination?: ProjectDestination
}
