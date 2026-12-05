import ArchiveView from './view'
import { pageMetadata } from '../../../metadata'
import { studioURL } from '../../../site'

export const metadata = pageMetadata({
  path: studioURL + 'archives-design/',
  title: 'Archives Design artwork graph · Loom Studio',
  description: 'Browse an indexed snapshot of Archives Design with artwork cards, metadata filters and a searchable list.',
})

export default function Page() {
  return <ArchiveView />
}
