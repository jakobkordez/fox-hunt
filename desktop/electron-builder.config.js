// How the program is packed: `npm run desktop:build` from the root, into desktop/out/.

import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

export default {
  appId: 'cc.jkob.foxhunt',
  productName: 'Fox Hunt',
  copyright: 'Jakob Kordež, MIT licence',
  // The one version is that of the root's package.json. The name is that of the folder in %APPDATA% too: started from source the program has another, and so saves of its own.
  extraMetadata: { version, productName: 'Fox Hunt' },
  directories: { output: 'out' },
  // What only a site needs stays out.
  files: ['main.js', { from: '../dist', to: 'dist', filter: ['**/*', '!robots.txt', '!sitemap.xml', '!share.jpg'] }],
  electronLanguages: ['en-US', 'sl'],
  electronFuses: {
    // Without these the program can be made to run other code than the game's, by its command line, the environment or a changed file.
    // `--remote-debugging-port` is none of them and works: the checks need it (CLAUDE.md).
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    grantFileProtocolExtraPrivileges: false,                              // no page here comes from a file
  },
  win: { target: [{ target: 'nsis', arch: 'x64' }, { target: 'portable', arch: 'x64' }], icon: '../public/icon-512.png' },
  // One click, for this user only: nothing is asked, neither where nor for whom, and no administrator is needed. What was saved stays when the program is removed.
  nsis: { oneClick: true, perMachine: false, differentialPackage: false, packElevateHelper: false, artifactName: `Fox-Hunt-Setup-${version}.exe` },
  // It unpacks itself at every start and cleans up after itself. `true`: each start into a folder of its own (the option's own description says `false`, its code does not).
  // In one common folder a second start would delete files from under the running game.
  portable: { unpackDirName: true, artifactName: `Fox-Hunt-Portable-${version}.exe` },
  publish: null,                                                          // nothing is uploaded from here: .github/workflows/desktop.yml does that
};
