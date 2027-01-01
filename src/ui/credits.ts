/** Attribution required by the map licences; shown whenever real map data is on screen. */
export function createCredits(root: HTMLElement): HTMLElement {
  const link = (href: string, text: string): HTMLAnchorElement =>
    Object.assign(document.createElement('a'), { href, textContent: text, target: '_blank', rel: 'noopener' });
  const box = document.createElement('div');
  box.className = 'credits';
  box.hidden = true;
  box.append(
    link('https://cloudless.eox.at', 'EOxCloudless'), ' by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017), ',
    link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0'), ' · Terrain: ',
    link('https://github.com/tilezen/joerd/blob/master/docs/attribution.md', 'Mapzen, USGS, NOAA and others'),
  );
  root.append(box);
  return box;
}
