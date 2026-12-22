const fs = require('fs');
const path = require('path');

function loadResedit() {
  try {
    return require('resedit');
  } catch {
    const ablDir = path.dirname(require.resolve('app-builder-lib'));
    return require(path.join(ablDir, '..', 'node_modules', 'resedit'));
  }
}

/**
 * electron-builder afterPack hook for Windows:
 * Embeds build/icon.ico and GOATEX MUSIC VersionInfo into GOATEX MUSIC.exe
 * cleanly using pure-JS `resedit` so it works even without winCodeSign
 * symlink privileges (`signAndEditExecutable: false`), before ElectronFramework
 * writes the PE asar integrity section.
 */
module.exports = async function afterPackWin(context) {
  if (context.electronPlatformName !== 'win32') return;

  const projectDir = context.packager.projectDir;
  const icoPath = path.join(projectDir, 'build', 'icon.ico');
  const pkgPath = path.join(projectDir, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const productFilename = context.packager.appInfo.productFilename || pkg.productName || 'GOATEX MUSIC';
  const exePath = path.join(context.appOutDir, `${productFilename}.exe`);

  if (!fs.existsSync(exePath) || !fs.existsSync(icoPath)) {
    return;
  }

  const { NtExecutable, NtExecutableResource, Resource, Data } = loadResedit();
  const exe = NtExecutable.from(fs.readFileSync(exePath));
  const res = NtExecutableResource.from(exe);
  const ico = Data.IconFile.from(fs.readFileSync(icoPath));

  const existingGroups = Resource.IconGroupEntry.fromEntries(res.entries);
  const targetGroup = existingGroups[0] || { id: 1, lang: 1033 };
  Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    targetGroup.id,
    targetGroup.lang,
    ico.icons.map((item) => item.data)
  );

  const viList = Resource.VersionInfo.fromEntries(res.entries);
  if (viList.length > 0) {
    const vi = viList[0];
    const langs = vi.getAllLanguagesForStringValues();
    const langObj = langs[0] || { lang: 1033, codepage: 1200 };
    const [major = 2, minor = 0, patch = 0] = String(pkg.version || '2.0.0')
      .split('.')
      .map((n) => parseInt(n, 10) || 0);

    vi.setFileVersion(major, minor, patch, 0, langObj.lang);
    vi.setProductVersion(major, minor, patch, 0, langObj.lang);
    vi.setStringValues(langObj, {
      ProductName: pkg.productName || 'GOATEX MUSIC',
      FileDescription: pkg.description || 'GOATEX MUSIC',
      CompanyName: typeof pkg.author === 'string' ? pkg.author : 'Hyacinthe Guerdebaye Mouledjim',
      LegalCopyright: `© ${new Date().getFullYear()} Hyacinthe Guerdebaye Mouledjim`,
      InternalName: productFilename,
      OriginalFilename: `${productFilename}.exe`,
    });
    vi.outputToResourceEntries(res.entries);
  }

  res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
  console.log(`Embedded GOATEX MUSIC Discret icon & VersionInfo into ${exePath}`);
};
