// Only Preact confines graph to an opt-in entry. Vue and Svelte need it
// for their main exports, and other optional peers keep their registry gates.
export function isPreactStudioPeer(manifest, name) {
  return manifest.name === '@sentropic/design-system-preact'
    && name === '@sentropic/graph'
    && Boolean(manifest.exports?.['./ontology-studio'])
    && manifest.peerDependencies?.[name] === '>=0.5.0'
    && manifest.peerDependenciesMeta?.[name]?.optional === true
    && !Object.hasOwn(manifest.dependencies ?? {}, name)
    && !Object.hasOwn(manifest.optionalDependencies ?? {}, name);
}
