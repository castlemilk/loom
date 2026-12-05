'use client'

import { useEffect, useRef, useState } from 'react'
import { mountArchiveDemo } from '../../../../demo/archives-design/view.js'
import '../../../../demo/archives-design/archive.css'
import { AtlasShell } from '../../atlas-shell'
import { fetchGraphFile, homeURL } from '../../../site'

export default function ArchiveView() {
  const host = useRef(null)
  const [status, setStatus] = useState('Loading Archives Design…')
  useEffect(() => {
    const controller = new AbortController()
    const base = new URL(homeURL + 'examples/archives-design/', location.origin)
    let demo
    fetchGraphFile(new URL('corpus.json', base), controller.signal).then(data => {
      if (controller.signal.aborted) return
      demo = mountArchiveDemo(host.current, data, base, new URL('layout-worker.js', base))
      setStatus('')
    }).catch(error => {
      if (!controller.signal.aborted) {
        host.current.replaceChildren()
        setStatus(error.message)
      }
    })
    return () => { controller.abort(); demo?.destroy() }
  }, [])
  return <AtlasShell name="archives-design/">
    <main className="loom-archive">
      {status && <header className="la-header"><div>
        <h1>Archives Design</h1><p role="status">{status}</p>
      </div></header>}
      <div ref={host} />
    </main>
  </AtlasShell>
}
