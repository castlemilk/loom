import ArchiveView from '../archives-design/view'
import { pageMetadata } from '../../../metadata'
import { studioURL } from '../../../site'

export const metadata = pageMetadata({
  path: studioURL + 'letterform-commons/',
  title: 'Letterform Archive on Flickr Commons · Loom Studio',
  description: 'Explore recent Letterform Archive photos in a graph and searchable list, with foundries, dates, tags, and source links.',
})

export default function Page() {
  return <ArchiveView collection="letterform-commons" title="Letterform Archive" />
}
