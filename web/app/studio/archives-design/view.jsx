'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { mountArchiveDemo } from '../../../../demo/archives-design/view.js'
import '../../../../demo/archives-design/archive.css'
import { AtlasShell } from '../../atlas-shell'
import { fetchGraphFile, homeURL } from '../../../site'

export default function ArchiveView({ collection = 'archives-design', title = 'Archives Design' }) {
  const host = useRef(null)
  const [corpus, setCorpus] = useState(null)
  const [status, setStatus] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const base = new URL(homeURL + 'examples/archives-design/', location.origin)
    fetchGraphFile(new URL(homeURL + 'examples/' + collection + '/corpus.json', location.origin), controller.signal).then(data => {
      if (!controller.signal.aborted) setCorpus({ data, base })
    }).catch(error => {
      if (!controller.signal.aborted) setStatus(error.message)
    })
    return () => controller.abort()
  }, [collection])
  useLayoutEffect(() => {
    if (!corpus) return
    const { data, base } = corpus
    try {
      const demo = mountArchiveDemo(host.current, data, base, new URL('layout-worker.js', base))
      return () => demo.destroy()
    } catch (error) {
      host.current.replaceChildren()
      setStatus(error.message)
      setCorpus(null)
    }
  }, [corpus])
  return <AtlasShell name={collection + '/'}>
    <main className="loom-archive">
      {corpus ? <div ref={host} /> : <header className="la-header"><div>
        <h1>{title}</h1><p role="status">{status || `Loading ${title}…`}</p>
      </div></header>}
    </main>
  </AtlasShell>
}
