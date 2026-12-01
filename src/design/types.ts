export type NodeKind = 'page' | 'form' | 'input' | 'upload' | 'button' | 'rule' | 'feedback' | 'text' | 'action' | 'reference';
export type EdgeKind = 'contains' | 'reference' | 'interaction';

export interface DesignNode {
  id: string;
  type: NodeKind;
  label: string;
  props: Record<string, unknown>;
}

export interface DesignEdge {
  id: string;
  type: EdgeKind;
  source: string;
  sourcePort: string;
  target: string;
  targetPort: string;
}

export interface DesignGraph {
  schemaVersion: 1;
  nodes: DesignNode[];
  edges: DesignEdge[];
}

export type DesignLayout = Record<string, { x: number; y: number }>;

export interface DesignManifest {
  schemaVersion: 1;
  entryNodeId: string | null;
  graph: DesignGraph;
  bindings: { bindingId: string; nodeId: string }[];
  artifacts: Record<string, string>;
  presentation?: Record<string, { text?: string; label?: string; color?: string; backgroundColor?: string; placeholder?: string; spacing?: number; align?: 'left' | 'center' | 'right' }>;
  fixtures?: {
    triggerNodeId: string;
    values: Record<string, string>;
    loginOutcome?: 'success' | 'failure';
    path?: { nodeId: string; port: string }[];
    resultNodeId?: string;
  }[];
}
