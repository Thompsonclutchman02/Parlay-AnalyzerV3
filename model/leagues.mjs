// Competitions the model learns from. Same list as the app (server/app.cjs).
// European cups matter even if you never bet them: they are the only games
// where clubs from different leagues meet, which is how the ratings learn
// that a mid-table Premier League side is stronger than a Belgian leader.
export const SLUGS = [
  'eng.1', 'eng.2', 'esp.1', 'ger.1', 'ita.1', 'fra.1', 'ned.1', 'por.1',
  'sco.1', 'bel.1', 'tur.1', 'uefa.champions', 'uefa.europa', 'uefa.europa.conf',
];
