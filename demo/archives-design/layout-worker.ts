import { startLayoutWorker } from '../../src/sim/worker-runtime.js'
import { separateArchiveCards } from './spacing.js'

startLayoutWorker(self as unknown as Parameters<typeof startLayoutWorker>[0], separateArchiveCards)
