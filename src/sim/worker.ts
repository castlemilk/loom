import { startLayoutWorker } from './worker-runtime.js'

startLayoutWorker(self as unknown as Parameters<typeof startLayoutWorker>[0])
