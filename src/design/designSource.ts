import prototypeSource from './Prototype.jsx?raw';
import prototypeStyles from './prototype.css?raw';
import type { DesignManifest } from './types';

const runtimeProps = new Set([
  'text', 'label', 'color', 'backgroundColor', 'spacing', 'align', 'placeholder',
  'inputType', 'required', 'fieldId', 'placement', 'action',
]);

export function createDesignSource(manifest: DesignManifest) {
  const nodes = manifest.graph.nodes.map(node => ({
    ...node,
    label: node.type === 'reference' ? '参考素材' : node.label,
    props: Object.fromEntries(Object.entries(node.props).filter(([key]) =>
      node.type !== 'reference' && runtimeProps.has(key))),
  }));
  const snapshot = {
    entryNodeId: manifest.entryNodeId,
    graph: { ...manifest.graph, nodes },
    presentation: manifest.presentation,
  };
  const data = JSON.stringify(snapshot, null, 2)
    .split('\n')
    .map(line => '  ' + JSON.stringify(line))
    .join(',\n');

  return prototypeSource + '\n' +
    'const design = JSON.parse([\n' + data + "\n].join('\\n'));\n" +
    'const styles = ' + JSON.stringify(prototypeStyles) + ';\n' +
    'export default function Component() {\n' +
    '  return <DesignPrototype manifest={design} styles={styles} />;\n' +
    '}\n';
}
