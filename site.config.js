/**
 * Site-wide settings, read by the page (src/), the HTML template (vite.config.js)
 * and the static page generator (scripts/prerender.mjs).
 */
export default {
  url: 'https://www.arthurandreazzamarinho.com',
  name: 'Arthur Andreazza Marinho',
  // Shown in the browser tab, search results and link previews (aim for under 60 characters).
  title: 'Arthur Andreazza Marinho — recommender systems and graph learning',
  // Search results and link previews show about 150 characters.
  description: 'Computer Science MSc student at UNESP working on recommender systems, graph neural networks and manifold learning. Projects, papers and notes as a graph.',
  jobTitle: 'MSc student in Computer Science',
  affiliation: 'São Paulo State University (UNESP)',
  // Profiles listed in the structured data that search engines read (GitHub, LinkedIn, Google Scholar, ORCID…).
  sameAs: ['https://github.com/Concius'],
  locale: 'en',
  // The page that opens when someone lands on "/". Set to null to start on the bare graph.
  openOnStart: 'home',
  // Music: audio files you are allowed to publish (your own, public domain or Creative Commons).
  // Put the files in public/music/ and list them here. The player stays hidden while the list is empty.
  // Each track: { src: '/music/file.mp3', title, artist, license, licenseUrl, sourceUrl, cover? ('/music/file.jpg') }
  music: {
    autoplay: true, // starts on the visitor's first click or key press; they can turn it off in Settings
    tracks: [],
  },
};
