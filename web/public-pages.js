// Public canonical routes. Query-selected examples are Studio state, not separate pages.
export const collectionSlugs = ['bauhaus', 'outer-solar-system']
export const publicPagePaths = ['', 'artwork/', 'studio/', 'studio/cards/', 'studio/archives-design/', 'studio/letterform-commons/', 'studio/wikispeedia/', 'node-graph/', 'mcp/', 'mcp/live/',
  ...collectionSlugs.map(slug => 'examples/' + slug + '/')]
