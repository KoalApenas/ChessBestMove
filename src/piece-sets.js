// Only the optional, bundled SVG sets. See NOTICES.md for their provenance.
const monge = {
  author: 'Maurizio Monge',
  license: 'MIT',
  url: 'https://github.com/maurimo/chess-art',
  licenseUrl: 'https://github.com/maurimo/chess-art/blob/18baed27e8a2a721f1d60e7e27452166b3e20c1b/LICENSE',
};

export const PIECE_SETS = [
  {
    id: 'chessnut', name: 'Chessnut', author: 'Alexis Luengas', license: 'Apache 2.0',
    url: 'https://github.com/LexLuengas/chessnut-pieces',
    licenseUrl: 'https://github.com/LexLuengas/chessnut-pieces/blob/2b8eaf14a31edad7e9deb53b1473e1d4857868a9/LICENSE.txt',
  },
  { id: 'fantasy', name: 'Fantasy', ...monge },
  { id: 'celtic', name: 'Celtic', ...monge },
  { id: 'spatial', name: 'Spatial', ...monge },
  {
    id: 'rhosgfx', name: 'RhosGFX', author: 'RhosGFX', license: 'CC0 1.0',
    url: 'https://rhosgfx.itch.io/vector-chess-pieces',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  },
];
