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
  // Music: YouTube videos played in the visible YouTube player inside the music panel.
  // Either a playlist ID ("PL…") or a list of { id: 'VIDEO_ID', title: 'Shown in the track list' }.
  // With neither, the music button is hidden.
  music: {
    playlistId: '',
    tracks: [
      { id: 'Q7zrsZrbDhM', title: 'Your Own Personal Universe' },
    ],
  },
};
